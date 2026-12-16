> 本文件为 autoflow-ai-deepwrite-video 技能包内版本；文中 `docs/00-contract.md` 对应 `references/contract.md`，`team/roles` 对应 `roles/`，`pipeline/config` 对应 `config/`，`pipeline/scripts` 对应 `scripts/`，`pipeline/*.workflow.js` 对应 `workflows/`。
> 除上表外，正文中的其余开发环境路径均为原项目记录，阅读时按本包目录与你的项目根换算。

# team/RUNBOOK · Agent Team 模式操作手册

> 适用：需要**人工门禁 / 甲方改稿 / 预算敏感 / 需要追责**的正式出片。批量出片走 `pipeline/pipeline.workflow.js`（Workflow 模式）。
> 读者：**Lead**（唯一能 `spawn_teammate`、唯一能代签门禁的人）。
> 契约：`docs/00-contract.md`（冻结）；设计说明：`docs/02-agent-workflow-design.md`。
> 本文所有命令在 `C:\Users\EDY\Desktop\剧本V1` 下执行（pwsh）。

---

## 0. 三分钟总览

```
G0 建 run ─▶ S1 剧本 ─G1/CS1─▶ S2 分镜×N ─G2─▶ S3 素材×M ─G3─▶ S4 自检×3+1 ─G4/CS2─▶ S5 发布 ─G5/CS3─▶ 人工上传
             producer        screenwriter    storyboard       asset-director      qc ×4            publisher
```

| # | 阶段 | 执行者（spawn 名） | 并发 | 谁判门禁 | 人工确认 |
|---|---|---|---|---|---|
| G0 | 建 run | producer | 1 | producer（字段校验） | — |
| S1 | 剧本 | `s1-screenwriter` | 1 | producer 判 + Lead 复核 | **CS1** |
| S2 | 分镜 | `sb-<sceneId>` | ≤6 | producer | — |
| S3 | 素材 | `asset-<shotId>` + `asset-sum` | **≤6**（引擎上限 8） | producer（含预算） | — |
| S4 | 自检 | `qc-story/visual/platform` + `qc-agg` | 3+1 | `qc-agg` 出 verdict | **CS2** |
| S5 | 发布 | `pub-<platform>` | 1 | producer | **CS3** |

**三条铁律**（违反任何一条，本 run 作废重来）：
1. 只有 Lead 派单、只有 Lead 代签 checkstop；
2. 一个文件一个主人，`manifest.json` 只有 `asset-sum` 能写；
3. `dry_run=true` 时任何 `status:"ok"` 都是造假。

---

## 1. 前置检查（30 秒）

```powershell
cd C:\Users\EDY\Desktop\剧本V1
# 1) 契约与角色文件齐
Test-Path docs\00-contract.md, docs\02-agent-workflow-design.md, team\RUNBOOK.md
(Get-ChildItem team\roles\*.md).Name -join ', '   # 期望 6 个
# 2) 工具链在（engineer 落盘后）
Test-Path pipeline\scripts\scaffold-run.mjs, pipeline\scripts\validate-run.mjs
# 3) brief 合法（用 node 读，避免 PowerShell 编码问题）
node -e "const b=require('./briefs/demo-001.brief.json');console.log(b.runId,b.duration_sec,b.budget_cny,b.dry_run,b.platform)"
# 4) registry 在（缺了就回落 defaults.pricing_fallback，并在 99-summary.notes 标 pricing=fallback）
node -e "const r=require('./config/skills-registry.json');console.log(r.primary.pricing, r.cheap.pricing)"
# 5) 运行参数与本文口径一致（并行 6/6/3、预算 60、熔断 0.8、重试 2）
node -e "const d=require('./pipeline/config/defaults.json');console.log(d.parallel, d.budget_cny, d.budget_stop_ratio, d.retries)"
```
不满足：缺工具链 → 等 engineer；缺 registry → 用 `defaults.pricing_fallback`（¥0.8/¥2.0）并在 `99-summary.notes` 记「pricing=fallback」。

---

## 2. Step 1 · 建 run 骨架

```powershell
node pipeline\scripts\scaffold-run.mjs --brief briefs\demo-001.brief.json
Get-ChildItem runs\20261215-1540-night-store -Recurse | Select-Object FullName
```
期望：`00-brief.json`、`run.json`（六阶段全 `pending`）、`20-shots/`、`30-assets/`、`40-review/`、`50-publish/`。
**先记下 runId**，后面所有路径都用它替换 `<runId>`。

