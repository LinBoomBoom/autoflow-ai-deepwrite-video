> 本文件为 autoflow-ai-deepwrite-video 技能包内版本；文中 `docs/00-contract.md` 对应 `references/contract.md`，`team/roles` 对应 `roles/`，`pipeline/config` 对应 `config/`，`pipeline/scripts` 对应 `scripts/`，`pipeline/*.workflow.js` 对应 `workflows/`。
> 除上表外，正文中的其余开发环境路径均为原项目记录，阅读时按本包目录与你的项目根换算。

# team/RUNBOOK · Agent Team 模式操作手册（v2 · 8 阶段）

> 适用：需要**人工门禁 / 甲方改稿 / 预算敏感 / 需要追责**的正式出片。批量出片走 `workflows/pipeline.workflow.js`（Workflow 模式）。
> 读者：**Lead**（唯一能 `spawn_teammate`、唯一能代签门禁的人）。
> 契约：`references/contract.md`（v2）；设计说明：`references/pipeline.md`；制片台协议：`references/workbench.md`。
> v2 与 v1 的差别：多了**S2 定版**（art-director）与 **S5 组装**（editor）两个阶段、多一道 **CS2 定版确认**、发布拆成**抖音/红果双包**。

---

## 0. 三分钟总览

```
G0 建 run ─▶ S1 剧本 ─G1/CS1─▶ S2 建模定型 ─G2/CS2─▶ S3 分镜分片 ─G3─▶ S4 分片产出 ─G4─▶ S5 组装 ─G5─▶ S6 自检 ─G6/CS3─▶ S7 双平台 ─G7/CS4─▶ 人工上传
            producer   screenwriter   art-director      storyboard      asset-director    editor      qc ×4        publisher ×2
```

| # | 阶段 | 执行者（spawn 名） | 并发 | 谁判门禁 | 人工确认 |
|---|---|---|---|---|---|
| G0 | 建 run | producer | 1 | producer（字段校验） | — |
| S1 | 剧本 | `s1-screenwriter` | 1 | producer 判 + Lead 复核 | **CS1** |
| S2 | 建模定型 | `art-director` + `bible-char-*` / `bible-scene-*` | ≤6 | art-director 出 `bible.status=locked`，producer 复核 G2 | **CS2** |
| S3 | 分镜 + 分片 | `sb-<sceneId>` ×N + `story-sum` | ≤6 | producer（refs 可回溯、片段链连续） | — |
| S4 | 分片产出 | `asset-<segId>` ×M + `asset-sum` | **≤6**（引擎上限 8） | producer（含预算、`chain_ok`） | — |
| S5 | 组装 | `editor` | 1 | producer（EDL 覆盖/时长/字幕/母版双规格） | — |
| S6 | 自检 | `qc-story/visual/platform` + `qc-agg` | 3+1 | `qc-agg` 出 verdict，producer 复核 | **CS3** |
| S7 | 双平台发布 | `pub-douyin` + `pub-hongguo` | 2 | producer（两包都 ready） | **CS4** |

**四条铁律**（违反任何一条，本 run 作废重来）：
1. 只有 Lead 派单、只有 Lead 代签 checkstop；
2. **剧本不直接进视频**：S2 定版没锁（`bible.status!="locked"`）不许进 S3；
3. 一个文件一个主人，`manifest.json` 只有 `asset-sum` 能写，`bible.json` 只有 `art-director` 能写；
4. `dry_run=true` 时任何 `status:"ok"` 都是造假，**声称定版图已生成**同样是造假。

---

## 1. 前置检查（30 秒）

```powershell
cd <项目根>
# 1) 契约与角色文件齐
Test-Path references\contract.md, references\pipeline.md, references\team-runbook.md
(Get-ChildItem roles\*.md).Name -join ', '   # 期望 8 个（含 art-director / editor）
# 2) 工具链在
Test-Path scripts\scaffold-run.mjs, scripts\validate-run.mjs, scripts\workbench.mjs, scripts\actions.mjs
# 3) brief 合法（用 node 读，避免 PowerShell 编码问题）
node -e "const b=require('./briefs/demo-001.brief.json');console.log(b.runId,b.duration_sec,b.budget_cny,b.dry_run,b.platform)"
# 4) registry 在（缺了就回落 defaults.pricing_fallback，并在 99-summary.notes 标 pricing=fallback）
node -e "const r=require('./config/skills-registry.json');console.log(r.primary.pricing, r.cheap.pricing)"
# 5) 运行参数与本文口径一致（并行 6/6/6/3、预算 60、熔断 0.8、重试 2）
node -e "const d=require('./config/defaults.json');console.log(d.parallel, d.budget_cny, d.budget_stop_ratio, d.retries)"
```
不满足：缺工具链 → 等实现落盘；缺 registry → 用 `defaults.pricing_fallback`（¥0.8/¥2.0）并在 `99-summary.notes` 记「pricing=fallback」。

---

## 2. Step 1 · 建 run 骨架

```powershell
node "<assetRoot>\scripts\scaffold-run.mjs" --brief "briefs\demo-001.brief.json"
Get-ChildItem "runs\<runId>" -Recurse | Select-Object FullName
```
期望：`00-brief.json`、`run.json`（**8 阶段**全 `pending`、`pipeline_version:"2.0"`）、`15-bible/`、`20-shots/`、`25-segments/`、`30-assets/`、`35-edit/`、`35-master/`、`40-review/`、`50-publish/`、`60-workbench/`。
**先记下 runId**，后面所有路径都用它替换 `<runId>`。

