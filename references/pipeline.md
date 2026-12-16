> 本文件为 autoflow-ai-deepwrite-video 技能包内版本；文中 `docs/02-…` 对应 `references/pipeline.md`，`team/roles` 对应 `roles/`，`pipeline/scripts` 对应 `scripts/`，`pipeline/*.workflow.js` 对应 `workflows/`。
> v2 唯一接口约定：`references/contract.md`（工件与门禁）；本文件只讲**编排设计**（谁在什么时候并行干什么、失败怎么退）。

# 02 · 多 Agent 并行工作流设计 v2（剧本 → 建模定型 → 分片产出 → 组装 → 双平台发布）

> 版本 2.0 ｜ 2026-12-16 ｜ 对应契约 `references/contract.md` §5（8 阶段 / 7 门禁 / 4 checkstop）
> 读者：`pipeline-engineer`（照本文实现 `workflows/pipeline.workflow.js`）、Lead（照 `references/team-runbook.md` 跑）、qa（照 §15 验收）

## 1. TL;DR

| 指标 | 结论 |
|---|---|
| 阶段 | 8 个：`G0_brief → S1_script → S2_bible → S3_storyboard → S4_assets → S5_assembly → S6_review → S7_publish` |
| 门禁 | 7 道：`G1_script / G2_bible / G3_storyboard / G4_assets / G5_assembly / G6_review / G7_publish` |
| checkstop | 4 个：CS1 剧本 / **CS2 定版（新）** / CS3 成片 / CS4 发布 |
| 并行点 | 5 个：S2 定版分头 ≤6、S3 按场 ≤6、S4 按片段 ≤6、S6 三维 3+1、S7 双平台 2 |
| Agent 数 | 任务单元 **21**；spawn **14–21**（定版可复用 2–4 个 art worker）；同时活跃 **≤8**（引擎 active child limit） |
| 端到端耗时（无人工） | dry_run **7–12 min**（典型 9.2）；真实 API **35–70 min**（典型 48.8，含 1 轮回灌） |
| 端到端耗时（含 4 次人工确认） | dry_run **29–69 min**；真实 API **69–109 min** |
| 成本（60s 成片） | 定版 ¥3–6 + 草稿 ¥9–15 + 成片 ¥8–16 ≈ **¥25–40**；cap ¥60 / 熔断线 ¥48 |
| 防造假 | manifest 三值 + `chain_ok` 逐段核 + 文件存在性 + EDL 覆盖核对 + `validate-run.mjs` 机器裁判 |

## 2. 设计原则（v2 新增 2 条，共 7 条）

1. **工件即接口**：Agent 之间不传上下文，只传文件路径；任何交接都能被第三方独立复核。
2. **一个文件一个主人**：并发写冲突用「文件名带唯一 ID」在结构上消灭（`scene-<id>` / `shot-<id>` / `seg-<id>`）。
3. **门禁即契约**：门禁条件必须是可机器判定的布尔式（字段存在 / 数值区间 / 枚举值）。
4. **失败定向**：单镜重试、片段链断只回灌段内剩余、`revise` 只回灌 `regen_shots` + `regen_segments`。
5. **花钱前先定版、先草稿**：**先锁 bible（CS2）**，再 cheap 草稿全片过自检，最后只对通过镜头出 2K。
6. **定型优先于出片（v2 新增）**：没有 `bible.status="locked"` 不许进分镜；没有 `refs` 不许进生成——一致性靠资产，不靠提示词运气。
7. **链式产出（v2 新增）**：片段内必须首尾帧串联（`ref2v` + `fl2v`），段与段之间才允许 cut；链断必须显式报错，不许静默降级为「各镜独立」。

## 3. 总体架构

### 3.1 分层图

```
[编排层]  Lead（人机门禁持有者）  ⇄  Producer（run.json · 预算 · 门禁判定 · 汇总）
              │  G0 建 run → 派单 → 收 handoff → 判门禁 → 记预算 → 写终态
              │
              ├─(S1 串行)──▶ screenwriter ×1                 剧本 → 10-script.*
              ├─(S2 并行)──▶ art-director ×≤6  角色/场景/道具/风格帧 → 15-bible/*（锁 bible）
              ├─(S3 并行)──▶ storyboard ×场景数  分镜 + 分片计划 → 20-shots/ + 25-segments/
              ├─(S4 并行)──▶ asset-director ×片段数  段内链式出片 → 30-assets/*
              ├─(S5 串行)──▶ editor ×1            EDL/字幕/母版 → 35-edit/ + 35-master/
              ├─(S6 并行)──▶ qc-story / qc-visual / qc-platform ×3 ─▶ qc-aggregator → 40-review/
              └─(S7 并行)──▶ publisher ×2 平台    抖音包 + 红果包 → 50-publish/*
                                   │
                                   ▼  每个 Agent 只写自己那一格（写作用域见 §12）
        ┌──────────────────────────────────────────────────────────────────────────┐
        │ 工件仓库 runs/<runId>/    唯一事实源 · 唯一接口 · 可独立复核              │
        │ 00-brief  run.json  10-script.*  15-bible/{bible,anchors,characters,scenes,props,style-frames}
        │ 20-shots/ + 20-shots.json  25-segments/ + 25-segments.json
        │ 30-assets/{shot-*,segments/*,manifest.json,commands.md}
        │ 35-edit/{edl.json,subtitles.srt}  35-master/master.json
        │ 40-review/{story,visual,platform}.md + review.json
        │ 50-publish/{douyin.json,hongguo.json,publish.md}  99-summary.json
        └──────────────────────────────────────────────────────────────────────────┘
                                   │
                                   ▼
[裁判层]  scripts/validate-run.mjs（按 pipeline_version 分流）→ PASS / FAIL: 列表
          merge-shots.mjs（分镜合并）· scaffold-run.mjs（建骨架）
          结论写回 run.json.gate + 99-summary.json → 放行下一阶段或进 checkstop
```