---

## 3. Step 2 · 建任务板（`team_task_create`）

### 3.1 两种建法

- **完整档（推荐，并发 ≥4 或需要追责时）**：一个工作单元一个 task（实测 demo 约 25 个），板上能精确看出卡在哪个镜头。
- **精简档（快速试跑）**：每阶段一个 task（6 个），失败时只重开该阶段。

### 3.2 完整档任务清单（实测 demo：3 场 14 镜）

按顺序创建并**记下返回的 task id**（`blocked_by` 要用）。`write_scopes` 是 advisory，但请如实填。

| 序 | subject | owner | blocked_by | write_scopes |
|---|---|---|---|---|
| T1 | `G0 建 run + 任务板` | producer | — | `runs/<runId>/run.json`、`runs/<runId>/00-brief.json`、`runs/<runId>/99-summary.json` |
| T2 | `S1 剧本 10-script.json + 10-script.md` | s1-screenwriter | T1 | `runs/<runId>/10-script.json`、`runs/<runId>/10-script.md` |
| T3a-c | `S2 分镜 scene-<S1\|S2\|S3>.json`（3 条） | sb-s1 / sb-s2 / sb-s3 | T2 | `runs/<runId>/20-shots/scene-<id>.json` |
| T4 | `合并 20-shots.json` | producer | T3a+T3b+T3c | `runs/<runId>/20-shots.json` |
| T5-01…14 | `S3 素材 shot-<shotId>.json`（14 条，按 `ceil(14/6)=3` 批） | asset-<shotId> | T4 | `runs/<runId>/30-assets/shot-<shotId>.json` |
| T6 | `合并 manifest.json + commands.md` | asset-sum | T5 全部 | `runs/<runId>/30-assets/manifest.json`、`commands.md` |
| T7a-c | `S4 三维审查 story/visual/platform.md`（3 条） | qc-story / qc-visual / qc-platform | T6 | `runs/<runId>/40-review/<dim>.md` |
| T8 | `S4 汇总 review.json` | qc-agg | T7a+T7b+T7c | `runs/<runId>/40-review/review.json` |
| T9 | `S5 发布包 publish.json + publish.md` | pub-douyin | T8 | `runs/<runId>/50-publish/publish.json`、`publish.md` |
| T10 | `收尾：validate-run + 99-summary 终态` | producer | T9 | `runs/<runId>/99-summary.json`、`run.json` |

调用模板（把 `<>` 全替换掉）：

```
team_task_create({
  subject: "S1 剧本 10-script.json + 10-script.md",
  description: "runId=20261215-1540-night-store。按 docs/00-contract.md §4.2 与 team/roles/screenwriter.md 执行。输入 runs/<runId>/00-brief.json；输出 runs/<runId>/10-script.json 与 10-script.md。门禁 G1：scenes≥3、Σ est_sec 与 duration_sec 偏差≤15%、每场有 goal/conflict/value_shift、台词口语。禁止写其他目录。完成后按角色文件 §10 发 handoff 给 lead。",
  blocked_by: ["<T1 的 id>"],
  write_scopes: ["runs/20261215-1540-night-store/10-script.json", "runs/20261215-1540-night-store/10-script.md"]
})
```

**精简档**：只建 T1/T2/T4/T6/T8/T9 六条，`blocked_by` 串成链；S2/S3 用「一条 task 多 owner」不合规，改为把它们塞进 T4/T6 的 description 里做批量派单（并发仍按 §5 上限控制）。

### 3.3 任务板纪律

- **agent 自己 claim，Lead 判门禁后 complete**：`team_task_get` → `team_task_update(action="claim", expected_revision=<当前>)`；完成后**不要自己 complete**，由 Lead 复核工件后 complete（防自证）。
- 每次状态变更前必须重新 `get` 拿最新 `revision`，`expected_revision` 过旧会失败——失败就重读重试，不要猜。

---

## 4. Step 3 · 按序 spawn

### 4.1 spawn 顺序（严格串行，等门禁再 spawn 下一批）

