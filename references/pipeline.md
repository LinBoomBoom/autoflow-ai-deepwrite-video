> 本文件为 autoflow-ai-deepwrite-video 技能包内版本；文中 `docs/00-contract.md` 对应 `references/contract.md`，`team/roles` 对应 `roles/`，`pipeline/config` 对应 `config/`，`pipeline/scripts` 对应 `scripts/`，`pipeline/*.workflow.js` 对应 `workflows/`。
> 除上表外，正文中的其余开发环境路径均为原项目记录，阅读时按本包目录与你的项目根换算。

# 02 · 多 Agent 并行工作流设计（剧本 → 视频 → 自检 → 发布）

> 作者：workflow-architect ｜ 日期：2026-12-15 ｜ 版本：v1
> 上游契约：`docs/00-contract.md`（**唯一接口契约，冻结，本文不改它**）
> 本文定位：契约 §5 / §7 / §8.2 的可执行展开。凡是本文与契约冲突的地方，**以契约为准**，冲突点集中在 §15.3 列出并待 Lead 裁决。
> 读者：`pipeline-engineer`（照本文实现 `pipeline.workflow.js`）、Lead（照 `team/RUNBOOK.md` 跑）、qa（照 §15 验收）。

---

## 1. TL;DR

| 指标 | 结论 |
|---|---|
| 阶段 | 6 个阶段节点：`G0_brief → S1_script → S2_storyboard → S3_assets → S4_review → S5_publish`（契约 §4.7 阶段 id，逐字一致） |
| 门禁 | 5 道阶段门禁 `G1_script / G2_storyboard / G3_assets / G4_review / G5_publish`（位于各阶段出口）+ G0 入口校验（brief 合法） |
| 并行点 | 3 个：S2 按场景 ≤6、S3 按镜头 **≤6**（引擎 `active child limit = 8`，实测约束）、S4 三审查并行 3 + 汇总 1 |
| Agent 数 | 54s/14 镜/3 场（实测 run `20261215-1540-night-store`）：**25 个任务单元**；实际 spawn **17–25 个**（worker 复用时 17）；同时活跃峰值 **≤8**（= 引擎 active child limit） |
| 端到端耗时（无人工） | dry_run **6–11 min**（典型 8.4）；真实 API **22–38 min**（典型 27.8） |
| 端到端耗时（含 3 次人工确认） | dry_run **23–54 min**；真实 API **43–73 min** |
| 成本（60s 成片，两段式） | **硬规则：草稿 cheap-first**（H3-Lite / 万相 kf2v，全片 720p ¥12）→ 只对通过镜头出 2K/1080p。典型 **¥32–48**，熔断前硬上限 **¥48**（=0.8×cap60；Lead §9 决策已把默认预算 ¥30→¥60）；详见 §8.3 |
| 防造假 | `manifest.status ∈ {ok,mock,failed}` + `dry_run` 强制全 `mock`/`cost=0` + qc 核对 `output_path` 存在性 + `validate-run.mjs` 机器裁判 |

---

## 2. 设计原则（5 条，决定后面所有取舍）

1. **工件即接口**：Agent 之间不传上下文，只传文件路径。任何交接都能被第三方（validate-run.mjs / 人 / 另一个 Agent）独立复核。
2. **一个文件一个主人**：并发写冲突用「文件名带唯一 ID」在结构上消灭，不靠锁、不靠时序。
3. **门禁即契约**：门禁条件全部是**可机器判定**的布尔表达式（字段存在 / 数值区间 / 枚举值），不许写成「看起来不错」。
4. **失败定向、不重跑全链路**：S3 单镜失败只重试该镜；S4 判 `revise` 只把 `regen_shots` 回灌 S3。全链路重跑是最后手段。
5. **花钱前先自检**：先用 `cheap` 档 ¥1.0/5s 的 720p 草稿跑完全片和自检，只有 `review.json` 判过的镜头才配出 1080p。

---

## 3. 总体架构

### 3.1 分层图

```
[编排层]  Lead（人机门禁持有者）  ⇄  Producer（run.json · 预算 · 门禁判定 · 汇总）
              │  G0 建 run 骨架 → 扇出任务 → 收 handoff → 判门禁 → 记预算 → 写终态
              │
              ├─(S1 串行)──▶ screenwriter ×1        加载 deepwhite-screenwriting-v1
              ├─(S2 并行)──▶ storyboard ×N           N = 场景数，上限 6
              ├─(S3 并行)──▶ asset-director ×M       M = 镜头数，上限 6，dry_run 出命令+mock
              ├─(S4 并行)──▶ qc-story / qc-visual / qc-platform ×3
              │                    └─▶ qc-aggregator ×1   合并成 review.json
              └─(S5 串行)──▶ publisher ×1
                                   │
                                   ▼  每个 Agent 只写自己那一格（写作用域见 §12）
        ┌──────────────────────────────────────────────────────────────────┐
        │ 工件仓库 runs/<runId>/        唯一事实源 · 唯一接口 · 可独立复核   │
        │ 00-brief.json  run.json  10-script.{json,md}  20-shots/scene-*.json│
        │ 20-shots.json  30-assets/{shot-*.json,manifest.json,commands.md}   │
        │ 40-review/{story,visual,platform}.md + review.json                 │
        │ 50-publish/{publish.json,publish.md}  99-summary.json              │
        └──────────────────────────────────────────────────────────────────┘
                                   │
                                   ▼
[裁判层]  pipeline/scripts/validate-run.mjs（node，无人工）→ PASS / FAIL: 列表
          merge-shots.mjs（分镜合并）· scaffold-run.mjs（建骨架）
          结论写回 run.json.gate + 99-summary.json → 放行下一阶段或进人工 checkstop
```

**分工铁律**：编排层**不生产内容**，只做「建 → 派 → 收 → 判 → 记」；内容一律由阶段 Agent 落盘。这样 Producer 挂了不影响工件，Agent 挂了只损失单格。

### 3.2 阶段流转与反馈回路

```
        ┌────────────── 人工 checkstop CS1（剧本通过）─────────────┐
        │                                                          │
        ▼                                                          │
G0 ─▶ S1 ─G1─▶ S2 ─G2─▶ S3 ─G3─▶ S4 ─G4─▶ S5 ─G5─▶ 发布包 ─▶ CS3（发布确认）
      ▲      │      │      │▲        │              │
      │      │fail  │fail  │└── regen_shots ────────┘（只回灌失败镜头，不重跑全链路）
      │      └──重写≤2└─重跑该场│        │revise ≥ allow_regenerate 轮 → CS2（成片终审）
      │                          │
      └── spent > 0.8×cap → 熔断：停新生成，跳过镜头记 failed+budget_guard_stop，转人工决策
```