### 3.2 阶段流转与反馈回路

```
        ┌──── CS1 剧本 ────┐   ┌──── CS2 定版（锁 bible）────┐   ┌── CS3 成片 ──┐   ┌ CS4 发布 ┐
        ▼                  │   ▼                             │   ▼              │   ▼          │
G0 ─▶ S1 ─G1─▶ S2 ─G2─▶ S3 ─G3─▶ S4 ─G4─▶ S5 ─G5─▶ S6 ─G6─▶ S7 ─G7─▶ 双平台发布包
      ▲   │    ▲  │      │  │      │  │      │  │      │ ▲   │
      │   │fail│  │fail  │  │fail  │  │fail  │  │fail  │ │   │
      │   └重写≤2  └─定版退回draft│  └─只回灌该场┘  └段内剩余镜重跑┘
      │           （version+1）    │                  ▲
      │                            └──── 组装失败 → 回 S4 补该片段 ──┘
      │                                                          │
      └──── revise：regen_shots + regen_segments → S4 回灌 → S5 重装 → S6 复审 ─┘
            （轮数 ≤ max_review_rounds；超限 → CS3 人工）
```

**为什么 v2 多了 S2 和 S5**：
- 没有 S2：14 个镜头的「阿哲」靠 14 段提示词各自描述，服装/发型/年龄必然漂移，qc 只能事后挑错。
- 没有 S5：片段只是各自独立的 mp4，字幕、时间线、双平台母版规格无处落盘，发布时要靠人手工剪。

### 3.3 两种编排共享同一套工件

| | Workflow 模式（默认） | Agent Team 模式（生产/人工门禁） |
|---|---|---|
| 驱动器 | `workflows/pipeline.workflow.js`（DSH `workflow` 工具执行） | Lead + 8 类 durable teammates |
| 门禁判定 | 脚本内比结构化返回值 | Lead 读工件 + 4 个 checkstop |
| 产物位置 | 同一 `runs/<runId>/` | 同一 `runs/<runId>/` |
| 失败处理 | 单元返回 `failed`/`skipped`，其余继续 | `reopen` task 重派 |
| 适用 | 批量出片、CI 式回归 | 首片、甲方确认、需要改设定 |

**互换**：同一 run 目录可被任一模式接管，但**同一时刻只能有一个模式在写**。典型：Workflow 出草稿 → CS3 提修改 → Team 模式只重跑 `regen_shots` + `regen_segments`。

## 4. 阶段与门禁（与契约 §5 逐行对应）

### 4.1 总表

| 阶段 | 执行者 | 并行 | 输入 | 输出 | 门禁（可机器判定） | 失败重跑 |
|---|---|---|---|---|---|---|
| `G0_brief` | producer | 1 | `briefs/*.brief.json` | `00-brief.json`、`run.json` | 字段齐；`15≤duration≤180`；`aspect` 合法；`budget>0` | 补 brief |
| `S1_script` | screenwriter | 1 | `00-brief.json` | `10-script.json/.md` | **G1** ≥3 场；时长偏差 ≤15%；每场三件套非空 | 重写 ≤2 轮 → CS1 |
| `S2_bible` | art-director ×≤6 | ≤6 | `10-script.json`、`brief.style` | `15-bible/*` | **G2** `locked`；每角色 ≥3 视图+锚点+negative；每场景 ≥1 板+道具；风格帧 ≥2；`anchors.md` 在；`version` 非空 | 退回 `draft`、`version+1`、定向重出 ≤2 轮 → CS2 |
| `S3_storyboard` | storyboard ×场景数 | ≤6 | `10-script.json`、`bible.json` | `20-shots/scene-*.json`、`25-segments/*` | **G3** `refs` 可在 bible 解析；每场 1 片段 2–5 镜 8–25s；单镜 ≤8s；`chain.links` 连续 | 只重跑该场 ≤2 轮 |
| `S4_assets` | asset-director ×片段数 | ≤6 | `25-segments.json`、`20-shots.json`、bible、registry | `30-assets/shot-*`、`segments/*`、`manifest.json`、`commands.md` | **G4** 每镜 `ok/mock`；每段 `chain_ok=true`；`total_cost ≤ 0.8×cap`；`dry_run⇒全mock/cost0` | 段内剩余镜重跑 ≤`allow_regenerate`；熔断记 `failed`+`budget_guard_stop` |
| `S5_assembly` | editor | 1 | `manifest.json`、`10-script.json` | `35-edit/edl.json`、`subtitles.srt`、`35-master/master.json` | **G5** EDL 覆盖全部片段；总时长偏差 ≤5%；`srt` 非空；master 双平台规格 | 重写 ≤2 轮；缺片段 → 回 S4 补 |
| `S6_review` | qc ×3 + 汇总 | 3+1 | `manifest.json`、`25-segments.json`、bible、`master.json` | `40-review/*` | **G6** `pass`；无 high；四分数 ≥6；visual 核过锚点 | `revise` → 回灌 `regen_shots`+`regen_segments` ≤`max_review_rounds` → CS3 |
| `S7_publish` | publisher ×2 | 2 | `10-script.json`、`review.json`、`master.json`、brief | `50-publish/douyin.json`、`hongguo.json`、`publish.md` | **G7** 两包 `ready` 且 checklist 全 ok；红果 `drama` 八件套 + `episode` 段齐全；规格符合 `config/platforms.json` | 重写 ≤2 轮 → CS4 |