| 序 | 何时 spawn | name（lower-kebab） | 角色文件 | 并发 |
|---|---|---|---|---|
| 1 | 骨架建好 | `producer` | `team/roles/producer.md` | 1 |
| 2 | T2 建好 | `s1-screenwriter` | `screenwriter.md` | 1 |
| 3 | G1 + CS1 通过 | `sb-s1` `sb-s2` `sb-s3` | `storyboard.md` | ≤6 |
| 4 | G2 通过 | `asset-s1-01` …（完整档=14 个；复用档=6 个 worker，各领 2–3 镜，见下方说明） | `asset-director.md` | **≤6**（引擎 active child limit=8） |
| 4b | T5 全部完成 | `asset-sum` | `asset-director.md`（§7 职责） | 1 |
| 5 | G3 通过 | `qc-story` `qc-visual` `qc-platform` | `qc-reviewer.md` | 3 |
| 5b | 三份 md 齐 | `qc-agg` | `qc-reviewer.md`（§5/§10） | 1 |
| 6 | G4 + CS2 通过 | `pub-douyin` | `publisher.md` | 1 |

**worker 复用（省钱 + 规避引擎上限）**：14 镜不必 spawn 14 个。spawn `min(6, ceil(N/2))` 个 worker，每个串行处理 2–3 镜；14 镜 → **6 个 worker（2/2/2/2/3/3）**，并发 ≤6。真实 API 场景保持 **6 并发 × 1 镜**（引擎上限 8，留 2 个给 producer/汇总；实测 8 路会报 `subagent limit reached`）。

### 4.2 spawn 调用模板

```
spawn_teammate({
  name: "s1-screenwriter",
  description: "S1 编剧：brief → 10-script.json + 10-script.md",
  context: "fresh",
  prompt: `
<把 team/roles/screenwriter.md 全文粘在这里（约 4–6 KB，必须完整）>

---
## 本次派单
工作目录：C:\\Users\\EDY\\Desktop\\剧本V1
runId：20261215-1540-night-store
共享任务：<T2 的 id>（开工前先 team_task_get 拿 revision，再 claim；完成时不要自己 complete）
输入（只读）：C:\\Users\\EDY\\Desktop\\剧本V1\\runs\\20261215-1540-night-store\\00-brief.json
输出（只写）：C:\\Users\\EDY\\Desktop\\剧本V1\\runs\\20261215-1540-night-store\\10-script.json
              C:\\Users\\EDY\\Desktop\\剧本V1\\runs\\20261215-1540-night-store\\10-script.md
门禁（判门禁的人会用这些逐条查）：scenes≥3；|Σ est_sec − 54|/54 ≤ 0.15；每场 goal/conflict/value_shift/beats；台词口语可拍
禁止：写 runs/<runId>/ 以外的任何文件；改 brief；输出 Hollywood 格式/docx/双语台词；虚构 est_sec
完成：按角色文件 §10 模板，send_message 给 lead（做了什么+路径+怎么验证+已知问题+下一步）
`
})
```

**为什么粘全文**：teammate 是 fresh context，不共享你的历史；路径式「你去读角色文件」在被中断/超时后容易丢约束，全文粘最稳。

---

## 5. Step 4 · 门禁与 handoff 流转

每个阶段只有 4 个动作：**派单 → 收 handoff → 判门禁 → 记 run.json**。判门禁时不要读聊天记录，只读工件。

| 门禁 | 判据（逐条打勾，任一条不过即 `fail`） | 判定人 | 通过后 |
|---|---|---|---|
| G1_script | `scenes.length≥3`；`abs(Σ est_sec − duration_sec)/duration_sec ≤ 0.15`；每场 `goal/conflict/value_shift/beats` 非空；`dialogue` 口语 | producer + Lead 复核 | 进 **CS1** |
| G2_storyboard | 每场 `shots≥2`；每镜 `duration_sec≤8` 整数；每场 `Σ duration_sec` 与 `est_sec` 偏差 ≤20%；`prompt_en` 含 `9:16`+`cinematic` | producer | spawn S3 批 |
| G3_assets | 每镜 `status∈{ok,mock}`；`dry_run` ⟹ 全 `mock` 且 `cost=0`；`total_cost=Σ cost`；`spent≤0.8×cap`（demo：≤¥48）；熔断跳过的镜头必须是 `failed`+`budget_guard_stop`，该阶段 `stages[].status="skipped"`（见 §8） | producer | spawn S4 批 |
| G4_review | `verdict="pass"`；无 `high`；`scores.{story,visual,compliance}≥6`；`status=ok` 的文件存在 | qc-agg 出结论，producer 复核 | 进 **CS2** |
| G5_publish | `checklist` 全 `true`；`platform` 与 brief 一致；`duration_sec` 与成片差 ≤2s | producer | 进 **CS3** |