### 3.3 两种编排共享同一套工件

| | Workflow 模式（默认，无人） | Agent Team 模式（生产/人工门禁） |
|---|---|---|
| 驱动器 | `pipeline/pipeline.workflow.js`（DSH `workflow` 工具执行） | Lead + durable teammates |
| 门禁判定 | 脚本内比较结构化返回值 | Lead 读工件 + checkstop 人工确认 |
| 产物位置 | 同一 `runs/<runId>/` | 同一 `runs/<runId>/` |
| 失败处理 | 该单元返回 null/failed，其余继续 | reopen task 重派 |
| 适用 | 批量出片、CI 式回归 | 首片、甲方确认、预算敏感、需要改稿 |

**互换方式**（契约 §8.2）：同一 run 目录可被任一模式接管，但**同一时刻只能有一个模式在写**（否则触发写冲突）。典型用法：Workflow 出草稿 → 人在 CS2 提修改 → Team 模式只 spawn `asset-<shotId>` 重跑 `regen_shots`。

---

## 4. 阶段与门禁（与契约 §5 逐行对应）

### 4.1 总表

| 阶段 | 执行者 | 并行度 | 输入工件 | 输出工件 | 门禁（可机器判定） | 失败重跑 |
|---|---|---|---|---|---|---|
| `G0_brief` | producer/Lead | 1 | `briefs/*.brief.json` | `00-brief.json`、`run.json`（全 pending） | 字段齐全；`15 ≤ duration_sec ≤ 180`；`aspect ∈ {9:16,16:9,1:1}`；`budget_cny > 0` | brief 补字段，不重跑 |
| `S1_script` | screenwriter（加载 `deepwhite-screenwriting-v1`） | 1 | `00-brief.json` | `10-script.json`、`10-script.md` | `scenes.length ≥ 3`；`abs(Σest_sec − duration_sec) / duration_sec ≤ 0.15`；每场有 `goal/conflict/value_shift`；台词无书面语 | 重写 ≤2 轮 → CS1 人工 |
| `S2_storyboard` | storyboard × 场景数 | **≤6** | `10-script.json` | `20-shots/scene-<id>.json` | 每场 `shots.length ≥ 2`；每镜 `duration_sec ≤ 8`；`Σ duration_sec` 与 `scene.est_sec` 偏差 ≤20%；`prompt_zh` 无心理描写；`prompt_en` 含 `9:16` + `cinematic`；`est_cost_cny > 0` | 只重跑该场景 ≤2 轮 |
| `S3_assets` | asset-director × 镜头数 | **≤6**（引擎上限 8） | `20-shots.json` + `config/skills-registry.json` | `30-assets/shot-<id>.json` → `manifest.json`、`commands.md` | 每镜 `status ∈ {ok,mock}`；`dry_run=true` ⇒ 全 `mock` 且 `cost_cny=0`；`total_cost_cny = Σ cost_cny`；`spent_cny ≤ 0.8×cap` | 单镜重试 ≤`allow_regenerate`；汇总重跑幂等；熔断跳过的镜头按 §7.1-F3 记 `failed`+`budget_guard_stop` |
| `S4_review` | qc-story/qc-visual/qc-platform 并行 + qc-aggregator | **3+1** | `manifest.json`、`10-script.json`、`30-assets/commands.md` | `40-review/{story,visual,platform}.md`、`review.json` | `verdict = pass`；无 `severity: high`；`scores.{story,visual,compliance} ≥ 6`；`status=ok` 的 `output_path` 文件存在 | `revise` → 只回灌 `regen_shots`，≤`allow_regenerate` 轮（demo=1，`defaults.max_review_rounds=2` 为上限）→ CS2 |
| `S5_publish` | publisher | 1 | `10-script.json`、`40-review/review.json`、`00-brief.json` | `50-publish/publish.json`、`publish.md` | `checklist` 全 `ok:true`；`platform` 与 brief 一致；`duration_sec` 与成片一致（±2s）；`title_options` 任一条 ≤20 字 | 重写 ≤2 轮 → CS3 |
| 收尾 | producer / 脚本 | 1 | 全部 | `99-summary.json`、`run.json` 终态 | `validate-run.mjs` 输出 `PASS`；`run.json.stages` 全为 `done` 或已记录失败原因 | 修数重跑 |

### 4.2 门禁编号口径（消除歧义）

- **6 个阶段节点**：`G0_brief`、`S1…S5`（=契约 §4.7 的 `stages[].id`，逐字一致，不许自创别名）。
- **5 道阶段门禁**：`G1_script`（S1 出口）、`G2_storyboard`、`G3_assets`、`G4_review`（契约 §4.7 示例已用此 key）、`G5_publish`。
- **G0** 是入口校验（brief 合法性），契约 §5 第一行也给了门禁条件，但它校验的是**输入**不是产物，因此不计入「5 道阶段门禁」。
- **`stages[].status` 枚举（契约 §4.7 + §9 决策记录，以 `pipeline/schemas/run.schema.json` 为准）**：`pending | running | done | failed | skipped`。`skipped` 语义 = **该阶段未执行/被跳过**（预算熔断导致剩余镜头不生成，或上游门禁失败导致下游不启动）：**不算失败**，但对应门禁必须**降级**（`gate` 记 `fail`，stage note 标 `budget_stop` / `skipped`），run 不能算完成，必须走 CS2 人工确认。
- `run.json.gate` 的写法：`{"G0_brief":"pass","G1_script":"pass","G3_assets":"fail", ...}`，值 ∈ `pass | revise | fail | timeout`。预算熔断**不新增枚举**：记 `fail`，把 `budget_stop` 写进该 stage 的 note（与 `pipeline.workflow.js` 实现一致）；`99-summary.shots_skipped_by_budget` 记跳过镜数。

### 4.3 S4 三维 → 四分数映射（契约 §4.5 有 4 个分数键，只有 3 个审查员）