### 4.2 门禁口径

- **7 道阶段门禁**：`G1_script / G2_bible / G3_storyboard / G4_assets / G5_assembly / G6_review / G7_publish`，值 ∈ `pass | revise | fail | timeout`，写 `run.json.gate`。
- 预算熔断**不新增枚举**：记 `fail`，原因 `budget_stop` 写进该 stage 的 note；该阶段 `stages[].status="skipped"`（契约语义：未执行、不算失败、门禁降级、需人工确认）。
- `skipped` 只属于 `stages[].status`；`manifest.shots[].status` 仍是三值 `ok|mock|failed`。

### 4.3 S2 定版门禁 G2 的四个硬条件（缺一不可）

1. **每角色 ≥3 视图**：`front / side / three_quarter`（`expression` 可选），`refs` 路径已写、`status ∈ {ok,mock}`、`prompt_zh` 与 `negative` 非空。
2. **每场景 ≥1 场布板**：`plate.refs` 非空 + `layout[]` 至少 3 条（机位/主光/关键陈设）。
3. **道具清单齐全**：剧本中出现的可识别道具（如 `radish`）必须有 `props/<id>.json`。
4. **锚点串可复用**：`anchors.md` 含「角色/场景/道具/风格/negative」五段，且与 `bible.anchors` 一致（人机双读）。

另外：`style_frames ≥ 2`（`tone` 必须有一张）、`bible.version` 非空、`locked_at` 是 ISO 时间。

### 4.4 片段链语义（G3/G4 的共同基础）

```
片段 = 1 个场景的连续镜头（2–5 镜、8–25s）
镜1 ──ref2v（参考 bible 角色定妆图）──▶ 出片 ──尾帧 f1
镜2 ──fl2v（首帧=f1）──▶ 出片 ──尾帧 f2
镜3 ──fl2v（首帧=f2）──▶ 出片 ──尾帧 f3
```
- `chain_ok` 判据：段内每对相邻镜满足「前一镜 `last_frame_ref` 指向的文件 = 后一镜命令里的 `--first-frame`」，且每镜 `status ∈ {ok,mock}`。
- **段之间不链**：不同片段在 EDL 里用 `transition:"cut"` 连接——跨场景硬链会让生成质量断崖。
- 链断（某镜 `failed` 或尾帧缺）→ 该片段 `chain_ok=false`，只能从断点起重跑剩余镜头，**不许**把后续镜头改成 `t2v` 蒙混过关。

### 4.5 S5 组装门禁 G5

- `edl.timeline` 的 `segment_id` 并集 = `25-segments.json` 全部片段（覆盖，不重不漏）；
- `Σ(in/out 差)` 与 `brief.duration_sec` 偏差 ≤5%；
- `subtitles.srt` 条数 = 有台词镜头数，且每条时间码落在对应镜头区间内；
- `master.platforms` 必须同时含 `douyin` 与 `hongguo` 两套规格（分辨率/时长/编码/音频响度），且帧率 30、码率 8–12 Mbps、封面 1080×1440 与 `config/platforms.json` 一致。

### 4.6 S6 三维 → 四分数（判定确定性）

| 审查员 | 产出 | 给分 | v2 关注点 |
|---|---|---|---|
| `qc-story` | `40-review/story.md` | `story` | 因果/价值转变/钩子/台词可拍/反转成立 |
| `qc-visual` | `40-review/visual.md` | `visual` | **bible 锚点一致性（服装/发型/年龄/场景/道具/色调）**、跨镜连续性、链完整性、文件存在性 |
| `qc-platform` | `40-review/platform.md` | `compliance` + `publish_ready` | 违规词、版权音乐、**抖音+红果双平台规格**、标题封面合规 |
| `qc-aggregator` | `review.json` | — | 机械合并，不自创分数；按规则算 verdict |

```
blocking = [high issues] ∪ [scores.* < 6] ∪ [status=ok 但文件缺失]
         ∪ [dry_run 却出现 ok/cost≠0] ∪ [manifest 镜数≠镜头表] ∪ [chain_ok=false]
         ∪ [anchor_check 有 mismatch] ∪ [同镜 ≥2 medium]
verdict = "revise" if blocking 非空 else "pass"
regen_shots = unique(可重生成修复的镜头)
regen_segments = unique(链断 / 跨 2 镜以上锚点漂移的片段)
```

## 5. 并行扇出设计

### 5.1 扇出点与写冲突消解

| 扇出点 | 并发 | 单位 | 每个 Agent 写的文件 | 汇总者 | 冲突如何被消灭 |
|---|---|---|---|---|---|
| S2 定版 | ≤6 | 1 类资产（角色/场景/道具/风格帧） | `15-bible/characters/<id>.json`、`scenes/<id>.json`、`props/<id>.json`、`style-frames/<n>.json` | art-director 主线写 `bible.json` + `anchors.md` | 一类资产一个文件；`bible.json` 只由主线单写 |
| S3 分镜 | ≤6 | 1 场景 | `20-shots/scene-<id>.json` + `25-segments/seg-<id>.json` | merge：`merge-shots.mjs` 或汇总 agent | 文件名带 `sceneId`；`25-segments.json` 只由汇总写 |
| S4 出片 | ≤6 | 1 片段（段内串行） | `30-assets/shot-<id>.json`、`30-assets/segments/<segId>.json` | 一个汇总 agent 写 `manifest.json` + `commands.md` | **禁止**多 Agent 同写 manifest；片段文件带 `segId` |
| S6 审查 | 3 | 1 维度 | `40-review/<dim>.md` | qc-aggregator 写 `review.json` | 维度独立文件 |
| S7 发布 | 2 | 1 平台 | `50-publish/douyin.json` / `hongguo.json` | `publish.md` 由 douyin 侧写，hongguo 侧只读 | 一平台一文件 |