> v1 旧 run（如 `examples/demo-run`）不要拿来做 Team 模式演练：它没有定版/分片工件，按 v1 规则校验。

---

## 3. Step 2 · 建任务板（`team_task_create`）

### 3.1 两种建法

- **完整档（推荐，并发 ≥4 或需要追责时）**：一个工作单元一个 task（v2 一条 60s 片约 30 个单元），板上能精确看出卡在哪个角色/哪个片段。
- **精简档（快速试跑）**：每阶段一个 task（**8 个**），失败时只重开该阶段。

### 3.2 完整档任务清单（v2 模板：3 场 / 1 就 1 片段 / 每片段 2–5 镜）

按顺序创建并**记下返回的 task id**（`blocked_by` 要用）。`write_scopes` 是 advisory，但请如实填。

| 序 | subject | owner | blocked_by | write_scopes |
|---|---|---|---|---|
| T1 | `G0 建 run + 任务板` | producer | — | `runs/<runId>/run.json`、`00-brief.json`、`99-summary.json` |
| T2 | `S1 剧本 10-script.json + 10-script.md` | s1-screenwriter | T1 | `10-script.json`、`10-script.md` |
| T3 | `S2 定版总控 bible.json + anchors.md` | art-director | T2 | `15-bible/bible.json`、`15-bible/anchors.md` |
| T3a-c | `S2 角色定版 characters/<charId>.json`（3 条：三视图+表情+锚点） | bible-char-<id> | T3 | `15-bible/characters/<id>.json` |
| T3d-f | `S2 场景板/道具/风格帧`（每场景 1 + 道具 1 + 风格帧 1，可合并为 3 条） | bible-scene-<id> / bible-prop / bible-style | T3 | `15-bible/scenes/<id>.json`、`props/<id>.json`、`style-frames/<n>.json` |
| T4 | `S2 合并 + 锁定 bible（G2）` | art-director | T3a-c + T3d-f | `15-bible/bible.json`（status→locked、version+1） |
| T5a-c | `S3 分镜 + 分片 scene-<S1\|S2\|S3>.json + seg-<S1\|S2\|S3>.json`（每场 1 条） | sb-s1 / sb-s2 / sb-s3 | T4 | `20-shots/scene-<id>.json`、`25-segments/seg-<id>.json` |
| T6 | `S3 合并 20-shots.json + 25-segments.json` | story-sum | T5a-c | `20-shots.json`、`25-segments.json` |
| T7a-c | `S4 片段产出 shot-*.json + segments/seg-*.json`（每片段 1 条，1 片段 2–5 镜） | asset-<segId> | T6 | `30-assets/shot-<shotId>.json`、`30-assets/segments/<segId>.json` |
| T8 | `S4 合并 manifest.json（含 segments[]）+ commands.md` | asset-sum | T7 全部 | `30-assets/manifest.json`、`commands.md` |
| T9 | `S5 组装 edl.json + subtitles.srt + master.json` | editor | T8 | `35-edit/edl.json`、`35-edit/subtitles.srt`、`35-master/master.json` |
| T10a-c | `S6 三维审查 story/visual/platform.md` | qc-story / qc-visual / qc-platform | T9 | `40-review/<dim>.md` |
| T11 | `S6 汇总 review.json` | qc-agg | T10a-c | `40-review/review.json` |
| T12a | `S7 抖音包 douyin.json` | pub-douyin | T11 | `50-publish/douyin.json` |
| T12b | `S7 红果包 hongguo.json`（含剧集信息） | pub-hongguo | T11 | `50-publish/hongguo.json` |
| T13 | `S7 合并 publish.md + 收尾 validate-run + 99-summary` | producer | T12a + T12b | `50-publish/publish.md`、`99-summary.json`、`run.json` |

调用模板（把 `<>` 全替换掉）：

```
team_task_create({
  subject: "S2 角色定版 characters/azhe.json",
  description: "runId=<runId>。按 docs/05-v2-pipeline-spec.md §3.1 与 roles/art-director.md 执行。输入 runs/<runId>/10-script.json 的 characters[] 与 references/contract.md 的 bible 字段。输出 runs/<runId>/15-bible/characters/azhe.json：age/wardrobe/hair/features + refs{front,side,three_quarter,expression} + prompt_zh + negative（换脸/年龄不符/服装变化/五官变形/文字水印）+ status。dry_run=true 时 refs 只写将生成的位置，禁止声称图已生成。禁止写 bible.json（art-director 单写）。完成后 handoff 给 lead。",
  blocked_by: ["<T3 的 id>"],
  write_scopes: ["runs/<runId>/15-bible/characters/azhe.json"]
})
```

**精简档**：只建 T1/T2/T4/T6/T8/T9/T11/T13 八条（对应 8 个阶段），`blocked_by` 串成链；S3/S4 的扇出写进 T6/T8 的 description 做批量派单（并发仍按 §0 上限控制）。

### 3.3 任务板纪律

- **agent 自己 claim，Lead 判门禁后 complete**：`team_task_get` → `team_task_update(action="claim", expected_revision=<当前>)`；完成后**不要自己 complete**，由 Lead 复核工件后 complete（防自证）。
- 每次状态变更前必须重新 `get` 拿最新 `revision`，`expected_revision` 过旧会失败——失败就重读重试，不要猜。

---

## 4. Step 3 · 按序 spawn

### 4.1 spawn 顺序（严格串行，等门禁再 spawn 下一批）