| 审查员 | 产出 | 给出的分数键 | 关注点 |
|---|---|---|---|
| `qc-story` | `40-review/story.md` | `story` | 因果链、价值转变、钩子、台词可拍性、反转是否成立 |
| `qc-visual` | `40-review/visual.md` | `visual` | 人物一致性、构图/景别、光线风格连贯、**文件存在性**、首尾帧可用性 |
| `qc-platform` | `40-review/platform.md` | `compliance` + `publish_ready` | 违规词、版权音乐、平台时长/画幅、标题封面合规 |
| `qc-aggregator` | `review.json` | — | 只做机械合并：取三份 `*.md` 的结构化返回值，按规则算 `verdict`，**不得自创分数** |

聚合规则（deterministic，与 `team/roles/qc-reviewer.md` §5 的 B1–B6 一一对应）：
```
blocking = [high issues] ∪ [scores.* < 6 的维度] ∪ [status=ok 但文件缺失] ∪ [dry_run 却出现 ok/cost≠0]
         ∪ [manifest 镜数 ≠ 镜头表镜数] ∪ [同镜 ≥2 条 medium]
verdict = "revise" if blocking 非空 else "pass"
regen_shots = unique(可重生成修复的问题所属 shot_id)   # 去重、保持 shot order；故事层/全片性问题不进
```

---

## 5. 并行扇出设计

### 5.1 扇出点与写冲突消解

| 扇出点 | 并发上限 | 单位 | 每个 Agent 写的文件 | 谁汇总 | 冲突如何被消灭 |
|---|---|---|---|---|---|
| S2 分镜 | ≤6（=场景数） | 1 场景 | `20-shots/scene-<sceneId>.json` | merge：脚本 `merge-shots.mjs` **或** 独立汇总 agent（二选一，见 §15.3-A） | 文件名含 `sceneId`，天然唯一；汇总文件 `20-shots.json` 只由汇总者写 |
| S3 素材 | **≤6**（引擎上限 8 − 编排余量） | 1 镜 | `30-assets/shot-<shotId>.json` | 汇总 agent 写 `manifest.json` + `commands.md` | 每镜独立文件，**禁止**多 Agent 同写 `manifest.json`（这是本设计最重要的一条） |
| S4 审查 | 3 | 1 维度 | `40-review/<dim>.md` | qc-aggregator 写 `review.json` | 维度独立文件；汇总单写 |
| S3 回灌 | ≤6 | 1 镜（`regen_shots`） | 覆盖同 `shot-<id>.json` | 同一汇总 agent 重跑（幂等） | 重跑覆盖式写，不新建文件，避免 manifest 重复条目 |

### 5.2 并发上限的取值理由

- **S3 ≤6（实测约束，非估算）**：2026-12-15 实跑 `run 20261215-1540-night-store`，S3 按 8 路扇出时引擎直接报错 `subagent limit reached (active child limit: 8)`，改成 `assets=3` 才跑通；因此定 **`parallel.assets = 6`**，把余量留给 producer / 汇总 agent（同时活跃 ≤8）。S2 的 6 路实跑正常。**注意**：并发上限是「同时进行中的镜头数」，不是「spawn 的 agent 个数」——见 §12.3 的 worker 复用。
- **S2 ≤6（实测正常）**：短视频剧本 3–6 场是常态；超过 6 场景时批处理 `ceil(N/6)` 批。S2 6 路并发在实跑中未触发引擎上限。
- **S4 =3**：固定三个维度，互不重叠；汇总必须**串行在 3 个审查之后**（需要全部返回值才能算 verdict）。

### 5.3 扇出公式

```
批次(S2) = ceil(N_scene / 6)          批次(S3) = ceil(N_shot / 6)
S3 需调度的镜头数 = N_shot + |regen_shots| × revise轮数
```
实测 demo：`N_scene=3` → 1 批；`N_shot=14` → **3 批（6 + 6 + 2）**。批次数直接决定 S3 墙钟：真实 API 下 `3 批 × 5 min` 远大于其它阶段的总和。

---

## 6. 时间线与耗时估算

### 6.1 单 Agent 耗时假设（估算是给决策用的，不是承诺）

| 单元 | dry_run | 真实 API | 依据 |
|---|---|---|---|
| screenwriter（加载 skill + 写 json+md） | 90–150 s | 同 | 多步创作 + 两份工件 |
| storyboard / 场景 | 45–90 s | 同 | 2–4 镜/场 |
| asset-director / 镜 | 20–40 s | 180–360 s | dry_run 只写命令+mock；真实含排队+轮询+下载 |
| qc 单维度 | 40–90 s | 同 | 读 manifest + 抽检 |
| qc-aggregator | 30–60 s | 同 | 机械合并 |
| publisher | 40–80 s | 同 | 标题/封面/文案/清单 |
| 每层扇出固定开销 | 10–20 s | 同 | 派单 + 收集 |
| 人工确认（每次） | — | 5–15 min | 看工件 + 回话 |

### 6.2 甘特图 A：dry_run · 无人工（典型值，1 字符 = 0.5 min）

```
分钟                 0   2   4   6   8
                     ||||||||||||||||||||
G0 建 run            █
S1 剧本               ███
S2 分镜 ×3               ▓▓
S3 素材 ×14（3 批）        ▓▓▓▓▓
S4 自检 3+1                     ▓▓▓
S5 发布                            ██
收尾/校验                            █
门禁/确认点          ◆   ◆ ◆    ◆  ◆  ◆
```
`█` 串行段（关键路径不可压缩）｜`▓` 并行段（并发已用满）｜`◆` 门禁/checkstop 时刻

### 6.3 甘特图 B：真实 API · 无人工（含一轮 S4 revise 回灌，1 字符 = 1 min）

```
分钟                      0   4   8   12  16  20  24  28
                          ||||||||||||||||||||||||||||||
G0 建 run                 █
S1 剧本                    █
S2 分镜 ×3                  ▓
S3 草稿 720p ×14（3 批）     ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓
S4 自检 3+1                                  ▓▓
S3 回灌 regen                                  ▒▒▒▒▒
S4 复审                                             ▓
S5 发布                                              █
收尾/校验                                            █
门禁/确认点               ◆ ◆◆               ◆       ◆◆
```
`▒` 回灌段（只重跑 `regen_shots`，≤6 镜 = 1 批）｜收尾 0.5 min 紧随 S5（27.3→27.8），未单独画行
**唯一瓶颈是 S3**：`墙钟(S3) ≈ ceil(N_shot/6) × t_gen`（14 镜 ⇒ 3 批）。把 t_gen 从 5 min 压到 3 min，端到端 27.8 → ≈21.8 min；其它阶段怎么优化都只省 1–2 min。
**基线数据**：本节耗时与批次数按**实测 run `20261215-1540-night-store`（54s / 14 镜 / 3 场）**计算；其中 S3 并发上限 6 是 2026-12-15 实跑发现的引擎硬约束（8 路会报 `active child limit: 8`），不是估算值。