### 5.2 并发上限取值理由（实测约束）

- **全局硬上限 8**：DSH `workflow` 引擎 `active child limit = 8`，超限直接 `subagent limit reached`（2026-12-15 实测：S3 8 路扇出失败，改 ≤6 跑通）。
- **所有扇出 ≤6**：给 producer / 汇总 agent 留 2 个 child 余量；峰值 = 6 + producer + 汇总 = 8。
- **S4 并发的是「片段」不是「镜头」**：片段内必须串行（链式），14 镜 3 段 → 并发 3 段，墙钟由**最长段**镜数决定。
- **S7 只要 2**：两平台互不依赖，再多无收益。

### 5.3 扇出公式

```
批次(S2) = ceil(定版资产单元数 / 6)     # demo: 4 类 → 1 批
批次(S3) = ceil(N_scene / 6)            # demo: 3 场 → 1 批
批次(S4) = ceil(N_segment / 6)          # demo: 3 段 → 1 批
S4 墙钟  = max_over_segments(该段镜数) × t_gen + 汇总开销   ← v2 关键：段内串行
回灌墙钟 = max_over_regen_segments(断点后镜数) × t_gen
```

demo（3 场 / 14 镜 / 3 段，各段 5/5/4 镜）：S4 墙钟 ≈ **5 × t_gen**（不是 14 × t_gen，也不是 3 × t_gen）。

## 6. 时间线与耗时估算

### 6.1 单单元耗时假设（估算是给决策用的，不是承诺）

| 单元 | dry_run | 真实 API | 依据 |
|---|---|---|---|
| screenwriter | 90–150 s | 同 | 加载 skill + 写 json/md |
| art-director / 类资产 | 45–90 s | 90–180 s | dry_run 只出命令；真实含生图排队 |
| storyboard / 场景 | 60–100 s | 同 | 2–5 镜 + refs + 片段计划 |
| asset-director / 片段 | 镜数 × 20–40 s | 镜数 × 180–360 s | **段内串行**，链式生成 |
| editor | 40–90 s | 60–120 s | EDL/srt/master；真实再跑 ffmpeg |
| qc 单维度 | 40–90 s | 同 | 读 manifest + 锚点比对 |
| qc-aggregator | 30–60 s | 同 | 机械合并 |
| publisher / 平台 | 40–70 s | 同 | 单平台包 |
| 人工确认（每次） | — | 5–15 min | 看工件 + 回话 |

### 6.2 甘特图 A：dry_run · 无人工（1 字符 = 0.5 min）

```
分钟                        0   2   4   6   8   10
                            ||||||||||||||||||||||||
G0 建 run                   █
S1 剧本                      ███
S2 建模定型 ×4                  ▓▓▓
S3 分镜分片 ×3                     ▓▓
S4 分片产出 ×3（段内串行）           ▓▓▓
S5 组装                                 █
S6 自检 3+1                              ▓▓▓
S7 发布 ×2 平台                             ▓
收尾/校验                                    █
门禁/确认点                 ◆   ◆  ◆ ◆  ◆◆  ◆◆
```
`█` 串行段｜`▓` 并行段｜`◆` 门禁/checkstop 时刻（从左到右：G1、G2、G3、G4、G5、G6、G7；G0 在 0 点）。

### 6.3 甘特图 B：真实 API · 无人工（含 1 轮回灌，1 字符 = 1 min）

```
分钟                          0       8       16      24      32      40      48
                              ||||||||||||||||||||||||||||||||||||||||||||||||||||||
G0 建 run                     █
S1 剧本                        █
S2 建模定型（12–20 张图）       ▓▓▓▓▓
S3 分镜分片                          ▓
S4 分片产出（最长段 5 镜链）          ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓
S5 组装                                                        █
S6 自检 3+1                                                     ▓▓
S4 回灌（受影片段 2 镜）                                          ▒▒▒▒▒▒▒▒▒▒
S5 重新组装                                                                 ▒
S6 复审                                                                      ▓
S7 发布 ×2 平台                                                               ▓
收尾/校验                                                                     █
门禁/确认点                   ◆ ◆    ◆◆                        ◆◆ ◆           ◆
```
`▒` 回灌段（只重跑受影片段断点后的镜头 → 重新组装 → 复审）。

**v2 的唯一瓶颈是 S4 的段内串行**：`墙钟(S4) ≈ max_seg_shots × t_gen`。三个抓手：
1. **控制段长**（每段尽量 2–3 镜，5 镜的段直接决定全片墙钟）；
2. **压 t_gen**（720p 草稿、除首尾帧外不加花活）；
3. **首镜一次过**（`ref2v` + 定妆图；链的重试成本 = 断点后全部镜头）。

### 6.4 四档端到端估算

| 档位 | G0 | S1 | S2 | S3 | S4 | S5 | S6 | 回灌+重装+复审 | S7 | 收尾 | **端到端** |
|---|---|---|---|---|---|---|---|---|---|---|---|
| A · dry_run 无人工 | 0.5 | 1.5 | 1.5 | 1.2 | 1.4 | 0.5 | 1.5 | — | 0.6 | 0.5 | **≈9.2 min**（区间 7–12） |
| B · 真实 API 无人工 | 0.5 | 1.5 | 5.0 | 1.2 | 25.0 | 1.0 | 1.5 | 12.0 | 0.6 | 0.5 | **≈48.8 min**（区间 35–70） |
| C · A + 4 次人工 | 同 A | 同 | 同 | 同 | 同 | 同 | 同 | — | 同 | 同 | **≈9.2 + 20~60 = 29–69 min** |
| D · B + 4 次人工 | 同 B | 同 | 同 | 同 | 同 | 同 | 同 | 同 | 同 | 同 | **≈48.8 + 20~60 = 69–109 min** |