**机器复核**（每道门禁都可跑，最省事的判法）：
```powershell
$r = "runs/20261215-1540-night-store"
node pipeline\scripts\validate-run.mjs $r          # 收尾必跑；中途跑会因缺件 FAIL，属正常
# 单点自查（用 node 读 JSON，避免编码问题）
node -e "const s=require('./$r/20-shots.json');console.log('shots',s.shots.length,'duration',s.shots.reduce((a,x)=>a+x.duration_sec,0))"
node -e "const m=require('./$r/30-assets/manifest.json');const c={};m.shots.forEach(x=>c[x.status]=(c[x.status]||0)+1);console.log(c,'total',m.total_cost_cny)"
# 防造假：ok 条目的文件是否存在
node -e "const m=require('./$r/30-assets/manifest.json');m.shots.filter(x=>x.status==='ok').forEach(x=>console.log(x.shot_id, require('fs').existsSync(x.output_path)))"
```

**handoff 消息**（teammate → lead）必须 5 要素齐：做了什么 / 工件绝对路径 / 怎么验证 / 已知问题 / 下一步派给谁。缺任一要素 → 打回重发，不要自己脑补。

---

## 6. Step 5 · 三个 checkstop（人机确认点）

### CS1 剧本通过（G1 后，**花钱前最后一次机会**）

```
【CS1 剧本确认】run=20261215-1540-night-store
请打开：runs/20261215-1540-night-store/10-script.md
关键数据：3 场 ｜ Σ est_sec=54s（目标 54s，偏差 0%）｜ 台词 7 句 ｜ 反转在 S3
我的判断：G1 全项通过，无 blocking
请回：①通过 → 立即派 S2 分镜（3 场并行）
        ②修改 → 直接说改哪里（一句话就够），我打回 screenwriter（≤2 轮）
```

### CS2 成片终审（G4 后，**钱已花但要止损**）

```
【CS2 成片终审】run=20261215-1540-night-store
请打开：runs/<runId>/40-review/review.json（+ 抽看 1–2 个 output_path）
verdict=pass ｜ scores：story 8 / visual 8 / compliance 9 / publish_ready 8 ｜ high issue：0
成本：¥0（dry_run）/ ¥32–48（真实，registry 实价：cheap 草稿 ¥12 + 5–9 镜 primary 2K）
请回：①通过 → 出 1080p 成片集 + 派 S5 发布包
        ②还有问题 → 指定要重跑哪些 shot_id（只回灌这些镜头）
        ③放弃这批 → 我冻结核销，出复盘
```

### CS3 发布确认（G5 后，**唯一对外动作**）

```
【CS3 发布确认】run=20261215-1540-night-store
请打开：runs/<runId>/50-publish/publish.md
标题 3 选 1 ｜ 封面已给 prompt+大字 ｜ 话题 3 个 ｜ 建议发布 20:00-22:00 ｜ checklist 4/4 ✅
本轮不做自动上传。确认后请手动上传，或回「发布包没问题」结项。
```
**CS3 未回话 = 未结项**：`99-summary.checkstops.CS3` 留 `pending`，不要把 run 标 done。

---

## 7. Step 6 · 失败处理：reopen / 重跑 / 回滚

### 7.1 单镜 / 单场景重跑（最常见，别重跑全链路）

```
# 1) 重开任务（必须带最新 revision）
team_task_get({task_id:"<T5-03 的 id>"})            # 拿到 revision
team_task_update({task_id:"<T5-03>", expected_revision:3, action:"reopen"})
# 2) 重新派给同一 worker（进程还在就直接发消息，别重复 spawn）
send_message({target:"asset-s1-03", message:"重跑 S1-03：上轮 status=failed（error=模型超时）。只改 runs/<runId>/30-assets/shot-S1-03.json，其余不动。完成后重发 handoff。"})
# 3) 汇总必须跟着重跑（manifest 才会更新）
send_message({target:"asset-sum", message:"S1-03 已重跑，请重读所有 shot-*.json 覆盖重写 manifest.json（幂等）。"})
```

### 7.2 S4 `revise` 回灌（只回灌 `regen_shots`）