### 6.4 四档端到端估算

| 档位 | G0 | S1 | S2 | S3 | S4 | 回灌+复审 | S5 | 收尾 | **端到端** |
|---|---|---|---|---|---|---|---|---|---|
| A · dry_run，无人工 | 0.5 | 1.5 | 1.2 | 2.4（3 批） | 1.5 | — | 0.8 | 0.5 | **≈8.4 min**（区间 6–11） |
| B · 真实 API，无人工 | 0.5 | 1.5 | 1.2 | 15.8（3 批） | 1.5 | 6.0 | 0.8 | 0.5 | **≈27.8 min**（区间 22–38） |
| C · dry_run + 3 次人工确认 | 同 A | 同 | 同 | 同 | 同 | 同 | 同 | 同 | **≈8.4 + 15~45 = 23–54 min** |
| D · 真实 API + 3 次人工确认 | 同 B | 同 | 同 | 同 | 同 | 同 | 同 | 同 | **≈27.8 + 15~45 = 43–73 min** |

**Agent 数量口径**（实测 54s / 3 场 / 14 镜）：
- 任务单元：1(producer) + 1(编剧) + 3(分镜) + 14(镜) + 1(素材汇总) + 3(审查) + 1(审查汇总) + 1(发布) = **25 个单元**
- 实际 spawn 的 teammate：**17–25 个**。25 = 每镜一个 worker；17 = 14 镜复用 6 个 worker（§12.3，2/2/2/2/3/3 镜）+ producer/编剧/3 分镜/素材汇总/3 审查/审查汇总/发布
- 同时活跃峰值：**≤8**（6 素材 worker + producer + 汇总 = 8，正好等于引擎 `active child limit`，不许再加）

### 6.5 敏感性（给 Lead 排期用）

```
T_total ≈ 2.0                                    # G0 0.5 + S1 1.5（含扇出开销）
        + 1.2                                    # S2（3 场 1 批）
        + ceil(N_shot/6) × t_batch + 0.6         # S3 草稿（真实 API 主导项）+ 素材汇总
        + 1.5                                    # S4 审查 1.0 + 审查汇总 0.5
        + revise_rounds × (ceil(|regen|/6) × t_batch + 1.0)
        + 0.8 + 0.5                              # S5 发布 + 收尾
        + n_checkstop × t_human
```
校验（14 镜 ⇒ S3 3 批）：dry_run（`t_batch=0.6`）⇒ 2.0+1.2+2.4+1.5+0.8+0.5 = **8.4**；真实 API（`t_batch=5.0`，1 轮 revise 1 批）⇒ 2.0+1.2+15.8+1.5+6.0+0.8+0.5 = **27.8**。
镜头数每 +6 → 真实 API 多 +1 个生成批（+3~6 min）；dry_run 多 +0.6 min。并发从 8 降到 6 的代价就是「14 镜从 2 批变 3 批」。

---

## 7. 失败、重跑与超时

### 7.1 失败矩阵

| # | 触发 | 判据（谁判） | 动作 | 影响范围 | 上限 / 升级 |
|---|---|---|---|---|---|
| F1 | 单镜生成失败 | `shot-<id>.json` 返回 `status=failed`（asset-director） | 同镜重试，`attempts+1`，重跑同一 worker | 1 镜 | `allow_regenerate`（brief 字段，demo=1，默认 2）次；超限 → manifest 记 `failed`，`99-summary.failed_shots[]` |
| F2 | S4 判 `revise` | `review.json.verdict=revise`（qc-aggregator） | **只把 `regen_shots` 回灌 S3**，其余镜头不动；随后只重跑 S4 | regen_shots 镜数 + S4 | ≤`allow_regenerate` 轮（demo=1；`defaults.max_review_rounds=2` 为上限）；仍 revise → **CS2 人工终审** |
| F3 | 预算熔断 | 本批 `spent + 预估 > 0.8 × cap`（producer/脚本；demo cap=¥60 ⇒ 熔断线 ¥48） | 停新生成；跳过的镜头写进 `manifest.shots`：`status:"failed"` + `model:"budget-guard"` + `error:"budget_guard_stop: ..."`（**manifest 三值仍合法**）；该阶段 `stages[].status = "skipped"`，`gate.G3_assets="fail"`（note 标 `budget_stop`）；`99-summary.shots_skipped_by_budget` | 剩余镜头 | 人工决定：降级 cheap/480P / 追加预算 / 接受现有镜头 |
| F4 | 门禁不过（S1/S2/S5） | 门禁布尔表达式（producer/脚本） | 打回同一 Agent 重做该单元 | 该阶段 | 2 轮；再不过 → 人工 |
| F5 | Agent 静默/超时 | 派单后 5 min 无产出且无消息（Lead） | ①`send_message` 催办 1 次（2 min 窗口）②`interrupt_agent` ③`reopen` task 重派 | 该单元 | 重派 2 次；仍失败记 stage `failed` 并降级 |
| F6 | 文件冲突/串写 | 同一文件被两个 owner 写过（validate 或 Lead 发现） | 以「一个文件一个主人」为裁决依据，回滚非法写入者，重跑其正确 owner | 1 文件 | — |
| F7 | 虚报视频已生成 | qc 发现 `status=ok` 但文件不存在 / 无 `command` | 该镜判 `high` issue，强制 `regen`；`asset-director` 记一次违规 | 1 镜 | 2 次违规 → 该角色下线，Lead 亲自接手 S3 |
| F8 | 整 run 超时 | 墙钟 > 2×估算上限（dry_run 20 min / 真实 API 60 min） | 冻结当前工件，转人工；已完成的阶段保留 | 全 run | — |

### 7.2 断点续跑

- 状态以 `run.json.stages[].status` 为准，取值 `pending | running | done | failed | skipped`（契约 §4.7 已冻结，以 `pipeline/schemas/run.schema.json` 为准）。`skipped` 不阻断续跑：它表示该阶段未执行（预算熔断/上游失败），恢复时按 F3/F4 重跑该阶段即可。
- 重跑前先读 `run.json`，`done` 的阶段**跳过**；`running` 且无心跳 → 判 F5。
- 所有重跑**幂等**：写同一路径覆盖（`scene-<id>.json` / `shot-<id>.json` / `review.json`），不产生 `-v2` 文件（避免下游读到两版）。