**Agent 数量口径**（demo 3 场 / 14 镜 / 3 段）：
- 任务单元：1(producer) + 1(编剧) + 4(定版资产类) + 3(分镜) + 3(片段) + 1(组装) + 3(审查) + 1(审查汇总) + 2(平台) + 1(收尾) = **21**
- spawn：**14–21**（定版复用 2–4 个 art worker；片段固定 3 个；平台固定 2 个）
- 同时活跃峰值 **≤8**（6 + producer + 汇总）

### 6.5 敏感性（给 Lead 排期用）

```
T_total ≈ 2.0                                   # G0 0.5 + S1 1.5
        + t_bible                               # S2：dry 1.5 / real 5.0
        + 1.2                                   # S3：3 场 1 批
        + max_seg_shots × t_gen + 0.4           # S4：段内串行，墙钟=最长段
        + t_asm                                 # S5：dry 0.5 / real 1.0
        + 1.5                                   # S6：3 并行 + 汇总
        + revise_rounds × (chain_frames × t_gen + t_asm + 1.0)   # 回灌 → 重装 → 复审
        + 0.6 + 0.5                             # S7 双平台 + 收尾
        + n_checkstop × t_human
```
校验：A（`t_gen=0.2`,`t_asm=0.5`）⇒ 2.0+1.5+1.2+(5×0.2+0.4=1.4)+0.5+1.5+0.6+0.5 = **9.2**；B（`t_gen=5`,`t_asm=1.0`，1 轮回灌 2 镜 ⇒ 2×5+1+1=12）⇒ 2.0+5.0+1.2+25.4+1.0+1.5+12.0+0.6+0.5 ≈ **48.8~49.2**。
段长每 +1 镜 → 真实 API 墙钟 **+5 min**；场景数每 +1 → 只要 ≤6 段并发，墙钟几乎不变（多一个并行片段）。

---

## 7. 失败、重跑与超时

### 7.1 失败矩阵（v2）

| # | 触发 | 判据（谁判） | 动作 | 影响范围 | 上限 / 升级 |
|---|---|---|---|---|---|
| F1 | 定版资产不合格 | G2 布尔式（producer/脚本） | bible 退回 `draft`，`version+1`，只重出不合格资产 | 该类资产 | 2 轮 → **CS2** |
| F2 | 分镜 `refs` 解析不到 | G3：`refs` id 不在 bible | 打回该场 storyboard 修 `refs`；**不许**删 refs 了事 | 1 场景 | 2 轮 |
| F3 | 片段链断 | `segments/<segId>.json.chain_ok=false` 或某镜 `failed` | 从断点镜起重跑剩余链（前段保留），重写片段记录 | 1 片段 | `allow_regenerate`；超限记 `failed` |
| F4 | 组装缺片段/时长不合 | G5：EDL 覆盖/时长偏差 >5% | 回 S4 补该片段 → 再回 S5 重装 | 1–2 片段 | 2 轮 |
| F5 | 评审 `revise` | `review.json.verdict=revise` | 只回灌 `regen_shots` + `regen_segments` → **必须**重跑 S5 + S6 | 受影镜头/片段 + S5/S6 | `max_review_rounds`（默认 2）→ **CS3** |
| F6 | 预算熔断 | `spent + 本批预估 > 0.8×cap` | 停新生成；跳过镜头 `failed`+`budget_guard_stop`；阶段 `skipped`；转人工 | 剩余资产/镜头 | 人工三选一（降 cheap/480P、加预算、接受现有） |
| F7 | Agent 静默/超时 | 软超时无消息且目录无新文件 | 催办 → `interrupt_agent` → `reopen` 重派 | 该单元 | 重派 2 次 → 阶段 `failed` |
| F8 | 虚报出片 | qc 发现 `status=ok` 但文件不存在/无 `command` | 该镜 `high` 强制重跑；同角色 2 次下线 | 1 镜 | Lead 接手 |

### 7.2 回灌的三种粒度

```
镜头级  regen_shots[]    → 重出这些镜 + 重跑所在片段「断点后链」 + 重写片段记录
片段级  regen_segments[] → 整段重出（链断 2 段以上 / 锚点漂移跨 2 镜）
设定级  bible 返工        → CS2 之后只能定向重出该类资产 + version+1 + 重过 G2 + 重跑受影响片段
```

**铁律**：S6 判 `revise` 后**必须**重跑 S5（EDL/字幕/母版时长会变），否则母版时长与 review 结论对不上，`validate-run.mjs` 会 FAIL。

### 7.3 断点续跑

- 状态源：`run.json.stages[].status`（`pending|running|done|failed|skipped`）+ 各片段 `chain_ok`。
- `done` 阶段跳过；`running` 且无心跳 → F7；`skipped` 阶段在预算/上游修复后可重跑。
- 重跑幂等：覆盖同一路径（`scene-*`/`shot-*`/`segments/*`/`review.json`/`edl.json`），不产生 `-v2` 文件。

### 7.4 超时预算（每单元，分钟）