```
team_task_get({task_id:"<T8>"}) → reopen → 派 qc-agg 复核
send_message({target:"asset-<shotId>", message:"S4 判 revise，你在 regen_shots 里。按 review.json 的 issues[].fix 改，只重写你的 shot-<id>.json。其余镜头不动。"})
# 重跑范围：只有 regen_shots（≤6 并发）+ asset-sum 重合并 + 3 个 qc 复审 + qc-agg
# 上限：≤ allow_regenerate 轮（demo=1；defaults.max_review_rounds=2 为上限）；仍 revise → 直接 CS2 人工
```

### 7.3 整阶段回滚

| 场景 | 动作 |
|---|---|
| 剧本根子上错了（CS1 打回 2 次仍不对） | `reopen` T2，把 brief 与修改意见一起重发；S2 之后**全部作废**（删/覆盖 `20-shots/`、`30-assets/`、`40-review/`、`50-publish/`） |
| 分镜时长对不上 | 只 `reopen` 那一个场景 task（别动其它场景文件） |
| manifest 与 20-shots 镜数不符 | `reopen` T6，让 `asset-sum` 重读 `shot-*.json` 覆盖重写；**不许手改 manifest** |
| review 无限 revise | 停止自动重跑，进 CS2；把两轮 `issues` 摘要一起交人 |
| 预算熔断 | 见 §8；不自动降级、不加钱 |

### 7.4 Agent 静默处置（超时阶梯）

```
t0 派单
t0+软超时（剧本 4min / 分镜 3min / 单镜 2min[dry_run]·8min[真实] / 审查 3min）
   → send_message 催办一次，要求「回一句当前状态」
t0+硬超时（软超时×2）
   → interrupt_agent({target})  → 检查目录是否已有半成品
   → team_task_update(action="reopen") → 重新 spawn（可换 name 后缀 -r2，避免名字重复）
重派 2 次仍挂 → 该阶段标 failed，写 99-summary.notes，上报 Lead
```

---

## 8. Step 7 · 预算守卫（producer 每批扇出前必做）

```
本次可花额度 = 0.8 × cap − spent        # demo（cap=¥60，Lead §9 决策）：0.8×60 = ¥48（熔断线）
草稿预算参考（实测 14 镜 ×~4s，registry 实价）：全 cheap 720p ≈¥14 ｜ 全 primary 720p ≈¥27–35
成片余额   = 熔断线 − 草稿实际花费      # demo: 48 − 14 = ¥34 → primary 2K 8 镜 ／ cheap 1080p 14 镜
判断：本批预估成本（Σ est_cost_cny）+ spent > 0.8×cap  →  熔断
```

| 水位 | 动作 | 谁 |
|---|---|---|
| `spent < 60% cap`（<¥36） | 正常生成（草稿阶段必须 `cheap` 优先） | producer |
| `60%–80%`（¥36–48） | 只允许 `cheap` 档 / 只跑 `regen_shots`，生成前报 Lead | producer → Lead |
| `> 80%`（>¥48） | **熔断**：停一切新生成；跳过镜头按 `failed`+`budget_guard_stop` 写进 manifest，该阶段 `stages[].status="skipped"`；`gate.G3_assets="fail"`（note=budget_stop）；`99-summary.shots_skipped_by_budget`；报 Lead 三选一 | producer |
| `dry_run=true` | `spent` 恒为 0，但**仍要**做「若真跑会花多少」的预估，写进 `99-summary.cost` | producer |

熔断消息模板：
```
【预算熔断】run=<runId> spent=¥46.0 / cap=¥60.0（80% 熔断线 ¥48）。已停新生成。
进度：草稿 14/14 镜（¥14，cheap）+ 成片 8 镜（¥32，primary 2K）；待出成片 6 镜
请选：①剩余成片改 cheap 1080p（¥2.4/镜，估 +¥14.4）②追加预算（需明确新 cap）③只交付已出的 8 镜成片 + 全片 720p（改剪/降预期）
```

---

## 9. Step 8 · 收尾与验收