| 序 | 何时 spawn | name（lower-kebab） | 角色文件 | 并发 |
|---|---|---|---|---|
| 1 | 骨架建好 | `producer` | `roles/producer.md` | 1 |
| 2 | T2 建好 | `s1-screenwriter` | `roles/screenwriter.md` | 1 |
| 3 | G1 + **CS1** 通过 | `art-director` | `roles/art-director.md` | 1 |
| 3a | T3 建好 | `bible-char-azhe` …（每角色 1，最多 3） | `roles/art-director.md`（角色分头） | ≤6 |
| 3b | T3 建好 | `bible-scene-s1` … + `bible-prop` + `bible-style` | `roles/art-director.md`（场景/道具/风格分头） | ≤6 |
| 3c | 分头全完 | `art-director` 回收合并、锁 bible | `roles/art-director.md` | 1 |
| 4 | G2 + **CS2** 通过 | `sb-s1` `sb-s2` `sb-s3` + `story-sum` | `roles/storyboard.md` | ≤6 |
| 5 | G3 通过 | `asset-seg-s1` …（片段数；复用档按 `min(6, ceil(N_seg/2))`） | `roles/asset-director.md` | **≤6** |
| 5b | T7 全完 | `asset-sum` | `roles/asset-director.md`（汇总职责） | 1 |
| 6 | G4 通过 | `editor` | `roles/editor.md` | 1 |
| 7 | G5 通过 | `qc-story` `qc-visual` `qc-platform` | `roles/qc-reviewer.md` | 3 |
| 7b | 三份 md 齐 | `qc-agg` | `roles/qc-reviewer.md` | 1 |
| 8 | G6 + **CS3** 通过 | `pub-douyin` + `pub-hongguo` | `roles/publisher.md` | 2 |
| 9 | 两包齐 + **CS4** | `producer` 收尾 | `roles/producer.md` | 1 |

**worker 复用**：片段数一般 3–6，直接 1 片段 1 worker；片段多时 spawn `min(6, ceil(N_seg/2))`，每 worker 串行 2 片。真实 API 场景保持 **6 并发 × 1 片段**（引擎 `active child limit=8`，实测 8 路会报 `subagent limit reached`）。

### 4.2 spawn 调用模板

```
spawn_teammate({
  name: "art-director",
  description: "S2 建模定型：10-script → 15-bible（三视图/场景板/道具/风格帧/锚点串/锁版）",
  context: "fresh",
  prompt: `
<把 roles/art-director.md 全文粘在这里（必须完整）>

---
## 本次派单
工作目录：<项目根绝对路径>
runId：<runId>
共享任务：<T3 的 id>（开工前先 team_task_get 拿 revision，再 claim；完成时不要自己 complete）
输入（只读）：<项目根>/runs/<runId>/10-script.json、roles/art-director.md、config/skills-registry.json
输出（只写）：<项目根>/runs/<runId>/15-bible/bible.json、anchors.md、characters/、scenes/、props/、style-frames/
门禁 G2：bible.status="locked"；每角色≥3 视图+锚点串+negative；每场景≥1 布板+道具清单；风格帧≥2；anchors.md 存在；bible.version 非空
禁止：写 15-bible/ 以外任何文件；改 10-script；dry_run 下声称已生成图片；跳过 anchors.md
完成：按角色文件模板 send_message 给 lead（做了什么+路径+怎么验证+已知问题+下一步）
`
})
```

**为什么粘全文**：teammate 是 fresh context，不共享你的历史；路径式「你去读角色文件」在被中断/超时后容易丢约束，全文粘最稳。

---

## 5. Step 4 · 门禁与 handoff 流转

每个阶段只有 4 个动作：**派单 → 收 handoff → 判门禁 → 记 run.json**。判门禁时不要读聊天记录，只读工件。

| 门禁 | 判据（逐条打勾，任一条不过即 `fail`） | 判定人 | 通过后 |
|---|---|---|---|
| G1_script | `scenes.length≥3`；`abs(Σ est_sec − duration_sec)/duration_sec ≤ 0.15`；每场 `goal/conflict/value_shift/beats` 非空；台词口语；人物有年龄/服装/发型/携带物（定版要用） | producer + Lead 复核 | 进 **CS1** |
| G2_bible | `bible.status="locked"`；每角色 `refs.front/side/three_quarter` 齐 + `anchors` 串 + `negative`；每场景 `plate` + `props[]`；`style_frames.length ≥ 2`；`anchors.md` 存在；`bible.version` 非空 | producer（脚本可用 node 读 JSON 判） | 进 **CS2** |
| G3_storyboard | 每镜 `refs` 的 character/scene/prop/style_frame id 都能在 bible 找到；每场恰 1 片段；片段 `shots` 2–5 个、`duration` 8–25s；单镜 ≤8s；`chain.links` 连续（第 N 镜尾帧 = 第 N+1 镜首帧） | producer | spawn S4 批 |
| G4_assets | 每镜 `status∈{ok,mock}`；每片段 `chain_ok=true`；`total_cost=Σ cost`；`spent≤0.8×cap`（demo：≤¥48）；`dry_run` ⟹ 全 `mock` 且 `cost=0`；熔断跳过的片段/镜头必须 `failed`+`budget_guard_stop`（见 §8） | producer | spawn editor |
| G5_assembly | `edl.json` 的 `timeline[].segment_id` 覆盖全部片段；总时长与 brief 偏差 ≤5%；`subtitles.srt` 非空；`master.json.platforms` 同时含 `douyin` + `hongguo` | producer | spawn S6 |
| G6_review | `verdict="pass"`；无 `high`；`scores.{story,visual,compliance,publish_ready}≥6`；`status=ok` 的文件存在；**visual 的锚点一致性结论必须引用 bible 版本** | qc-agg 出结论，producer 复核 | 进 **CS3** |
| G7_publish | `douyin.status="ready"` 且 `hongguo.status="ready"`；两包 `checklist` 全 `true`；红果含剧集信息（剧名/集数/单集时长/简介/封面） | producer | 进 **CS4** |