| 单元 | 软超时 | 硬超时 |
|---|---|---|
| screenwriter | 4 | 8 |
| art-director / 类资产（dry） | 3 | 6 |
| art-director / 类资产（真实） | 8 | 15 |
| storyboard / 场景 | 4 | 8 |
| asset-director / 片段（dry） | 2 × 镜数 | 4 × 镜数 |
| asset-director / 片段（真实） | 5 × 镜数 | 8 × 镜数 |
| editor | 4 | 8 |
| qc 单维度 / 汇总 | 3 | 6 |
| publisher / 平台 | 3 | 6 |

## 8. 成本模型（v2 三段式）

### 8.1 单价（`config/skills-registry.json` 为准）

| 档位 | 用途 | 草稿 720p | 成片 2K/1080p | 备注 |
|---|---|---|---|---|
| `primary`（beatra / MiniMax-H3） | 人物/情绪/反转/链首镜 | ¥2.50/5s | ¥4.00/5s | 768P ¥0.50/s、2K ¥0.80/s；H3 无 1080P 档按 2K 计 |
| `fallback`（minimax-h3 直连） | primary 报错/限流顶替 | ¥2.50/5s | ¥4.00/5s | 同底座同牌价 |
| `cheap`（video-master → 万相 kf2v） | 空镜/转场/全片草稿 | ¥1.00/5s | ¥2.40/5s | 720P ¥0.20/s、1080P ¥0.48/s |
| `image`（定版生图） | 三视图/场布板/道具/风格帧 | — | **¥0.3/张（估算）** | registry **暂无 image 槽位**；同类生图模型估算，接入后回填 |

### 8.2 公式

```
定版成本   = Σ 张数 × image_price             # 12–20 张 × ¥0.3 ≈ ¥3.6–6
草稿成本   = Σ_镜头 ceil(dur/5) × cheap_720p   # 14 镜 × ~4s ≈ ¥11–14
成片成本   = Σ_通过镜头 ceil(dur/5) × primary_2K
回灌成本   = 断点后镜数 × 对应档单价（与草稿/成片同档）
总成本     = 定版 + 草稿 + 成片 + 回灌
预算判据   = 每次扇出前：spent + 本批预估 ≤ 0.8 × cap   # cap 60 → 熔断线 48
```

### 8.3 demo 口径（54–60s，14 镜 / 3 段，cap ¥60）

| 阶段 | 方案 | 计算 | 成本 | 占 cap |
|---|---|---|---|---|
| S2 定版 | 16 张图（3 角色×4 视图 + 3 场景板 + 3 道具 + 2 风格帧） | 16 × 0.3 | **¥4.8** | 8% |
| S4 草稿 | 14 镜 cheap 720p（约 4s/镜） | 14 × 1.0 | **¥14.0** | 23% |
| S4 成片 | 只对通过镜头出 primary 2K（假设 8 镜） | 8 × 4.0 | **¥32.0** | 53% |
| 合计（8 镜成片） | 4.8 + 14.0 + 32.0 | | **¥50.8** | 85% ⚠ 超熔断线 |
| 合计（稳妥，成片 6 镜） | 4.8 + 14.0 + 24.0 | | **¥42.8** | 71% ✅ |
| 合计（只交付草稿） | 4.8 + 14.0 | | **¥18.8** | 31% |

- **区间 ¥25–40 的来源**：定版 ¥3–6 + 草稿 ¥9–15 + 成片 ¥8–16（2–4 镜 2K）≈ **¥20–37**；再多补成片镜则逼近 ¥40。
- **硬规则**：定版先锁 → 草稿全片 cheap → 成片只补通过镜头；`spent > 0.8×cap` 立即熔断（F6）。
- **超线警示**：14 镜全片都出 2K（14×4=¥56）+ 草稿 ¥14 + 定版 ¥4.8 = ¥74.8 > cap 60，**不可能**；成片覆盖率必须 ≤ 8/14 镜。

## 9. 与 `workflows/pipeline.workflow.js` 的对应关系

脚本是 DSH `workflow` 工具的**脚本体**（无文件系统权限）：所有落盘由子 Agent 完成，脚本只拼 prompt、扇出、收结构化值、聚合。

| 阶段 | `phase()` | 扇出调用 | 并发 | 子 Agent prompt 必带 | 脚本侧聚合 |
|---|---|---|---|---|---|
| `G0_brief` | `phase('G0_brief')` | 阶段外 `scaffold-run.mjs`（或 1 个 agent 跑） | 1 | brief 绝对路径、runId、pipeline_version | 读回场景数/预算 |
| `S1_script` | `phase('S1_script')` | `agent(prompt,{schema})` | 1 | `roles/screenwriter.md`、`00-brief.json`、输出路径 | 校验 ≥3 场、Σest_sec |
| `S2_bible` | `phase('S2_bible')` | `pipeline(assetKinds, agent)` | **≤6** | `roles/art-director.md`、brief.style、资产清单、输出 `15-bible/<类>/<id>.json` | 收各类返回，交主线 agent 锁 `bible.json`+`anchors.md` |
| `S3_storyboard` | `phase('S3_storyboard')` | `pipeline(scenes, agent)` | **≤6** | `roles/storyboard.md`、该场脚本片段、`bible.json`、输出 `20-shots/scene-<id>.json` + `25-segments/seg-<id>.json` | 合并 `20-shots.json` / `25-segments.json` |
| `S4_assets` | `phase('S4_assets')` | `pipeline(segments, agent)` → 汇总 `agent()` | **≤6** | `roles/asset-director.md`、该片段、链规则、**只写 `shot-<id>.json` 与 `segments/<segId>.json`，禁止写 manifest** | 汇总 agent 写 `manifest.json` + `commands.md`；预算累加 |
| `S5_assembly` | `phase('S5_assembly')` | `agent(prompt)` | 1 | `roles/editor.md`、`manifest.json`、`10-script.json`、输出 `35-*` | 校验 EDL 覆盖/时长/srt/master |
| `S6_review` | `phase('S6_review')` | `parallel([3×agent])` + `agent(agg)` | **3+1** | `roles/qc-reviewer.md`、manifest、segments、bible、master、维度名 | 收三份分数 → 汇总写 `review.json` |
| `S7_publish` | `phase('S7_publish')` | `parallel([douyin, hongguo])` | **2** | `roles/publisher.md`、script、review、master、平台名 | 校验两包 `ready` |
| 收尾 | 挂在 `S7_publish` 末尾 | `agent()` 或脚本 | 1 | 全量工件路径 | `99-summary.json`、`run.json` 终态 |