### 7.3 超时预算（每单元）

| 单元 | 软超时（催办） | 硬超时（中断重派） |
|---|---|---|
| screenwriter | 4 min | 8 min |
| storyboard / 场景 | 3 min | 6 min |
| asset-director / 镜（dry_run） | 2 min | 5 min |
| asset-director / 镜（真实 API） | 8 min | 15 min |
| qc 单维度 | 3 min | 6 min |
| 汇总/发布 | 3 min | 6 min |

---

## 8. 成本模型

### 8.1 单价（**以 `config/skills-registry.json` 为准**）

> **实价见 registry**：scout 已落盘 `config/skills-registry.json`（2026-12-15 抓取，MiniMax / 阿里云百炼官方牌价折算），`pipeline` 运行时读它；只在 registry 缺字段时才回落 `defaults.pricing_fallback`。契约 §6 的金额是占位示意，**预算与金额口径以 Lead 的 §9 决策记录为准（默认 cap ¥60）**。

| 档位 | 用途 | 草稿 720p | 成片 1080p(2K) | 来源备注 |
|---|---|---|---|---|
| `primary`（beatra / minimax-h3） | 人物/情绪/反转镜头 | **¥2.50/5s** | **¥4.00/5s** | MiniMax 768P ¥0.50/s、2K ¥0.80/s；H3 无 1080P 档，用 2K 口径 |
| `fallback`（user_87b8e34f / minimax-h3） | primary 不可用时切换 | ¥2.50/5s | ¥4.00/5s | 同底座同牌价，切 fallback 不改成本模型 |
| `cheap`（video-master → 通义万相 wan2.2-kf2v-flash） | 空镜/转场/全片草稿 | **¥1.00/5s** | **¥2.40/5s** | 阿里云百炼 720P ¥0.20/s、1080P ¥0.48/s；480P 可到 ¥0.50/5s |

**为什么默认预算从 ¥30 上调到 ¥60（Lead §9 决策）**：按 registry 实价，60s 全片草稿若用 primary 768P 约 ¥27–30，会直接吃穿原 ¥30 预算的 80% 熔断线；上调到 ¥60 后熔断线 ¥48，能覆盖「草稿全片 + 抽检/重出若干 2K 镜」并留余量。金额口径以 `defaults.json` / `brief.budget_cny`（均已同步为 60）为准。

### 8.2 公式

```
镜成本       = ceil(duration_sec / 5) × price_per_5s(tier, resolution)   # 单价来自 registry
草稿成本     = Σ_所有镜头 (tier=cheap 优先，720p 价) × (1 + 重试率)
成片成本     = Σ_通过审查的镜头 (1080p/2K 价，primary 优先)   # 只对 review 判过的镜头
总成本       = 草稿成本 + 成片成本 + 回灌成本(与草稿同价)
预算判据     = 每次扇出前：spent + 本批预估 ≤ 0.8 × cap_cny
```

### 8.3 demo 口径（建模基线 12 镜 × 5s，cap=¥60 ⇒ 熔断线 ¥48，registry 实价）

| 方案 | 计算 | 成本 | 占 cap | 结论 |
|---|---|---|---|---|
| 全草稿 primary 720p | 12 × 2.5 | ¥30.0 | 50% | 可行但吃掉一半预算，成片只剩 ¥18（约 4 镜 2K） |
| **全草稿 cheap 720p** | 12 × 1.0 | **¥12.0** | 20% | ✅ **硬规则：草稿 cheap-first** |
| **两段式·标准（推荐）**：cheap 草稿 + primary 1080p ×9 | 12.0 + 36.0 | **¥48.0** | 80% | 成片覆盖 9/12 镜，正好用满熔断线 |
| 两段式·保守：cheap 草稿 + primary 1080p ×5 | 12.0 + 20.0 | **¥32.0** | 53% | 留 ¥16 给重试/补镜 |
| 两段式·低画质全覆盖：cheap 草稿 + cheap 1080p ×12 | 12.0 + 28.8 | ¥40.8 | 68% | 12 镜全 1080p，画质档低一档 |
| 全成片 primary 1080p（不计草稿） | 12 × 4.0 | ¥48.0 | 80% | 恰在熔断线，无重试余量 |
| 全流程 primary（草稿 720p + 成片 1080p） | 30.0 + 48.0 | ¥78.0 | 130% | 超预算，需 cap ≥ ¥98 |

- **60s 成片成本区间：¥12（只交付 cheap 720p 全片草稿）～ ¥48（熔断前硬上限）**，典型 **¥32–48**。重试价：1 镜草稿 ¥1（cheap）/ ¥2.5（primary）；1 镜成片 ¥2.4（cheap 1080p）/ ¥4（primary 2K）。
- **硬规则（两条，不许优化掉）**：①**草稿 cheap-first**——草稿全片走 `cheap`（H3-Lite ¥1.30/5s 或 万相 kf2v ¥1.00/5s）；②**成片只对通过镜头出 2K/1080p**，不许全片重出。
- **降本杠杆**（均来自 registry `billing_note`）：草稿走 `cheap`（¥12 vs ¥30=primary，省 60%）；primary 底座降档到 H3-Lite ¥1.30/5s 或 H3-Highspeed ¥2.00/5s；空镜压到 480P（¥0.50/5s）。
- **熔断与假账**：`spent_cny > 0.8 × cap` 立即熔断（F3）；`dry_run=true` 时全部 `cost_cny: 0`、`total_cost_cny: 0`（防造假同时防「假账」）。
- **实测基线（用来校准上表）**：run `20261215-1540-night-store` 为 54s / **14 镜**，`run.json.budget.est_cny = 29.1`（草稿全 primary 口径）；同片草稿走 cheap 约 ¥14。上表按 12×5s 建模，镜数变多时按 §8.2 公式线性放大。
- **给 storyboard 的隐含约束**：`model_hint: cheap` 的镜头必须占多数（空镜/转场/环境建立），否则草稿阶段吃光预算——这条写进了 `team/roles/storyboard.md` 的价格表。

---

## 9. 与 `pipeline/pipeline.workflow.js` 的对应关系