```powershell
cd C:\Users\EDY\Desktop\剧本V1
$r = "runs/20261215-1540-night-store"
node pipeline\scripts\validate-run.mjs $r          # 必须 PASS
node pipeline\scripts\merge-shots.mjs $r           # 幂等，确保 20-shots.json 最新
Get-ChildItem $r -Recurse -File | Measure-Object   # 文件数留档
```
收尾清单：
- [ ] `validate-run.mjs` 输出 `PASS`（原文抄进 `99-summary.validate.result`）
- [ ] `run.json` 六阶段全为 `done`（或按契约 §4.7 语义记 `skipped` 并写明原因），`gate` 六条全 `pass`（或该阶段 note 写明熔断/失败原因）
- [ ] `99-summary.checkstops` 里 CS1/CS2/CS3 均为 `pass`（CS3 未确认则如实 `pending`）
- [ ] `manifest.shots` 条数 = `20-shots.json` 镜数；`total_cost_cny` = Σ
- [ ] `review.verdict=pass` 且 `scores` 全 ≥6
- [ ] 所有 task 是 `completed`（未完成的必须标原因，不许静默留 `in_progress`）
- [ ] 给 Lead 的收尾消息（≤15 行）
- [ ] **熔断/降级 run 的特殊口径**：`budget_guard_stop` 的跳过镜头是 `status:"failed"`，`validate-run.mjs` 必然报 FAIL —— 这是**预期**，不是 bug。此时不追求 PASS：把 `known_limits`、跳过镜头、已花金额写进 `99-summary`，走 CS2 人工决策（降级重跑 / 追加预算 / 接受现有），**绝不允许把 failed 改成 mock/ok 去骗 PASS**。

---

## 10. 常见故障排查

| 现象 | 判据 | 处置 | 预防 |
|---|---|---|---|
| Agent 静默 | 超软超时无消息且目录无新文件 | §7.4 阶梯 | 派单要求「先回一句已开工」 |
| 文件冲突（manifest/scene 被覆盖） | 文件 mtime 异常、镜数变少、内容被别的场景覆盖 | 找最后一个合法 owner 重写；全员重申「一文件一主人」 | 派单里写死「只写 X 文件，禁止写 manifest」 |
| 虚报视频已生成 | `status:"ok"` 但 `output_path` 不存在 / 无 `command` | 该镜判 `high` 强制重跑；记违规 1 次；2 次下线该角色 | qc-visual 逐条 `Test-Path`；`validate-run.mjs` 硬校验 |
| `dry_run` 下出现 `ok` | manifest 里 `status=ok` 或 `cost≠0` | 直接判 G3 fail，回 S3 重写 | 派单首行写「dry_run=true ⟹ 全 mock、cost=0」 |
| manifest 缺镜头 | `manifest.shots` 条数 < `20-shots.json` 镜数 | `reopen` T6 重合并；缺的镜头重跑 | `asset-sum` 必做对账（镜数/成本双对） |
| review 卡 revise 循环 | 连续 2 轮同 verdict | 停自动重跑 → CS2；两轮 issues 交人 | 第一轮就把 fix 写成可执行指令 |
| 预算误触熔断 | `est_cost_cny` 与 registry 单价不一致 | 用 registry 重算 `est_cost` 并重跑 `asset-sum` | 派单给 storyboard 附单价表 |
| JSON 损坏（半截文件） | `ConvertFrom-Json` 报错 | 让 owner 重写整个文件；不要手工拼 | 写文件先写 `.tmp` 再改名 |
| agent 报错 `subagent limit reached (active child limit: 8)` | S3 首轮按 8 路扇出（`parallel.assets=8` 或一次塞 N 个 thunk）；2026-12-15 实测 run `20261215-1540-night-store` 即此报错 | **立刻把并发降到 ≤6**（`parallel.assets=6`），按 `ceil(N_shot/6)` 分批重派；已完成的镜头结果保留，不重跑全批。可参考实跑用 `assets=3` 也能通，但 6 是效率与余量的平衡点 | `defaults.json` 的 `parallel.assets` 固定 6；派单前先算批次数；S2 用 6、S3 用 6、S4 用 3+1，永远给 producer/汇总留 1–2 个 child |
| spawn 失败 | 名字重复 / 上限 | 换 name 加 `-r2`；串行复用已有 teammate | 名字规范 + 复用 worker |
| 门禁过了但 validate FAIL | 字段缺失/枚举越界 | 以 validate 为准，回滚该阶段 | 每阶段交付前 owner 自跑一次 schema 自查 |
| checkstop 被跳过 | `99-summary.checkstops.CS*` 为空却已进下一阶段 | 立刻停下，补确认；已生成的按 CS2 成本止损 | 派单硬约束「等 Lead 回话再开工」 |

---

## 11. 两种模式互切