**机器复核**（每道门禁都可跑，最省事的判法）：
```powershell
$r = "runs/<runId>"
node "<assetRoot>\scripts\validate-run.mjs" $r       # 按 pipeline_version 分流；中途跑会因缺件 FAIL，属正常
# 单点自查（用 node 读 JSON，避免 PowerShell 编码问题）
node -e "const b=require('./$r/15-bible/bible.json');console.log('bible',b.version,b.status,b.style_frames.length,(b.characters||[]).length)"
node -e "const s=require('./$r/25-segments.json');console.log('segments',s.segments.length,'dur',s.segments.reduce((a,x)=>a+x.duration,0))"
node -e "const m=require('./$r/30-assets/manifest.json');const c={};m.shots.forEach(x=>c[x.status]=(c[x.status]||0)+1);console.log(c,'chain_ok',m.shots.filter(x=>x.chain_ok===false).length,'total',m.total_cost_cny)"
node -e "const e=require('./$r/35-edit/edl.json');const ms=require('./$r/35-master/master.json');console.log('timeline',e.timeline.length,'master',Object.keys(ms.platforms||{}))"
# 防造假：ok 条目的文件是否存在
node -e "const m=require('./$r/30-assets/manifest.json');m.shots.filter(x=>x.status==='ok').forEach(x=>console.log(x.shot_id, require('fs').existsSync(x.output_path)))"
```

**handoff 消息**（teammate → lead）必须 5 要素齐：做了什么 / 工件绝对路径 / 怎么验证 / 已知问题 / 下一步派给谁。缺任一要素 → 打回重发，不要自己脑补。

---

## 6. Step 5 · 四个 checkstop（人机确认点）

| | 时机 | 谁确认 | 通过动作 | 不通过动作 |
|---|---|---|---|---|
| **CS1 剧本** | G1 后 | Lead / 甲方 | 派 S2 定版 | 打回 screenwriter（≤2 轮） |
| **CS2 定版** | G2 后（**花钱前最后一道**） | Lead / 甲方（导演/美术最好在场） | 派 S3 分镜分片 | 补三视图/锚点，重锁 bible → 重跑 G2 |
| **CS3 成片** | G6 后 | Lead / 甲方 | 派 S7 出成片集 | 指定 `regen_shots`/`regen_segments` 回灌 S4 |
| **CS4 发布** | G7 后（**唯一对外动作**） | Lead / 运营号主 | 人工上传抖音/红果 | 回 publisher 改标题/封面/剧集信息 |

### CS1 剧本通过（G1 后）

```
【CS1 剧本确认】run=<runId>
请打开：runs/<runId>/10-script.md
关键数据：3 场 ｜ Σ est_sec=54s（目标 54s，偏差 0%）｜ 台词 7 句 ｜ 反转在 S3
我的判断：G1 全项通过，无 blocking
请回：①通过 → 立即派 S2 建模定型（角色/场景/道具/风格帧分头，≤6 并发）
        ②修改 → 直接说改哪里（一句话就够），我打回 screenwriter（≤2 轮）
```

### CS2 定版确认（G2 后，**v2 新增**）

```
【CS2 定版确认】run=<runId>
请打开：runs/<runId>/15-bible/bible.json + anchors.md
关键数据：bible.version=<v> ｜ status=locked ｜ 角色 3 人（各三视图+表情）｜ 场景 3 板 ｜ 道具 4 件 ｜ 风格帧 2 张
锚点串预览：阿哲：25 岁，黑色短发，深蓝长袖工装，袖口挽起，左胸工牌 ｜ 场景 S1：便利店夜班柜台，冷白灯管，雨夜玻璃门
请确认：①人设/场景/道具/色调就这样，锁定 → 我派 S3 分镜分片（此后改人设要整段重出）
          ②要改 → 说改哪个角色/场景/道具（我回 art-director 重做并重锁，version+1）
```

**CS2 未回话 = 不锁版**：`bible.status` 保持 `draft`，G2 记 `fail`，run 停住。定版是后面所有花费的地基，宁可等。

### CS3 成片终审（G6 后，**钱已花但要止损**）

```
【CS3 成片终审】run=<runId>
请打开：runs/<runId>/40-review/review.json（+ 抽看 1–2 个片段 output_path/播放）
verdict=pass ｜ scores：story 8 / visual 8 / compliance 9 / publish_ready 8 ｜ high issue：0
成本：¥0（dry_run）/ ¥25–40（真实：定版 ¥3–6 + 片段草稿 ¥9–15 + 抽检成片 ¥8–16）
请回：①通过 → 出 1080p/2K 成片集 + 派 S7 双平台发布包
        ②还有问题 → 指定要重跑哪些 shot_id / segment_id（只回灌这些）
        ③放弃这批 → 我冻结核销，出复盘
```

### CS4 发布确认（G7 后，**唯一对外动作**）

```
【CS4 发布确认】run=<runId>
请打开：runs/<runId>/50-publish/publish.md
抖音：标题 3 选 1 ｜ 封面 prompt+大字 ｜ 话题 3–5 ｜ checklist 6/6 ✅
红果：剧名/总集数/本集序号/简介 ｜ 单集 54s ✅ ｜ checklist 6/6 ✅
本轮不做自动上传。确认后请手动上传抖音与红果，或回「发布包没问题」结项。
```
**CS4 未回话 = 未结项**：`99-summary.checkstops.CS4` 留 `pending`，不要把 run 标 done。