脚本是 DSH `workflow` 工具的**脚本体**（不是 node 脚本）：无文件系统权限，只拼 prompt、扇出、收结构化值、聚合。因此**每一格的落盘都必须由子 Agent 完成**。

| 阶段 | `phase()` | 扇出调用 | 并发 | 子 Agent prompt 必带 | 脚本侧聚合 | 返回/写入 |
|---|---|---|---|---|---|---|
| `G0_brief` | `phase('G0_brief')` | 阶段外 `scaffold-run.mjs`（或 1 个 agent 跑它） | 1 | brief 绝对路径、`runId` | 读回 brief 的场景数与预算 | `00-brief.json`、`run.json` |
| `S1_script` | `phase('S1_script')` | `agent(prompt, {schema: scriptSchema})` | 1 | `team/roles/screenwriter.md` 全文、`00-brief.json`、输出 `10-script.json`+`10-script.md` | 校验 ≥3 场、`Σest_sec` 偏差 | 结构化 script → 供 S2 派单 |
| `S2_storyboard` | `phase('S2_storyboard')` | `pipeline(scenes, s => agent(...))` | **≤6** | `team/roles/storyboard.md`、`10-script.json` 的**该场景片段**、输出 `20-shots/scene-<id>.json` | 收集各场返回值；分镜合并（`merge-shots.mjs` 或汇总 agent） | `20-shots.json` |
| `S3_assets` | `phase('S3_assets')` | `pipeline(shots, s => agent(...))` → 汇总 `agent()` | **≤6** | `team/roles/asset-director.md`、镜头对象、`skills-registry.json`、**写 `30-assets/shot-<id>.json`（禁止写 manifest）** | 汇总 agent 合并 `manifest.json` + `commands.md`；预算累加检查 | `manifest.json` |
| `S4_review` | `phase('S4_review')` | `parallel([3 × agent])` 然后 1 个 `agent(aggregate)` | **3+1** | `team/roles/qc-reviewer.md`、`manifest.json`、`10-script.json`、维度名 | 收 3 份结构化分数 → 交汇总 agent 写 `review.json` | `review.json`、`verdict` |
| `S5_publish` | `phase('S5_publish')` | `agent(prompt)` | 1 | `team/roles/publisher.md`、`10-script.json`、`review.json`、brief | 校验 checklist 全 ok | `publish.json`、`publish.md` |
| 收尾 | 无独立 phase（挂在 `S5_publish` 末尾） | `agent()` 或脚本 | 1 | 全量工件路径 | 汇总 | `99-summary.json`、`run.json` 终态 |

**脚本三条硬约束**（供 engineer 对齐）：
1. `args = { runId, briefPath, dryRun }`，默认 `briefPath = briefs/demo-001.brief.json`；所有路径一律传**绝对路径**（子 Agent 的 cwd 未必一致）。
2. **没有任何子 agent 写 `manifest.json`**；只有汇总 agent 写，且只写一次（重跑时覆盖）。
3. 任何单元失败返回 `null`/该阶段 `failed`，**不阻塞**其它场景/镜头（契约 §8.1）；失败清单进 `99-summary.json`，不吞掉。

**两种编排等价性验收**：同一 brief 分别跑 Workflow 与 Team 模式，两份 run 的 `validate-run.mjs` 都应 `PASS`，工件文件集合应一致（内容可不同）。

---

## 10. 防「Agent 编造视频已生成」

Agent 最常见的作弊：嘴上说「已生成 12 个镜头」，实际没落盘或没文件。四道闸：

### 闸 1 · 枚举封死（schema 层）
`manifest.shots[].status ∈ {ok, mock, failed}`，没有第四个值。`dry_run=true` ⇒ **必须**全 `mock` 且 `cost_cny=0`；出现 `ok` 一律 `FAIL`。**「skipped」不是合法状态**：预算熔断跳过的镜头也写成 `status:"failed"` + `error:"budget_guard_stop: ..."`（见 §15.3-B 的落地结论）。

### 闸 2 · 路径必填 + 存在性核对（qc 层）
- 每个 `status=ok` 的条目必须有 `output_path` 且**相对 run 根**可解析；
- `qc-visual` 必须逐条核对文件存在性，把 `missing_files: []` 写进结构化返回值；非空 → 直接给 `severity: high`；
- `asset-director` 除 `output_path` 外必须给出 `command`（真实调用时的完整命令），`qc` 抽检 1 镜要求其可复现。

### 闸 3 · 机器裁判（工具层）
`pipeline/scripts/validate-run.mjs` 是最终裁决者，任一不满足即 `FAIL`：
- 必需文件全在、JSON 可 `JSON.parse`、契约必填字段齐；
- `dry_run=true` 而出现 `status=ok` → FAIL；
- `total_cost_cny ≠ Σ cost_cny` → FAIL；
- `manifest.shots` 的镜头数与 `20-shots.json` 不等 → FAIL；
- `review.verdict=pass` 但某 `scores.* < 6` 或存在 `high` → FAIL；
- `publish.checklist` 有 `ok:false` → FAIL。
- **熔断 run 是例外，且必须如实失败**：跳过镜头落 `failed` 后，`validate-run.mjs` 会判 FAIL（它把任何 `failed` 视为未完成）——这是**预期行为**，不要为了 PASS 改状态。熔断 run 的收尾口径是「止损归档 + CS2 人工决策」，见 RUNBOOK §9。

### 闸 4 · 三方交叉（数据一致性）
`99-summary.json` 与 `manifest.json` 的「镜数 / 成本 / 失败镜数」必须一致，与 `20-shots.json` 的镜数一致。三方对不上 ⇒ 至少一方在编。

**违规处置**：单次 → 该镜判 `high` 强制重跑；同一角色 2 次 → 下线，Lead 亲自接手该阶段，并把事件写进 `40-review/*.md` 的「证据」段（保留追责链）。

---

## 11. 人机协作：三个 checkstop