| 从 | 到 | 做法 |
|---|---|---|
| Workflow 跑出草稿 | Team 接管改稿 | 直接在同一 `runs/<runId>/` 上 spawn 需要的角色；**先确认 workflow 已结束**（否则双写冲突） |
| Team 跑到一半 | Workflow 续跑 | 把当前 `run.json` 的阶段状态作为跳过依据；`pipeline.workflow.js` 只跑 `pending` 之后的部分 |
| 任一模式 | 机器验收 | 一律 `node pipeline/scripts/validate-run.mjs runs/<runId>`，两种模式同一把尺子 |

**禁止**：同一 run 同时跑两种模式；同一 run 目录被两个 Lead 同时派单。

---

## 12. 附录 · 消息模板速查（Lead 侧）

**A 派单**（已给全文模板见 §4.2）**B 催办**：
```
[催办] <name>：已过软超时（<n> min）。请回一句当前状态（在做哪一步/卡在哪/需不需要我提供什么）。
工件目录我这边看是空的/有 X 文件。若 2 分钟内无回复我会中断重派。
```
**C 打回**：
```
[打回 G2] run=<runId> 场景=S2
不过项：①Σ duration=25s vs est_sec=18s（超 39%，门槛 20%）②S2-02 duration_sec=9（>8）
只改这两处，别动其它镜头；改完重发 handoff。
```
**D 收尾问询**：
```
[收尾] 六阶段已全 done（或按契约记 skipped 并注明原因），validate=PASS。请确认 CS3（发布包）是否放行；放行后我把 task 全部 complete 并出 99-summary。
```

## 13. 术语与冲突记录

- `CS1/CS2/CS3`：人工 checkstop（剧本/成片/发布），见设计文档 §11。
- `shots_skipped_by_budget` / `skipped_shots`：预算熔断时未生成的镜头，记在 `99-summary.json`；**manifest 里它们仍占一条**，`status:"failed"` + `model:"budget-guard"` + `error:"budget_guard_stop: ..."`（三值合法、审计可查）。
- `gate.G3_assets="fail"`：熔断时 gate 记 `fail`（不新增枚举），`budget_stop` 作为原因写进该 stage 的 note。
- 冲突 `B`（task-3 的 `skipped` vs 契约三值状态）→ **已落地**：不新增枚举，跳过镜头用 `failed` + `budget_guard_stop`（engineer 的 `pipeline.workflow.js` 已按此实现）。
- `active child limit = 8`：**实测引擎硬约束**（2026-12-15，run `20261215-1540-night-store`：S3 8 路扇出报 `subagent limit reached (active child limit: 8)`，改 `assets=3` 跑通）。因此 S2/S3 并发上限统一 6（`defaults.json` 的 `parallel.assets=6`），同时活跃 ≤8；本 RUNBOOK 里所有「≤8 素材并发 / ceil(N/8)」的口径已按此修正为「≤6 / ceil(N/6)」。
- `stages[].status`：契约 §4.7 + §9 决策已冻结为 `pending|running|done|failed|skipped`（以 `pipeline/schemas/run.schema.json` 为准）。**`skipped` = 该阶段未执行/被跳过**（预算熔断、上游门禁失败导致下游不启动），**不算失败**，但对应门禁必须降级（`gate` 记 `fail` + note 标 `budget_stop`/`skipped`），run 不算完成、必须走 CS2 人工确认。
- 冲突 `C`（`stages[].status` 枚举）→ **已裁决**：契约补为 `pending|running|done|failed|skipped`，`skipped` 只用于**阶段**；`manifest.shots[].status` 仍是三值 `ok|mock|failed`（见下条），两者不要混用。
- 冲突 `D`（预算口径）→ **已裁决**：默认预算 **¥30 → ¥60**（`pipeline/config/defaults.json` 与 `briefs/demo-001.brief.json` 已同步），熔断线 **¥48**。单价的**唯一事实源是 `config/skills-registry.json`**（primary 草稿 ¥2.5 / 成片 2K ¥4.0；cheap 草稿 ¥1.0 / 1080p ¥2.4，均每 5s）；契约 §6 的金额为占位示意。**硬规则不变**：草稿 cheap-first（H3-Lite / 万相 kf2v），成片只对通过镜头出 2K/1080p；详见设计文档 §8.3 与 §15.3-D。

---

## 14. 工作台 + 二次优化（看板 / 人工建议 / AI 提议复核）