---

## 7. Step 6 · 失败处理：reopen / 重跑 / 回滚

### 7.1 单镜 / 单场景重跑（最常见，别重跑全链路）

```
# 1) 重开任务（必须带最新 revision）
team_task_get({task_id:"<T7a 的 id>"})               # 拿到 revision
team_task_update({task_id:"<T7a>", expected_revision:3, action:"reopen"})
# 2) 重新派给同一 worker（进程还在就直接发消息，别重复 spawn）
send_message({target:"asset-seg-s1", message:"重跑 seg-S1：上轮 chain_ok=false（S1-02 首帧 ≠ S1-01 尾帧）。只改 runs/<runId>/30-assets/shot-S1-0*.json 与 30-assets/segments/seg-S1.json，其余不动。完后重发 handoff。"})
# 3) 汇总必须跟着重跑（manifest 才会更新）
send_message({target:"asset-sum", message:"seg-S1 已重跑，请重读所有 shot-*.json 与 segments/*.json，覆盖重写 manifest.json（幂等）。"})
```

### 7.2 片段链返工（v2 关键：链断了只补链，不重拍整段）

**触发**：G4 `chain_ok=false`；S6 visual 报「首尾帧不连续 / 镜头间跳变」；EDL 组装后发现接缝。

**流程**：
1. 定位断点在哪个 `links[]`（`{from,to,mode}`），重出的是 **`to` 那一镜**（或整段重出，看断几处）。
2. 若断因是「首镜没拿到定版参考图」→ 检查 `chain.first_frame.mode` 是否 `ref2v` 且 `refs` 指向 bible 角色图；不指向就先修 `25-segments/<segId>.json` 的 `refs`（S3 的 owner 改，不是 S4）。
3. 若断因是「人物/服装在两镜间变了」→ **先走定版返工**（§7.3），再重出该段。别只在提示词里加字补。
4. 重出后必须回写 `30-assets/segments/<segId>.json` 的 `chain_ok=true` 与 `30-assets/manifest.json`，再让 `qc-visual` 只复检该段。
5. 段级返工上限 `allow_regenerate` 轮；仍不过 → CS3 人工。

> 片段链返工 vs 整片返工：链返工只重出 1 段（2–5 镜），成本约 ¥2–5（cheap 草稿）；整片返工 = 重跑 S4，贵 3–6 倍。**能段级就别整片。**

### 7.3 定版返工（v2 最贵的返工，动了就重跑下游）

| 场景 | 动作 |
|---|---|
| 角色脸/年龄/服装不对，或两个镜头里像两个人 | `reopen` T3a-c → 改 `characters/<id>.json`（四视图 + prompt + negative）→ 改 `anchors.md` → `bible.version+1`、`locked_at` 刷新 → **重跑 G2 并重新 CS2**（Lead 必须再签一次） |
| 场景陈设/道具/色调跑偏 | 同上报：改 `scenes/`、`props/`、`style-frames/`，重锁 bible |
| 只有个别镜头锚点没写进提示词 | 不走定版返工：`reopen` 该片段 task，让 asset-director 用已锁 bible 的锚点串重出该段 |
| 定版后想加一个新角色/新场景 | `reopen` T4，新增文件 + 重锁 + version+1；受影响片段标待重出（`25-segments` 的 `refs` 加新 id） |

**铁律**：定版版本号一变，**所有引用旧版本的片段都算过期**；只重出过期的，不重跑全片。禁止直接改 `20-shots` 的 `refs` 来「绕过」bible——那会让分镜层与出片层变成两套锚点（v1 demo 的真实翻车点）。

### 7.4 整阶段回滚

| 场景 | 动作 |
|---|---|
| 剧本根子上错了（CS1 打回 2 次仍不对） | `reopen` T2，把 brief 与修改意见一起重发；S2 之后**全部作废**（`15-bible`、`20-shots`、`25-segments`、`30-assets`、`35-*`、`40-review`、`50-publish` 全清/覆盖） |
| 定版锁错了（CS2 后才发现人设方向错） | `reopen` T3/T4，按 §7.3 重锁；S3 之后全作废 |
| 分镜时长对不上 | 只 `reopen` 那一个场景 task（别动其它场景文件） |
| manifest / 25-segments 与分镜不符 | `reopen` 汇总 task（T6/T8），让汇总者重读覆盖；**不许手改汇总文件** |
| review 无限 revise | 停止自动重跑，进 CS3；把两轮 `issues` 摘要一起交人 |
| 预算熔断 | 见 §8；不自动降级、不加钱 |

### 7.5 Agent 静默处置（超时阶梯）

```
t0 派单
t0+软超时（剧本 4min / 定版 6min / 分镜 3min / 片段 2min[dry_run]·8min[真实] / 组装 4min / 审查 3min）
   → send_message 催办一次，要求「回一句当前状态」
t0+硬超时（软超时×2）
   → interrupt_agent({target}) → 检查目录是否已有半成品
   → team_task_update(action="reopen") → 重新 spawn（可换 name 后缀 -r2，避免名字重复）
重派 2 次仍挂 → 该阶段标 failed，写 99-summary.notes，上报 Lead
```

---

## 8. Step 7 · 预算守卫（producer 每批扇出前必做）

```
本次可花额度 = 0.8 × cap − spent        # demo（cap=¥60）：0.8×60 = ¥48（熔断线）
定版预算参考：12–20 张图 × ≈¥0.3 ≈ ¥3–6（dry_run=0）
片段草稿参考：45–60s 全 cheap 720p ≈¥9–15
成片余额   = 熔断线 − 定版实际 − 草稿实际
判断：本批预估成本（Σ est_cost_cny）+ spent > 0.8×cap  →  熔断
```