**脚本四条硬约束**：
1. `args = { root, assetRoot, briefPath, dryRun }`；所有路径传绝对路径。
2. **没有任何子 agent 写 `manifest.json` / `bible.json` / `review.json` / `edl.json`**；这些只有对应汇总者单写。
3. 任何单元失败返回 `failed`/`skipped`，不阻塞其它场景/片段；失败清单进 `99-summary.json`。
4. S4 派单必须**按片段**（不是按镜头）——链式生成由片段 agent 自己串行完成，脚本只并发片段数。

## 10. 防「Agent 编造出片 / 编造链」

1. **枚举封死**：`manifest.shots[].status ∈ {ok,mock,failed}`；`dry_run` ⇒ 全 `mock`、`cost=0`。
2. **路径必填 + 存在性核对**：`status=ok` 必须有可解析 `output_path`；`qc-visual` 逐条核存在性；`status=mock` 不核文件但必须标 `mock`。
3. **机器裁判**：`scripts/validate-run.mjs`——缺件、JSON 坏、`dry_run` 出现 `ok`、成本对不上、镜数对不上、`chain_ok` 非真、EDL 漏片段、两平台包缺一 → FAIL。
4. **三方交叉**：`99-summary` / `manifest` / `25-segments` 的「片段数、镜数、成本、失败数」必须一致。
5. **链完整性（v2）**：`segments/<segId>.json.chain_ok=true` 必须有据——相邻镜 `last_frame_ref` 与下一镜命令 `--first-frame` 指向同一路径；qc 抽检 1 段核对。
6. **组装真实性（v2）**：`master.platforms.*.ok=true` 只表示「规格自检通过」，不是「mp4 已存在」；`dry_run` 时 `path` 是约定路径，validate 不因文件缺失判 FAIL，但 `commands` 必须可执行。

## 11. 人机协作：4 个 checkstop

| | CS1 剧本 | CS2 定版（新） | CS3 成片 | CS4 发布 |
|---|---|---|---|---|
| 时机 | G1 后（花钱前） | **G2 后（定版锁死前）** | G6 后（或 revise 用尽） | G7 后 |
| 看什么 | `10-script.md` + Σest_sec | `bible.json` + `anchors.md` + 角色三视图 + 场景板 + 风格帧 | `review.json` + `master.json` + 抽看片段 | `douyin.json` + `hongguo.json` + `publish.md` |
| 通过 | 进 S2 | 锁 bible 进 S3 | 进 S7 | 人工上传 |
| 不通过 | 回编剧 ≤2 轮 | bible 退 draft + `version+1`，定向重出 ≤2 轮 | 指定 regen_shots/regen_segments → 回灌 S4→S5→S6 | 回 publisher 改文案，不动视频 |

**为什么 CS2 必须存在**：定版是「人物长什么样」的最后一次低成本纠错机会；锁错一次，后面 14 镜的链式出片全部带错（重出成本 ≈ 片长 × 单价）。

## 12. 角色、写作用域与 spawn 拓扑

### 12.1 角色表（8 个）

| 文件 | 角色 | 一句话职责 | 写作用域 |
|---|---|---|---|
| `roles/producer.md` | producer | 8 阶段门禁、预算、4 checkstop、终态 | `run.json`、`99-summary.json` |
| `roles/screenwriter.md` | screenwriter | 出可拍剧本，供 bible 消费 | `10-script.json/.md` |
| `roles/art-director.md` | art-director | 建模定型并锁 bible | `15-bible/*` |
| `roles/storyboard.md` | storyboard | 带 refs 的分镜 + 分片计划 + 首尾帧链 | `20-shots/scene-*.json`、`25-segments/` |
| `roles/asset-director.md` | asset-director | 按片段链式出片 + 片段记录 + manifest | `30-assets/*` |
| `roles/editor.md` | editor | EDL/字幕/母版/组装命令 | `35-edit/*`、`35-master/*` |
| `roles/qc-reviewer.md` | qc-reviewer | 三维审查（锚点 + 双平台） | `40-review/*` |
| `roles/publisher.md` | publisher | 抖音 + 红果两套包 | `50-publish/*` |

### 12.2 spawn 拓扑

```
1) producer                      ← 建骨架 + 持 run.json
2) screenwriter                  ← S1
   ── G1 + CS1 ──
3) art-director ×2–4（按资产类分头）← S2；其中 1 个是主线，负责锁 bible/anchors
   ── G2 + CS2 ──
4) storyboard ×场景数（≤6）        ← S3，每场一个文件
   ── G3 ──
5) asset-director ×片段数（≤6）    ← S4，每片段一个 agent（段内串行）
   5b) asset-sum                   ← 合并 manifest + commands
   ── G4 ──
6) editor                        ← S5
   ── G5 ──
7) qc ×3 + qc-aggregator         ← S6
   ── G6 + CS3 ──
8) publisher ×2（douyin / hongguo）← S7
   ── G7 + CS4 ──
9) producer 收尾（复用 1）        ← 99-summary/run.json 终态
```