> 契约侧边界见 `references/contract.md` §11；协议正文见 `references/workbench.md`。工作台**不生产内容**：它只把人的建议、AI 的提案写成队列，真正改工件仍由 Agent 走 repair 流程。

### 14.1 起服务（项目根执行）

```powershell
node "<assetRoot>\scripts\workbench.mjs" --root . --port 7777 --open
# DSH → browser 侧栏，WorkBuddy → 内置浏览器，打开 http://127.0.0.1:7777
```

端口 7777 占用会直接报错，换 `--port 7788`；关服务 = 在起服务的终端 `Ctrl+C`。只监听 `127.0.0.1`、无鉴权，**不要做端口转发/绑公网**。

### 14.2 人工建议 → 派单 → 执行

1. 人在分镜卡/概览点「提建议」，写一句**可执行**的指令（写清 shot_id 与要改成什么）。
2. `runs/<runId>/60-workbench/queue.json` 出现 `kind=human_suggestion`、`status=pending` 的 Action。
3. Lead 派单给 `repair-runner`（或当前空闲的 `asset-<shotId>` worker），执行序列：

```powershell
# 以下均在项目根执行；<assetRoot> = 本技能目录绝对路径
node "<assetRoot>\scripts\actions.mjs" list     --run <runId>                    # 只看 pending
node "<assetRoot>\scripts\actions.mjs" claim    <actionId> --run <runId> --agent repair-runner
node "<assetRoot>\scripts\actions.mjs" snapshot --run <runId> --tag before-fix   # 执行前快照
# 镜头级 → workflows/repair2.workflow.js；剧本级 → workflows/repair.workflow.js 定向重出 + 重合并 + 复审
node "<assetRoot>\scripts\actions.mjs" done     <actionId> --run <runId> --note "改了什么" --result result.json
```

4. 执行失败：`node "<assetRoot>\scripts\actions.mjs" fail <actionId> --run <runId> --note "原因"` 回写。**不许留 `claimed` 不处理**——工作台会显示卡住，相当于静默失败。
5. 一次建议只改它点名的范围；想改多处就提多条建议，不要顺手优化相邻镜头。

### 14.3 AI 提议 → 人工复核 → 执行

1. 人在自检页点「让 AI 检查本轮」→ `kind=ai_review_request` 入队。
2. Agent 读 `40-review/review.json` + `30-assets/manifest.json` + `20-shots.json`，产出 **3–8 条** Proposal（每条含 `diagnosis` / `action` / `patch` / `expected_gain` / `cost_cny` / `risk`），先落盘成 `proposals.json` 再提交：

```powershell
node "<assetRoot>\scripts\actions.mjs" propose   --run <runId> --file proposals.json
node "<assetRoot>\scripts\actions.mjs" proposals --run <runId> --status proposed     # 自查已提交
```

3. 人在工作台「优化建议」页逐条**通过/驳回**：`approve` 自动生成 `proposal_decision` Action 入队，`reject` 只归档。**AI 不能自己 approve**。
4. 通过项按 §14.2 的 `claim → snapshot → repair → done` 执行，完成后提案置 `applied`。
5. 复核口径：`risk=high` 的提案必须人看过再放行；`cost_cny` 累加超 0.8×cap 先熔断讨论，再决定是否执行。

### 14.4 快照与回滚

- **执行前必 snapshot**（tag 默认 `before-fix`），落到 `runs/<runId>/versions/<versionId>/`；`done` 时把 `version` 写进 `result`，形成「哪条 Action 改了哪一版」的追溯链。
- 回滚：先停 Agent，再按 `versions/` 快照人工覆盖对应工件，并在 `60-workbench/history.jsonl` 记一条说明；**不要删 versions**（它是唯一的回滚证据）。
- 二次优化不新开 checkstop：它属于 **CS2** 窗口内的动作，轮数受 `allow_regenerate` / `max_review_rounds` 约束；发布仍只走 **CS3**。

### 14.5 禁止事项

- 工作台/人**直接手改** `10-script.*`、`20-shots/*`、`30-assets/*`、`40-review/*`、`50-publish/*`；
- 同一 run 同时跑 `repair*.workflow.js` 与 `pipeline.workflow.js`（双写冲突）；
- 把 `60-workbench/` 的 Action/Proposal 当作门禁通过证据（`validate-run.mjs` 不校验它们，G1–G5 只认 §4 工件）；
- 用工作台做上传发布（本技能永不自动发布）。