| 水位 | 动作 | 谁 |
|---|---|---|
| `spent < 60% cap`（<¥36） | 正常生成（定版图与草稿阶段必须 `cheap` 优先） | producer |
| `60%–80%`（¥36–48） | 只允许 `cheap` 档 / 只跑 `regen_shots`/`regen_segments`，生成前报 Lead | producer → Lead |
| `> 80%`（>¥48） | **熔断**：停一切新生成；跳过片段/镜头按 `failed`+`budget_guard_stop` 写进 manifest，该阶段 `stages[].status="skipped"`；`gate.G4_assets="fail"`（note=budget_stop）；`99-summary.shots_skipped_by_budget`；报 Lead 三选一 | producer |
| `dry_run=true` | `spent` 恒为 0，但**仍要**做「若真跑会花多少」的预估（含定版图），写进 `99-summary.cost` | producer |

熔断消息模板：
```
【预算熔断】run=<runId> spent=¥46.0 / cap=¥60.0（80% 熔断线 ¥48）。已停新生成。
进度：定版 ¥4.2（14 张图）+ 草稿 3/4 片段（¥12，cheap）；待出成片 2 片段
请选：①剩余片段改 cheap 1080p（¥2.4/镜，估 +¥9.6）②追加预算（需明确新 cap）③只交付已出的片段 + 全片 720p（改剪/降预期）
```

---

## 9. Step 8 · 收尾与验收

```powershell
$r = "runs/<runId>"
node "<assetRoot>\scripts\validate-run.mjs" $r      # 必须 PASS（v2 run 按 8 阶段 7 门禁校验）
Get-ChildItem $r -Recurse -File | Measure-Object    # 文件数留档
```
收尾清单：
- [ ] `validate-run.mjs` 输出 `PASS`（原文抄进 `99-summary.validate.result`）
- [ ] `run.json` **8 阶段**全为 `done`（或按契约记 `skipped` 并写明原因），`gate` 七条全 `pass`
- [ ] `99-summary.checkstops` 里 CS1/CS2/CS3/CS4 均为 `pass`（CS4 未确认则如实 `pending`）
- [ ] `manifest.shots` 条数 = `20-shots.json` 镜数；`manifest.segments` 条数 = `25-segments.json` 片段数；`total_cost_cny` = Σ
- [ ] `bible.status="locked"` 且 `bible.version` 与所有片段 `refs` 的版本一致（无过期引用）
- [ ] `review.verdict=pass` 且 `scores` 全 ≥6
- [ ] `50-publish/douyin.json` 与 `hongguo.json` 都 `ready`，红果含剧集信息
- [ ] 所有 task 是 `completed`（未完成的必须标原因，不许静默留 `in_progress`）
- [ ] 给 Lead 的收尾消息（≤15 行）
- [ ] **熔断/降级 run 的特殊口径**：`budget_guard_stop` 的跳过片段/镜头是 `status:"failed"`，`validate-run.mjs` 必然报 FAIL —— 这是**预期**，不是 bug。此时不追求 PASS：把 `known_limits`、跳过片段、已花金额写进 `99-summary`，走 CS3 人工决策（降级重跑 / 追加预算 / 接受现有），**绝不允许把 failed 改成 mock/ok 去骗 PASS**。

---

## 10. 常见故障排查

| 现象 | 判据 | 处置 | 预防 |
|---|---|---|---|
| Agent 静默 | 超软超时无消息且目录无新文件 | §7.5 阶梯 | 派单要求「先回一句已开工」 |
| 跳过定版直接分镜 | `20-shots` 的 `refs` 指不到 bible / `bible.status="draft"` | 立即停 S3；判 G2 fail；回 S2 定版 | 派单首行写「bible 未 locked 不许开工」 |
| 定版四视图不是同一个人 | `anchors.md` 与人设卡不一致 / 服装年龄两套 | 判 G2 fail；回 art-director 重做四视图并重锁 | 四视图 prompt 逐字带锚点串；negative 固定写「换脸/年龄不符/服装变化」 |
| 片段链断（首尾帧不接） | `chain_ok=false` / EDL 接缝跳变 | 按 §7.2 只修断点那一镜或整段重出 | 段落镜数 ≤5；`links` 写入后自检一遍 |
| 人物在两镜间变了 | visual 报锚点不一致 | 先查是否绕过 bible；按 §7.3 定版返工 | `20-shots` 每镜必带 `refs`；prompt 抄 bible 锚点 |
| 文件冲突（manifest/bible 被覆盖） | 文件 mtime 异常、片段变少、内容被别的角色覆盖 | 找最后一个合法 owner 重写；全员重申「一文件一主人」 | 派单写死「只写 X 文件，禁止写 manifest/bible.json」 |
| 虚报视频/定版图已生成 | `status:"ok"` 但 `output_path` 不存在 / 无 `command` | 该镜判 `high` 强制重跑；记违规 1 次；2 次下线该角色 | qc-visual 逐条 `Test-Path`；`validate-run.mjs` 硬校验 |
| `dry_run` 下出现 `ok` | manifest 里 `status=ok` 或 `cost≠0` | 直接判 G4 fail，回 S4 重写 | 派单首行写「dry_run=true ⟹ 全 mock、cost=0」 |
| manifest 缺片段/镜头 | `manifest.shots` 条数 < `20-shots.json`；`segments` 条数 < `25-segments.json` | `reopen` T8 重合并；缺的片段重跑 | `asset-sum` 必做对账（镜数/片段数/成本三对） |
| review 卡 revise 循环 | 连续 2 轮同 verdict | 停自动重跑 → CS3；两轮 issues 交人 | 第一轮就把 fix 写成可执行指令 |
| EDL 覆盖不全 / 时长偏 | `timeline[].segment_id` 少于片段数 / 总时长偏差 >5% | `reopen` T9 重做组装 | editor 组装前先读 `25-segments.json` 逐段核 |
| 红果包不 ready | 缺剧集信息 / 单集时长越界 | 回 publisher 补剧集信息 | 派单时把剧集信息字段列给 publisher |
| 预算误触熔断 | `est_cost_cny` 与 registry 单价不一致 | 用 registry 重算 `est_cost` 并重跑汇总 | 派单给 storyboard 附单价表 |
| JSON 损坏（半截文件） | `ConvertFrom-Json` 报错 | 让 owner 重写整个文件；不要手工拼 | 写文件先写 `.tmp` 再改名 |
| agent 报错 `subagent limit reached (active child limit: 8)` | S4 首轮按 8 路扇出 | **立刻把并发降到 ≤6**，按 `ceil(N_seg/6)` 分批重派；已完成片段结果保留 | `defaults.json` 的 `parallel.assets` 固定 6；S2/S3/S4 都用 6、S6 用 3+1 |
| spawn 失败 | 名字重复 / 上限 | 换 name 加 `-r2`；串行复用已有 teammate | 名字规范 + 复用 worker |
| 门禁过了但 validate FAIL | 字段缺失/枚举越界/版本不符 | 以 validate 为准，回滚该阶段 | 每阶段交付前 owner 自跑一次 schema 自查 |
| checkstop 被跳过 | `99-summary.checkstops.CS*` 为空却已进下一阶段 | 立刻停下，补确认；已生成的按 CS3 成本止损 | 派单硬约束「等 Lead 回话再开工」 |