| | CS1 剧本通过 | CS2 成片终审 | CS3 发布确认 |
|---|---|---|---|
| 时机 | S1 出口（G1 判定 pass 后） | S4 出口（G4 pass 或 revise 用尽后） | S5 出口（G5 pass 后） |
| 谁确认 | Lead（或甲方） | Lead（或甲方） | Lead（或运营号主本人） |
| 看什么 | `10-script.md` 前 30 行 + `10-script.json.scenes[].est_sec` 求和 + `synopsis` | `40-review/review.json`（verdict/scores/issues）+ 抽看 1–2 个 `output_path` | `50-publish/publish.md` 全表 + `checklist` 逐项 |
| 通过动作 | 派 S2 批 | 派 S5（先出 1080p 成片集） | 人工上传（本轮**不自动发布**，契约 §1） |
| 不通过动作 | 回写修改意见给 screenwriter（≤2 轮），`reopen` S1 task | 指定 `regen_shots` 追加一批回灌 S3（≤`allow_regenerate` 轮） | 回 publisher 改标题/封面/文案，不动视频 |
| 超时 | 无（人工不受自动超时约束） | 无 | 无 |
| 消息模板 | RUNBOOK §7-CS1 | RUNBOOK §7-CS2 | RUNBOOK §7-CS3 |

**为什么要这三个点**：CS1 是「钱还没花」的最后机会（剧本错了，后面 14 镜全白烧）；CS2 是「钱已花但还没发布」的止损点；CS3 是唯一有对外影响的动作，必须留人。

---

## 12. 角色、写作用域与 spawn 拓扑

### 12.1 角色表（契约 §7 展开）

| 文件 | 角色 | 一句话职责 | 写作用域（唯一允许写的） | 输入 |
|---|---|---|---|---|
| `team/roles/producer.md` | producer | 建 run、判门禁、记预算、汇总终态 | `run.json`、`99-summary.json` | 全部工件 |
| `team/roles/screenwriter.md` | screenwriter | 加载 deepwhite skill 出可拍剧本 | `10-script.json`、`10-script.md` | `00-brief.json` |
| `team/roles/storyboard.md` | storyboard | 场景→镜头→提示词/首尾帧/成本 | `20-shots/scene-<sceneId>.json`（1 场 1 文件） | `10-script.json` |
| `team/roles/asset-director.md` | asset-director | 出素材（dry_run 出命令+manifest 条目） | `30-assets/shot-<shotId>.json`、`30-assets/commands.md`（仅汇总者写 manifest） | `20-shots.json`、registry |
| `team/roles/qc-reviewer.md` | qc-reviewer | 三维审查 + 汇总 verdict | `40-review/<dim>.md`、`40-review/review.json`（仅 aggregator） | manifest、script、commands |
| `team/roles/publisher.md` | publisher | 标题/封面/文案/发布清单 | `50-publish/publish.json`、`publish.md` | script、review、brief |

### 12.2 spawn 拓扑与顺序

```
1) producer            ← 最先，建骨架 + 持 run.json
2) screenwriter        ← S1（需要 1 个，加载 skill）
   ── G1 + CS1 ──
3) storyboard ×3（≤6）  ← 每场一个，名字 sb-<sceneId>
   ── G2 ──
4) asset-director ×6   ← 按镜头分批（引擎 active child limit=8，6 是安全上限），名字 asset-<shotId>；每 worker 1–3 镜
   ── G3 ──
5) qc ×3 + qc-aggregator
   ── G4 + CS2 ──
6) publisher
   ── G5 + CS3 ──
7) producer 收尾（或复用 step1 的 producer）
```

- **只有 Lead 能 `spawn_teammate`**（teammate 不能再 spawn），所以扇出全部由 Lead 执行；teammate 之间只发 `send_message`。
- **引擎硬约束（实测）**：DSH workflow 的 `active child limit = 8`，超过即报 `subagent limit reached`。所以任何时刻「活跃子 Agent」≤8：S3 用 6，留 2 个给 producer / 汇总。
- 名字必须 lower-kebab-case 且唯一：`producer`、`sw-main`、`sb-s1`、`asset-s1-01`、`qc-story`、`qc-agg`、`pub-douyin`。

### 12.3 worker 复用（省钱省时，推荐）

不要为 14 镜 spawn 14 个 agent（每个 spawn 约 15–40 s 开销）。做法：spawn `min(6, ceil(N_shot/2))` 个 worker，每个串行处理 2–3 镜。14 镜 → **6 个 worker（2/2/2/2/3/3 镜）**，并发 ≤6（合规），spawn 开销从 14 份降到 6 份，总墙钟基本不变（单镜 20–40 s，串行 2 镜仍短）。
真实 API 场景：**6 并发 × 1 镜/worker**（不是 8），因为引擎上限是 8 且要给编排留余量，且生成是长尾等待——14 镜正好 3 批。

### 12.4 写作用域是「建议」不是锁

团队工具里的 `write_scopes` 只是 advisory。真正的保护是 3 条纪律：
1. 每个目录**只有 1 个角色**写（表 §12.1）；
2. 同角色多实例时，**文件名里必须带实例 ID**（`scene-<id>` / `shot-<id>`）；
3. 汇总类文件（`20-shots.json` / `manifest.json` / `review.json`）**只允许汇总者单写**，且汇总者不写其它东西。

---

## 13. 可观测性

- **单一状态源**：`run.json`。任何「现在到哪一步了」的问题只查它，不看聊天记录。
- **handoff 消息 5 要素**（每个角色文件的末尾都给了模板）：做了什么 / 工件路径 / 怎么验证 / 已知问题 / 下一步派给谁。
- **心跳判据**：派单时记录 `t0`；Agent 完成会发消息。若 `now - t0 > 软超时`（§7.3）且无消息 → F5。
- **证据留痕**：`40-review/*.md` 里必须写「抽检了哪个文件/命令」，让「通过」可追责；`commands.md` 是真实调用时的可复现命令清单。
- **预算可见**：每批扇出前把 `spent / cap` 写进 `run.json.budget`，熔断时人一眼能看到停在哪。

---

## 14. 主要风险与缓解

| 风险 | 影响 | 缓解 |
|---|---|---|
| Agent 静默（无消息也无文件） | 整条流水线卡住 | 软/硬超时 + `interrupt_agent` + `reopen` 重派（F5） |
| 多 Agent 同写 manifest | 工件损坏、丢镜头 | 架构上禁止（每镜一文件 + 单汇总者） |
| 虚报视频已生成 | 交付假货，最严重 | 四道闸（§10）+ validate-run.mjs 机器裁判 |
| 预算失控（全 1080p） | 超支 | 两段式 + 80% 熔断 + cheap 档 |
| 提示词不可拍（心理描写） | 生成出来是抽象废片 | S2 门禁 + qc-visual 抽检 + `prompt_zh` 禁心理描写 |
| 人物一致性差 | 观众出戏 | 首帧参考（`first_frame.required=true`）+ qc 跨镜比对 + 服装/发型写进 prompt |
| 单 Agent 上下文爆炸（14 镜全塞一个 agent） | 质量断崖 | 每镜一 agent，只给它那一个镜头对象 |
| **引擎并发上限（实测 active child limit=8）** | 扇出超限直接报错中断，整批白跑 | S2/S3 并发上限均设 6，留 2 个余量给 producer/汇总；超限即降 `parallel.assets` 并分批（§5.2、RUNBOOK 故障表） |
| 契约被临时改字段 | 全线崩 | 契约冻结；冲突走 §15.3 由 Lead 裁决，不在实现里私改 |