名字规范（lower-kebab、唯一）：`producer`、`sw-main`、`art-azhe`、`art-scenes`、`sb-s1`、`asset-seg-s1`、`asset-sum`、`editor`、`qc-story`、`qc-agg`、`pub-douyin`、`pub-hongguo`。

### 12.3 并发与 worker 复用

- 并发上限统一 **6**（引擎 8 − 编排余量）；S7 固定 2，S6 固定 3+1。
- 定版可复用 worker：角色多时 1 个 art worker 串行出 2 个角色，spawn 从 4 降到 2–3。
- **片段不可拆给多人**：段内串行且共享尾帧，拆了链就断。

## 13. 可观测性

- 单一状态源：`run.json`（8 阶段 + 7 门禁 + 预算）；「到哪一步了」只查它。
- handoff 5 要素：做了什么 / 工件路径 / 怎么验证 / 已知问题 / 下一步派给谁。
- 心跳：派单记 `t0`，超软超时无消息 → 催办 → `interrupt_agent` → `reopen`。
- 证据留痕：qc 的 `.md` 必须写「核了哪个锚点/哪个文件/哪条链」；`commands.md` 是可复现命令清单。
- 预算可见：每批扇出前把 `spent / cap` 写进 `run.json.budget`。

## 14. 主要风险与缓解

| 风险 | 影响 | 缓解 |
|---|---|---|
| 定版锁错（人物/色调不符预期） | 后续 14 镜全部带错，重出成本高 | CS2 人工确认 + 三视图提前看 + `version+1` 定向重出 |
| 段内串行导致墙钟失控 | 真实 API 下单段 5 镜 = 25 min | 控制段长 2–3 镜；首镜 `ref2v` 一次过；分片计划在 S3 卡死 |
| 链断静默降级 | 接镜处跳帧又没人发现 | `chain_ok` 强制字段 + qc 抽检 + validate 硬校验 |
| 多 Agent 同写 manifest/bible | 工件损坏、丢片段 | 一文件一主人 + 汇总者单写（§5.1） |
| 引擎并发上限（实测 8） | 扇出超限整批白跑 | 所有扇出 ≤6；超限先降并发再分批 |
| 生图单价未注册 | 定版成本不可控 | 按 ¥0.3/张估并标注不确定性；接入后回填 registry |
| 组装时长与 brief 偏差 | 平台规格不合规 | G5 硬校验 ±5%；EDL 由 manifest 生成而非手写 |
| 虚报出片/虚报链 | 交付假货 | 四道闸 + 链完整性 + 组装真实性（§10） |
| 双平台规格写混 | 红果审核不过 | master 两套规格独立 + G7 双包 checklist |

## 15. 验收与实现 checklist

### 15.1 本文对照契约 §11 的自检

| 契约要求 | 本文位置 | 状态 |
|---|---|---|
| 8 阶段 / 7 门禁 / 4 checkstop 一致 | §4、§11 | ✅ |
| 并行点与并发上限（含引擎实测） | §5 | ✅ |
| 失败重跑（定版返工/链断回灌/revise 只回灌） | §7 | ✅ |
| 预算三段式与成本区间 | §8 | ✅ |
| 防造假（含链/组装） | §10 | ✅ |

### 15.2 给 pipeline-engineer 的 10 条实现 checklist

1. `phase()` 名字与契约 §4.11 的 8 个 stage id 逐字一致（下划线形式）。
2. S2/S3/S4 用 `pipeline()`（无 barrier），单个资产/场景/片段失败不拖累别人。
3. **S4 按片段派单**：一个 agent 负责一个片段内的全部镜头（串行链），不要按镜头扇出。
4. 每镜 agent prompt 必须写「只写 `30-assets/shot-<id>.json` 与 `30-assets/segments/<segId>.json`，禁止写 `manifest.json`」。
5. **`bible.json` / `anchors.md` 只由 art-director 主线单写**；分头 worker 只写 `characters/`、`scenes/`、`props/`、`style-frames/`。
6. 片段 agent 返回结构化 `{segment_id, shots, chain_ok, cost_cny}`，脚本用它判 G4 与累加预算。
7. 预算检查在扇出之前做，每批一次；超 0.8×cap 就停新生成，跳过镜头落 `failed`+`budget_guard_stop`、阶段落 `skipped`。
8. S5 必须由 `manifest.json` 生成 EDL（不许手写时间线），时长偏差 >5% 直接判 G5 fail。
9. S6 汇总 agent 只机械合并三份返回值；`anchor_check` 必须透传，不许自己改写。
10. S7 两平台并行写各自文件；`publish.md` 由 douyin 侧写，hongguo 侧只读，避免双写。

---

## 附：v2 文件清单（本设计体系）

```
references/contract.md       v2 唯一接口契约（8 阶段 / 7 门禁 / 4 checkstop / 工件 schema）
references/pipeline.md       本文（编排、并行、耗时、失败、成本、防造假）
roles/producer.md            制片统筹（8 阶段 + 4 checkstop）
roles/screenwriter.md        编剧（同 v1，注明供 bible 消费）
roles/art-director.md        ★ 建模定型（新）
roles/storyboard.md          分镜 + 分片计划 + 首尾帧链
roles/asset-director.md      分片产出（ref2v/fl2v 链）
roles/editor.md              ★ 组装（新）
roles/qc-reviewer.md         三维审查（锚点 + 双平台）
roles/publisher.md           抖音 + 红果双包
```