---

## 11. 两种模式互切

| 从 | 到 | 做法 |
|---|---|---|
| Workflow 跑出草稿 | Team 接管改稿 | 直接在同一 `runs/<runId>/` 上 spawn 需要的角色；**先确认 workflow 已结束**（否则双写冲突） |
| Team 跑到一半 | Workflow 续跑 | 把当前 `run.json` 的阶段状态作为跳过依据；`pipeline.workflow.js` 只跑 `pending` 之后的部分 |
| 任一模式 | 机器验收 | 一律 `node "<assetRoot>\scripts\validate-run.mjs" runs/<runId>`，两种模式同一把尺子 |

**禁止**：同一 run 同时跑两种模式；同一 run 目录被两个 Lead 同时派单。

---

## 12. 附录 · 消息模板速查（Lead 侧）

**A 派单**（已给全文模板见 §4.2）**B 催办**：
```
[催办] <name>：已过软超时（<n> min）。请回一句当前状态（在做哪一步/卡在哪/需不需要我提供什么）。
工件目录我这边看是空的/有 X 文件。若 2 分钟内无回复我会中断重派。
```
**C 打回（定版）**：
```
[打回 G2] run=<runId> 定版不过
不过项：①角色 azhe 只有正面视图，缺 side/three_quarter ②anchors.md 写 25 岁，人设卡写 38 岁 ③风格帧只 1 张
只改这三处，别动已通过的角色；改完重锁 bible（version+1）并发 handoff。
```
**D 打回（分片）**：
```
[打回 G3] run=<runId> 场景 S2
不过项：①片段 seg-S2 有 6 镜（上限 5）②S2-03 的 refs.style_frame 指不到 bible ③chain.links 缺 S2-02→S2-03
只改这三处，别动其它片段。
```
**E 收尾问询**：
```
[收尾] 8 阶段已全 done（或按契约记 skipped 并注明原因），validate=PASS。请确认 CS4（双平台发布包）是否放行；放行后我把 task 全部 complete 并出 99-summary。
```

## 13. 术语与冲突记录

- `CS1/CS2/CS3/CS4`：四个 checkstop（剧本/定版/成片/发布）。
- `pipeline_version`：`"2.0"` 为 v2 八阶段；缺省按 v1 六阶段校验（`examples/demo-run` 是 v1 样例）。
- `bible`：`15-bible/bible.json`，全片唯一视觉事实源；`status:"locked"` 才算定版完成；`version` 递增表示「锚点变了，下游片段需重出」。
- `segment`：`25-segments/<segId>.json`，一个场景一个片段（2–5 镜、8–25s），带 `chain.first_frame` / `chain.links[]`；`chain_ok` 表示段内首尾帧串联是否闭合。
- `chain_links`：第 N 镜尾帧 = 第 N+1 镜首帧；断链只补断点那一镜或整段重出（§7.2）。
- `shots_skipped_by_budget`：预算熔断时未生成的片段/镜头，记在 `99-summary.json`；**manifest 里仍占一条**，`status:"failed"` + `model:"budget-guard"` + `error:"budget_guard_stop: ..."`。
- `gate.G4_assets="fail"`：熔断时 gate 记 `fail`（不新增枚举），`budget_stop` 写进该 stage 的 note。
- 冲突 `A`（v1 旧 run 是否要补新目录）→ **已裁决**：不补。v1 run 原样保留，`validate-run.mjs` 按 `pipeline_version` 分流；v2 新 run 才要求 8 阶段工件。
- 冲突 `B`（定版图算不算「素材产出」）→ **已裁决**：不算。定版图属 `15-bible/`，由 art-director 在 S2 产出；S4 只管片段视频。两者成本分开记（定版 ¥3–6 / 分片 ¥9–15）。
- 冲突 `C`（红果包是否必须）→ **已裁决**：G7 要求双包都 ready。只做抖音的批次应显式把 `hongguo` 标 `skipped` 并降级 gate，由 CS4 人工确认，不能假装 ready。
- `active child limit = 8`：实测引擎硬约束；S2/S3/S4 并发统一 6，同时活跃 ≤8。
- `stages[].status`：`pending|running|done|failed|skipped`；`skipped` = 该阶段未执行/被跳过（预算熔断、上游门禁失败），**不算失败**，但对应门禁必须降级、run 必须走人工确认。