---

## 15. 验收与待裁决项

### 15.1 本文对照契约 §9 的自检

| 契约要求 | 本文位置 | 状态 |
|---|---|---|
| §9.3 覆盖四阶段、并行点、门禁、失败重跑、预算，且有 Agent 数量/耗时估算 | §4、§5、§6.4、§7、§8 | ✅ |
| §9.7 角色提示词可直接使用，含输出路径与禁止事项 | `team/roles/*.md` 6 个 | ✅ |
| §8.2 Agent Team 模式操作手册 | `team/RUNBOOK.md` | ✅ |
| §8.1 与 pipeline.workflow.js 对应 | §9 | ✅ |

### 15.2 给 pipeline-engineer 的 9 条实现 checklist

1. `phase()` 名字固定为**下划线形式**（与已落盘的 `pipeline.workflow.js` 一致）：`G0_brief / S1_script / S2_storyboard / S3_assets / S4_review / S5_publish`（收尾不单开 phase）。
2. S2/S3 用 `pipeline()`（无 barrier）而不是 `parallel()`：单个场景/镜头失败不该拖住别人。
3. **`parallel.assets = 6`（硬约束，实测）**：引擎 `active child limit = 8`，8 路扇出实测报 `subagent limit reached`；S3 用 6 并分批 `ceil(N/6)`，`defaults.json` 里不许再写回 8。
3. 每镜 agent 的 prompt 里**明确写「只写 `30-assets/shot-<id>.json`，禁止写 manifest.json」**——这是最容易踩的坑。
4. 汇总 agent 的 schema 要包含 `{total_cost_cny, shots:[{shot_id,status,cost_cny,output_path}]}`，脚本拿它做预算累加与交叉校验。
5. 预算检查放在**扇出之前**（脚本侧），每批一次；超 0.8×cap 就停新生成，跳过镜头按 F3 落 `failed` + `budget_guard_stop`，`gate.G3_assets="fail"`。
6. 所有路径传绝对路径；`runId` 缺省从 brief 读。
7. 返回值 `{ runId, stages, gate, artifacts }`，`stages[].id` 逐字等于契约 §4.7 的六个 id。
8. 不要在脚本里 `JSON.parse` 大文件——脚本无 fs 权限；让 agent 回结构化对象。
9. S3 分批时**先算批次再派单**：`ceil(N_shot/6)`，把批次写进 `log()`，避免「一次塞 14 个 thunk」把引擎打爆（`pipeline()` 只保证结果无 barrier，不保证并发受限，需自行分批）。

### 15.3 契约冲突与落地结论（4 条）

- **A · `20-shots.json` 的产出者**：契约 §3 说「合并器产出，可为 json 数组汇总」。**落地**：Workflow 模式由脚本 `merge-shots.mjs` 产（engineer 已实现）；Team 模式由 `producer` 用同一脚本的 node 命令产（保持单写）。契约未限定执行者，**不算冲突**。
- **B · 预算熔断时剩余镜头的状态**：契约 §4.4 封死 `status ∈ {ok,mock,failed}`，而 task-3 写「剩余镜头标 skipped」。**落地（engineer 已按此实现）**：跳过镜头写进 `manifest.shots`，`status:"failed"` + `model:"budget-guard"` + `error:"budget_guard_stop: 预估成本将超过熔断线，未发起生成"`——**三值仍然合法、审计可查**；`gate.G3_assets="fail"`，stage note 标 `budget_stop`，`99-summary.shots_skipped_by_budget` 记数。无需改契约。
- **C · `run.json.stages[].status` 枚举（已裁决）**：契约 §4.7 + §9 决策记录已冻结为 `pending | running | done | failed | skipped`，以 `pipeline/schemas/run.schema.json` 为准。**`skipped` 语义**：该阶段未执行/被跳过（预算熔断导致剩余镜头不生成，或上游门禁失败导致下游不启动）——**不算失败**，但**对应门禁必须降级**（`gate` 记 `fail`，stage note 标 `budget_stop` / `skipped`），run 不能算完成，必须走 CS2 人工确认。**实测例证**：run `20261215-1540-night-store` 里 S4 门禁未通过，`S5_publish` 即记为 `skipped`（不是 `failed`）。**注意**：`skipped` 只属于 `stages[].status`；`manifest.shots[].status` 仍是三值 `ok|mock|failed`（见 B），两者不要混用。
- **D · 预算口径（已裁决）**：Lead §9 决策把默认预算 **¥30 → ¥60**（`pipeline/config/defaults.json` 与 `briefs/demo-001.brief.json` 已同步），因为按 registry 实价，60s 全片草稿用 primary 768P 约 ¥27–30，会吃穿原 ¥30 预算的 80% 熔断线。调整后熔断线 **¥48**。**金额一律实价见 registry**（primary 草稿 ¥2.5、成片 2K ¥4.0；cheap 草稿 ¥1.0、1080p ¥2.4，均每 5s）；契约 §6 的金额只是占位示意，以本文 §9 决策记录与 `defaults.json` 为准。**硬规则保留**：草稿 cheap-first（H3-Lite / 万相 kf2v），成片只对通过镜头出 2K/1080p。

---

## 附：文件清单（本文档体系的全部产物）

```
docs/02-agent-workflow-design.md     本文
team/RUNBOOK.md                      Agent Team 模式操作手册（可照做）
team/roles/producer.md               制片统筹      - 建 run / 判门禁 / 记预算 / 汇总
team/roles/screenwriter.md           编剧          - deepwhite skill → 10-script.*
team/roles/storyboard.md             分镜/提示词    - scene-<id>.json
team/roles/asset-director.md         素材生成       - shot-<id>.json / commands.md
team/roles/qc-reviewer.md            内容自检       - 40-review/*
team/roles/publisher.md              发行          - 50-publish/*
```