---

## 14. 制片台 + 二次优化（看板 / 人工建议 / AI 提议复核）

> 契约侧边界见 `references/contract.md` §11；协议正文见 `references/workbench.md`。制片台**不生产内容**：它只把人的建议、AI 的提案写成队列，真正改工件仍由 Agent 走 repair 流程。

### 14.1 起服务（项目根执行）

```powershell
node "<assetRoot>\scripts\workbench.mjs" --root . --port 7777 --open
# DSH → browser 侧栏，WorkBuddy → 内置浏览器，打开 http://127.0.0.1:7777
```

端口 7777 占用会直接报错，换 `--port 7788`；关服务 = 在起服务的终端 `Ctrl+C`。只监听 `127.0.0.1`、无鉴权，**不要做端口转发/绑公网**。

### 14.2 人工建议 → 派单 → 执行

1. 人在定版卡/片段卡/分镜卡点「提建议」，写一句**可执行**的指令（写清 id 与要改成什么）。
2. `runs/<runId>/60-workbench/queue.json` 出现 `kind=human_suggestion`、`status=pending` 的 Action，`target.scope` 可能是 `bible` / `segment` / `shot` / `scene`。
3. Lead 派单给 `repair-runner`（或对应角色 worker），执行序列：

```powershell
# 以下均在项目根执行；<assetRoot> = 本技能目录绝对路径
node "<assetRoot>\scripts\actions.mjs" list     --run <runId>                    # 只看 pending
node "<assetRoot>\scripts\actions.mjs" claim    <actionId> --run <runId> --agent repair-runner
node "<assetRoot>\scripts\actions.mjs" snapshot --run <runId> --tag before-fix   # 执行前快照
# 返工层级：定版 → 按 §7.3 重锁后回灌片段；片段/镜头 → workflows/repair2.workflow.js；剧本 → workflows/repair.workflow.js
node "<assetRoot>\scripts\actions.mjs" done     <actionId> --run <runId> --note "改了什么" --result result.json
```

4. 执行失败：`node "<assetRoot>\scripts\actions.mjs" fail <actionId> --run <runId> --note "原因"` 回写。**不许留 `claimed` 不处理**——制片台会显示卡住，相当于静默失败。
5. 一次建议只改它点名的范围；想改多处就提多条建议，不要顺手优化相邻片段。

### 14.3 AI 提议 → 人工复核 → 执行

1. 人在自检页点「让 AI 检查本轮」→ `kind=ai_review_request` 入队。
2. Agent 读 `40-review/review.json` + `30-assets/manifest.json` + `25-segments.json`（有定版疑点再读 `15-bible/`），产出 **3–8 条** Proposal（每条含 `diagnosis` / `action` / `patch` / `expected_gain` / `cost_cny` / `risk`），先落盘成 `proposals.json` 再提交：

```powershell
node "<assetRoot>\scripts\actions.mjs" propose   --run <runId> --file proposals.json
node "<assetRoot>\scripts\actions.mjs" proposals --run <runId> --status proposed     # 自查已提交
```

3. 人在制片台「优化建议」页逐条**通过/驳回**：`approve` 自动生成 `proposal_decision` Action 入队，`reject` 只归档。**AI 不能自己 approve**。
4. 通过项按 `action` 层级执行：`relock_bible` → §7.3 定版返工并重新 CS2；`regen_segment` / `regen_shot` → §7.2 段级返工；`rewrite_script` → §7.4 回滚剧本。完成后提案置 `applied`。
5. 复核口径：`risk=high` 的提案必须人看过再放行；`cost_cny` 累加超 0.8×cap 先熔断讨论，再决定是否执行。

### 14.4 快照与回滚

- **执行前必 snapshot**（tag 默认 `before-fix`），落到 `runs/<runId>/versions/<versionId>/`；`done` 时把 `version` 写进 `result`，形成「哪条 Action 改了哪一版」的追溯链。
- 回滚：先停 Agent，再按 `versions/` 快照人工覆盖对应工件，并在 `60-workbench/history.jsonl` 记一条说明；**不要删 versions**（它是唯一的回滚证据）。
- 二次优化不新开 checkstop：它属于 **CS3** 窗口内的动作；**但涉及定版（`relock_bible`）必须重新走 CS2**，因为定版一改，全片视觉基准就变了。

### 14.5 禁止事项

- 工作台/人**直接手改** `10-script.*`、`15-bible/*`、`20-shots/*`、`25-segments/*`、`30-assets/*`、`35-*`、`50-publish/*`；
- 同一 run 同时跑 `repair*.workflow.js` 与 `pipeline.workflow.js`（双写冲突）；
- 把 `60-workbench/` 的 Action/Proposal 当作门禁通过证据（`validate-run.mjs` 不校验它们，G1–G7 只认流水线工件）；
- 绕过 bible 改 `20-shots` 的 `refs`（等于制造两套锚点）；
- 用工作台做上传发布（本技能永不自动发布）。
