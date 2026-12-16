---
name: autoflow-ai-deepwrite-video
description: 中文优先的端到端短视频生产技能：从一句灵感到一条可发布竖屏短片，含剧本创作、分镜、逐镜生成、三维自检、发布包、本地制片台。触发词：剧本、编剧、分镜、文生视频、图生视频、首尾帧、短剧、口播、AI短视频、内容自检、发布包、抖音竖屏、从灵感到发布、制片台、看进度、预览视频、修改建议、AI检查。英文 keys：screenwriting, storyboard, text-to-video, image-to-video, shot prompts, QC, publish package, workbench.
---

# autoflow-ai-deepwrite-video

一句话定位：**一句灵感进来，一套可发布工件出去**——中文剧本、分镜表、逐镜提示词与生成命令、三维内容自检、发布包，全部落盘到 `runs/<runId>/`，任何一步都能被第三方独立复核。它不是「再写一个编剧 prompt」：剧本层沿用 `references/screenwriting/` 里的两套中文剧作引擎，视频层按 `config/skills-registry.json` 选档，自检层把「能不能发」变成可核对的分数，发布层给出人工点发的清单。**默认 dry_run，一分钱不花。**

## 1. 何时使用（触发词）

- 用户说：**剧本 / 编剧 / 分镜 / 文生视频 / 图生视频 / 首尾帧 / 短剧 / 口播 / AI 短视频 / 抖音竖屏 / 内容自检 / 发布包 / 从灵感到发布 / 制片台 / 看进度 / 预览视频 / 修改建议 / AI 检查**。
- 要做 **15–180 秒**竖屏（9:16）叙事短片，希望一次拿到「剧本 + 分镜 + 提示词 + 自检 + 发布包」；或已有剧本/成片，只想**出片**、只**自检**、只**诊断打分**。
- 不适用：长片/剧集的正式开发（走纯剧本模式即可）、要 Hollywood 格式 / docx / 双语台词、要自动上传平台（本技能只出发布包，发布永远是人工动作）。

## 2. 启动路由（先选路线，再读文件）

| 路线 | 用户现状 | 读哪些文件 | 落哪些工件 | 停在哪 |
|---|---|---|---|---|
| **A 只有灵感** | 一句话、一个梗、一个题材 | `references/screenwriting/shanyin-engine.md` → `scorecards.md` | `10-script.json` + `10-script.md`（可先单独交付，不建 run） | **CS1 剧本确认** |
| **B 已有剧本/梗概** | 手上有稿子或分场 | `references/contract.md` §4.2/4.3、`roles/storyboard.md`、`roles/asset-director.md` | `20-shots/scene-*.json` → `20-shots.json` → `30-assets/*` | **CS2 成片终审** |
| **C 全流程** | 只有一个 brief（选题+时长+平台+预算） | `references/pipeline.md`、`workflows/pipeline.workflow.js`、`briefs/demo-001.brief.json` | 整个 `runs/<runId>/`（00 → 99 全量） | **CS1 / CS2 / CS3 三点** |
| **D 已有成片** | 有 mp4 或素材，要判断能不能发 | `roles/qc-reviewer.md`、`roles/publisher.md`、`references/pipeline.md` | `40-review/{story,visual,platform}.md` + `review.json` + `50-publish/*` | **CS3 发布确认** |
| **E 只做诊断评分** | 要「打分 / 找问题 / 能不能拍」 | `references/screenwriting/scorecards.md` + `screenwriter-engine.md` | 一份诊断报告（不建 run、不落工件） | 等用户回话，不进流水线 |

体量不明先问一句，不要直接开写：

```text
你想做哪种体量：15-60 秒竖屏概念片 / 1-3 分钟短剧 / 5-10 分钟短片？
```

## 3. 融合原则（8 条，任何路线都不许破）

1. **只用中文输出**。剧本、分镜、自检、发布文案全部中文。
2. **只写可拍可听**：不写心理描写、括号暗示、解释性台词、说教独白、书面化 AI 腔。摄影机拍不到、麦克风听不到的内容一律不写。
3. **不用 Hollywood 格式、不生成 docx、不写双语台词**。`prompt_en` 是给视频模型的机器提示词，不是台词，不进剧本。
4. **工件即接口**：Agent 之间不传上下文，只传文件路径。任何交接都能被 `scripts/validate-run.mjs` 独立复核。
5. **一个文件一个主人**：每镜只写自己的 `30-assets/shot-<id>.json`；`20-shots.json` / `manifest.json` / `review.json` 只由汇总者单写。并发冲突用文件名带唯一 ID 在结构上消灭。
6. **门禁可机器判定**：只允许字段存在性、数值区间、枚举值这类布尔判断，禁止写成「看起来不错」。
7. **dry_run 默认、不虚报**：`manifest.status ∈ {ok, mock, failed}`；`dry_run: true` 时全 `mock`、`cost_cny: 0`、禁止创建 mp4。没有密钥、没出片，就说没出片。
8. **不花钱优先、花钱必须用户明确同意**：默认不调用付费 API；只有用户明确出资并显式要求 `dryRun: false` 才接真实模型。永远 **cheap-first**：草稿全片走廉价档，成片只对自检通过的镜头出 2K/1080p。

## 4. 六阶段 · 5 门禁 · 3 checkstop

阶段 id 逐字固定为 `G0_brief / S1_script / S2_storyboard / S3_assets / S4_review / S5_publish`。

| 阶段 | 执行者 | 并行 | 输入 | 输出 | 门禁（可机器判定） | 失败处理 |
|---|---|---|---|---|---|---|
| `G0_brief` | producer | 1 | `briefs/*.brief.json` | `00-brief.json`、`run.json` | 字段齐全；`15 ≤ duration_sec ≤ 180`；`aspect ∈ {9:16,16:9,1:1}`；`budget_cny > 0` | 补 brief，不重跑 |
| `S1_script` | screenwriter | 1 | `00-brief.json` | `10-script.json`、`10-script.md` | `scenes ≥ 3`；`\|Σest_sec − duration_sec\| / duration_sec ≤ 0.15`；每场 `goal/conflict/value_shift` 非空；台词口语可拍 | 重写 ≤2 轮 → **CS1** |
| `S2_storyboard` | storyboard × 场景数 | **≤6** | `10-script.json` | `20-shots/scene-<id>.json` → `20-shots.json` | 每场 `shots ≥ 2`；单镜 `duration_sec ≤ 8`；场时长偏差 ≤20%；`prompt_zh` 无心理描写；`prompt_en` 含 `9:16` + `cinematic` | 只重跑该场景 ≤2 轮 |
| `S3_assets` | asset-director × 镜头数 | **≤6** | `20-shots.json`、`config/skills-registry.json` | `30-assets/shot-*.json` → `manifest.json` + `commands.md` | 每镜 `status ∈ {ok, mock}`；`dry_run ⇒ 全 mock 且 cost=0`；`total_cost = Σ cost`；`spent ≤ 0.8 × cap` | 单镜重试 ≤ `allow_regenerate`；熔断跳过按 `failed` + `budget_guard_stop` 记账 |
| `S4_review` | qc-story / qc-visual / qc-platform | **3 + 1** | `manifest.json`、`10-script.json`、`commands.md` | `40-review/{story,visual,platform}.md` + `review.json` | `verdict: pass`；无 `severity: high`；`scores.* ≥ 6`；`status=ok` 的 `output_path` 文件存在 | `revise` 只回灌 `regen_shots`，≤ `max_review_rounds`(2) → **CS2** |
| `S5_publish` | publisher | 1 | `10-script.json`、`review.json`、`00-brief.json` | `50-publish/publish.json` + `publish.md` | `checklist` 全 `ok: true`；`platform` 与 brief 一致；`duration_sec` 差 ≤2s；`title_options` 任一 ≤20 字 | 重写 ≤2 轮 → **CS3** |

**门禁编号**：`G0_brief` 是入口校验（校验输入 brief，不计入阶段门禁）；**5 道阶段门禁 = `G1_script` / `G2_storyboard` / `G3_assets` / `G4_review` / `G5_publish`**，写进 `run.json.门禁`，值 ∈ `pass | revise | fail | timeout`。

**3 个 checkstop（人机确认点，不经确认不得越过）**：

| | CS1 剧本通过 | CS2 成片终审 | CS3 发布确认 |
|---|---|---|---|
| 时机 | S1 出口（G1 pass 后，**花钱前最后一次机会**） | S4 出口（G4 pass 或 revise 用尽后） | S5 出口（G5 pass 后，**唯一对外动作**） |
| 看什么 | `10-script.md` 前 30 行 + `scenes[].est_sec` 求和 + `synopsis` | `review.json`（verdict / scores / issues）+ 抽看 1–2 个 `output_path` | `publish.md` 全表 + `checklist` 逐项 |
| 通过 | 派 S2 批 | 派 S5 出成片集 | 人工上传（本技能不做自动发布） |
| 不通过 | 回写意见给 screenwriter（≤2 轮） | 指定 `regen_shots` 追加回灌 S3 | 回 publisher 改标题/封面/文案，不动视频 |

## 5. 剧本层（A / C 路线）

**从零创作**走山音八步，一步不跳：破题与核心动作 → 梗概草稿 → 人物 Want/Need/Arc → 前史与世界观 → 结构大纲（含开场钩子）→ 分场大纲（目标/阻碍/结果/价值转变/双轨节奏）→ 场景写作 → 剧本医生。

**已有材料**走 screenwriter 审计引擎，不重建故事：Controlling Idea 一句话说不清就先别写场景；每场必须回答「进入价值 → 退出价值」；逐场问「第 N 场发生，是因为第 N-1 场发生了什么」；用 `[因果] [价值] [人物] [世界观] [节奏]` 打标签。

**量化评分表**用于定位问题、给修改优先级（10 分制，分数必须带一句理由，且必须给优先级，不许只丢分数）：1–3 分钟概念片 7 维、5–10 分钟短片 8 维、长片 10 维、剧集 10 维、单场 8 维，完整维度见 `references/screenwriting/scorecards.md`。

落盘 `10-script.json`（字段冻结，storyboard 直接消费）：

| 字段 | 要求 |
|---|---|
| `logline` / `synopsis` / `genre` / `tone` | 一句高概念 / 200 字内梗概 / 类型 / 基调 |
| `characters[]` | `name / want / need / arc`（长片剧集再补 ghost/lie/flaw） |
| `scenes[]` | `scene_id / location / time / goal / conflict / value_shift / est_sec / beats[] / dialogue[]` |
| `screenwriter_notes` | 自检要点，短 |

**改写规则**：只改用户指定的范围，不顺手优化相邻内容；只给一个版本，用户否定后先问一个窄问题再给新版本；`10-script.md` 必须单独可读（CS1 人看它，不看聊天记录）。

**交互节奏**：单独走 A 路线时，每个正式创作步骤结束都停一次——

```text
请回复"通过"进入下一步，或告诉我修改意见。你也可以要求我做"自检"。
```

只有用户明确要「快速总览」才允许一次性给全流程。进 C 路线（流水线）后，逐步节奏收敛为 **CS1 一次全稿确认**；想保留逐步确认，就先跑 A 再切 B。

## 6. 视频生产层（B / C 路线）

**按 `config/skills-registry.json` 选档，不凭感觉挑模型**：

| 槽位 | skillId | 用途 | 草稿 720p | 成片 2K/1080p |
|---|---|---|---|---|
| `primary` | `@beatra-ai/beatra-ai-video-studio`（MiniMax-H3 底座） | 人物/情绪/反转/关键镜头、首尾帧、需连续性检查 | **¥2.50/5s** | **¥4.00/5s** |
| `fallback` | `@user_87b8e34f/minimax-h3-ai-video` | primary 报错/限流/涨价时无损顶替，或要 2K 有声 | ¥2.50/5s | ¥4.00/5s |
| `cheap` | `@indiv-skill/video-master`（路由万相 `wan2.2-kf2v-flash`） | 空镜/转场/环境建立/全片草稿 | **¥1.00/5s** | **¥2.40/5s** |

底层牌价：MiniMax-H3 **768P ¥0.50/s、2K ¥0.80/s**；H3-Lite **¥1.30/5s**；万相首尾帧 **¥1.00/5s**。H3 没有 1080P 档，成片按 2K 口径计。切换条件写死在 registry 的 `selection.stop_conditions`：单镜连败 3 次 / 成功率 <70% / 积分折算价 > 牌价 ×1.6 → 切 fallback；cheap 10 镜失败 >2 镜或主体抖动 → 整片回退 primary，不重试。

**首尾帧链路（控一致性最有效的一招）**：每个场景只让**第 1 镜走 `t2v`**，其余镜头走 `first_last_frame`——用上一镜最后一帧当下一镜首帧，尾帧用「站位/景别已确定」的重绘帧。交付校验标准：确认视频确实从首帧开始、在尾帧结束。

**人物一致性三招**：① 先出一张定妆图（正面/侧面/半身）作为每镜参考图；② 提示词里锁死**服装 / 发型 / 年龄**三个锚点；③ `negative_prompt` 加「换脸、五官变形、服装变化」。同一角色的镜头在同一 run 内跑完，不跨 run 复用。

**分镜硬约束**：单镜 ≤8s；每场 ≥2 镜；`prompt_zh` 只写能拍到的东西；`prompt_en` 含 `9:16` + `cinematic`；`model_hint` 里 `cheap` 必须占多数（空镜/转场），否则草稿就吃光预算。

**dry_run 与真实调用的分界**：`dry_run: true` 时 S3 产出 `manifest.json`（全 `mock`、`cost_cny: 0`）+ `commands.md`（每镜一条真实可执行命令：首帧/尾帧、模型、分辨率、时长、输出路径、预估成本），**不生成任何 mp4**；`dry_run: false` 才真的调模型，密钥只走环境变量，禁止写进代码或工件。

## 7. 自检层（S4）

三个审查员并行 + 一个汇总，**四分数来自三个审查员，汇总者不得自创分数**；汇总者 `qc-aggregator` 只写 `review.json`、机械合并、按规则算 verdict：

| 审查员 | 产出文件 | 给的分 | 关注点 |
|---|---|---|---|
| qc-story | `40-review/story.md` | `story` | 因果链、价值转变、开场钩子、台词可拍性、反转是否成立 |
| qc-visual | `40-review/visual.md` | `visual` | 人物一致性、构图/景别、光线连贯、**文件存在性**、首尾帧可用性 |
| qc-platform | `40-review/platform.md` | `compliance` + `publish_ready` | 违规词、版权音乐、时长/画幅、标题封面合规 |

判定规则（确定性，不是主观）：

```text
blocking = [high issues] ∪ [scores.* < 6 的维度] ∪ [status=ok 但文件缺失]
         ∪ [dry_run 却出现 ok / cost≠0] ∪ [manifest 镜数 ≠ 镜头表镜数] ∪ [同镜 ≥2 条 medium]
verdict  = "revise" if blocking 非空 else "pass"
regen_shots = unique(可由重生成修复的问题所属 shot_id)   # 故事层/全片性问题不进
```

**通过线 = `verdict: pass`，即无 high issue 且 `story/visual/compliance/publish_ready` 全部 ≥6**。`revise` 时只回灌 `regen_shots`（≤6 并发出片 + 重合并 manifest + 复审），**不重跑全链路**；轮数上限 `max_review_rounds`（默认 2），仍不过 → CS2 人工终审。

**防造假四道闸**：① 枚举封死 `status ∈ {ok, mock, failed}`；② `status=ok` 必须有可解析的 `output_path`，qc-visual 逐条核存在性；③ `scripts/validate-run.mjs` 机器裁判，`dry_run` 出现 `ok`、成本对不上、镜数对不上一律 FAIL；④ `99-summary.json` / `manifest.json` / `20-shots.json` 三方交叉对账。虚报一次判该镜 high 强制重跑，同角色两次下线。

## 8. 发布层（S5）

只做发布包，**不做自动上传**。`50-publish/publish.json` 字段：

| 字段 | 规则 |
|---|---|
| `platform` / `duration_sec` | 与 brief 及成片一致（时长差 ≤2s） |
| `title_options` | 3 选 1，每条 ≤20 字，可带钩子但不得标题党违规 |
| `description` | ≤80 字，人话，不堆关键词 |
| `hashtags` | 3 个左右，品类 + 情绪/人群 |
| `cover` | `prompt`（封面提示词）+ `text`（封面大字） |
| `best_time` | 如 `20:00-22:00` |
| `checklist` | 逐项 `ok: true/false`：竖屏 9:16、开头 3 秒有钩子、字幕与配音对齐、无违规词/无版权音乐 |
| `status` | `ready`（仅在 `review.verdict = pass` 时才允许出包） |

平台合规三件套（必须写进 `publish.md`）：**「剧情演绎 · 纯属虚构」**字样位置；**BGM 曲源与授权口径**（商用曲库/已授权，不用来源不明的热门音轨）；**字幕安全区**（字体/字号/底部与右侧 UI 留白/时间码对齐）。

## 9. 执行模式与制片台（Workflow / Agent Team / DeepWrite 制片台）

### 9.1 Workflow 模式（默认，无人值守扇出）

把 `workflows/pipeline.workflow.js` 的**全文**交给 DSH `workflow` 工具（它是 workflow 的 script body，不是 node 脚本，别用 `node` 跑）：

```js
workflow({
  meta: { name: "autoflow-deepwrite-video", phases: [
    { title: "G0_brief" }, { title: "S1_script" }, { title: "S2_storyboard" },
    { title: "S3_assets" }, { title: "S4_review" }, { title: "S5_publish" } ] },
  script: "<workflows/pipeline.workflow.js 全文，作为字符串传入>",
  args: {
    root:      "<项目根，runs/ 与 briefs/ 在这里>",
    assetRoot: "<本技能目录绝对路径>",
    briefPath: "briefs/demo-001.brief.json",
    dryRun:    true,
  },
});
```

工具链（在**项目根**执行，脚本路径指向 assetRoot）：

```powershell
node "<assetRoot>\scripts\scaffold-run.mjs" --brief "briefs\demo-001.brief.json"   # 建 run 骨架
node "<assetRoot>\scripts\merge-shots.mjs"   "runs\<runId>"                        # 合并分镜
node "<assetRoot>\scripts\validate-run.mjs"  "runs\<runId>"                        # PASS / FAIL: N 项
```

返回 `{ run_id, stages[], 门禁{}, artifacts{}, budget{}, counts{}, review{}, summary{}, known_limits[] }`。任一单元失败只返回该单元 `failed`，不拖累其它场景/镜头；失败清单必须进 `99-summary.json`，不许吞。

### 9.2 Agent Team 模式（首片 / 甲方确认 / 预算敏感）

按 `roles/` 的 6 个角色建 durable teammates，流程见 `references/team-runbook.md`：

1. `team_task_create` 建任务板（完整档：3 场 14 镜 → 按阶段建任务）。
2. 按序 spawn：`producer` → `s1-screenwriter` →（G1+CS1）→ `sb-<sceneId>`×N（≤6）→（G2）→ `asset-<shotId>`×≤6 + `asset-sum` →（G3）→ `qc-story/qc-visual/qc-platform` + `qc-agg` →（G4+CS2）→ `pub-<platform>` →（G5+CS3）。
3. **只有 Lead 能 spawn**；teammate 之间只发 `send_message`；角色提示**全文粘贴**（fresh context 不共享历史）。
4. 写作用域按角色表分配（advisory 而已，真正保护是「一个文件一个主人」+ 文件名带 ID + 汇总单写）；**三个 checkstop 由 Lead 代签**，未签不得进入下一阶段；CS3 未回话 = 未结项，`99-summary.checkstops.CS3` 留 `pending`。

Workflow 与 Team 模式**共用同一套 `runs/<runId>/` 工件**，可随时互换；但同一时刻只能有一个模式在写。典型用法：Workflow 出草稿 → CS2 提修改 → Team 模式只重跑 `regen_shots`。制片台（§9.3）不写流水线工件，只提供看板与二次优化队列。

### 9.3 DeepWrite 制片台（看板 + 二次优化）

零依赖本地服务 + 单页 Web 制片台：在 DSH **browser 侧栏**或 **WorkBuddy 内置浏览器**里打开 `http://127.0.0.1:7777`，看 6 阶段进度与 门禁、镜头卡与视频预览、自检四分数、发布包，并在同一页发起二次优化。协议全文见 `references/workbench.md`。

启动：`node "<assetRoot>\scripts\workbench.mjs" --root . --port 7777 --open`（端口占用会直接报错→换 `--port 7788`；关服务 = 终端 `Ctrl+C`）。

**DSH 原生入口（推荐）**：装 [`dsh-plugin/autoflow-workbench`](dsh-plugin/autoflow-workbench) 后，DSH **左侧栏出现「制片台」图标**，点开在主面板直接内嵌制片台（插件自动拉起本地服务；安装 = `dsh plugin --profile web add file:<repo>/dsh-plugin/autoflow-workbench` + 追加 `install/cordis.patch.yml` 的 insert + 重启；配置 `port/root/skillDir` 见插件 README）。WorkBuddy 等其它桌面端用内置浏览器打开 `http://127.0.0.1:7777` 即可。

**二次优化两个入口（AI 不能自己改片，提案必须人工复核）**：

- **人工建议**：分镜卡/概览「提建议」→ `60-workbench/queue.json` 出现 `human_suggestion`（pending）。
- **AI 自主检查**：自检页「让 AI 检查本轮」→ `ai_review_request` → Agent 读 `review.json` + `manifest.json`，写 3–8 条 `proposals.json` → 人在「优化建议」页逐条**通过/驳回**，通过项自动入队。

**Agent 闭环（照抄；制片台 3 秒轮询，`done` 后自动刷新）**：

```powershell
node "<assetRoot>\scripts\actions.mjs" list     --run <runId>                    # 只看 pending
node "<assetRoot>\scripts\actions.mjs" claim    <actionId> --run <runId> --agent repair-runner
node "<assetRoot>\scripts\actions.mjs" snapshot --run <runId> --tag before-fix   # 快照到 versions/
# 镜头级 → workflows/repair2.workflow.js；剧本级 → workflows/repair.workflow.js 定向重出
node "<assetRoot>\scripts\actions.mjs" done     <actionId> --run <runId> --note "..." --result result.json
```

失败用 `actions.mjs fail <actionId> --run <runId> --note "..."` 回写。**安全边界**：制片台只写 `60-workbench/` 与 `versions/`，**不直接改** `10-script` / `20-shots` / `30-assets`——真正的修改仍由 Agent 的 repair 流程执行（可审计），发布仍人工。

**界面与数据口径**：制片台全中文（状态/门禁/维度/字段都用中文显示）；所有进度与数字实时读 `runs/<runId>/` 工件，字段缺失显示「—」，**不缓存成功态、不造样例、不用默认值兜底**；`examples/` 样例批次默认不扫描（`--include-examples` 才可见）且只读。

## 10. 包内目录地图

```text
autoflow-ai-deepwrite-video/
├─ SKILL.md  README.md  LICENSE  .gitignore
├─ references/           contract.md  pipeline.md  video-generation.md  team-runbook.md  workbench.md
│  └─ screenwriting/     shanyin-engine.md  screenwriter-engine.md  scorecards.md  templates/  original-skill.md
├─ roles/                producer  screenwriter  storyboard  asset-director  qc-reviewer  publisher
├─ config/               skills-registry.json  defaults.json
├─ schemas/              7 个工件 JSON Schema（brief/script/shot/manifest/review/publish/run）
├─ scripts/              scaffold-run.mjs  merge-shots.mjs  validate-run.mjs  check-workflow.mjs  workbench.mjs  actions.mjs  lib/schema-lite.mjs
├─ workflows/            pipeline.workflow.js  repair.workflow.js  repair2.workflow.js
├─ workbench/            index.html  app.js  styles.css（单页 UI，零依赖）
├─ dsh-plugin/           autoflow-workbench/  DSH 原生面板插件（左侧栏「制片台」→ 主面板 iframe）
├─ docs/                 workbench*.png（制片台实拍截图，README 引用）
├─ .github/workflows/    ci.yml（语法 / JSON / 门禁 / 制片台冒烟 / 路径门禁）
├─ briefs/               demo-001.brief.json
└─ examples/             demo-run/  一次真实 dry_run 的全量工件（含 60-workbench/）
```

## 11. 快速开始（6 行）

```powershell
# 1) 建骨架（在项目根执行；<assetRoot> = 本技能目录绝对路径，runId 取自 brief）
node "<assetRoot>\scripts\scaffold-run.mjs" --brief "briefs\demo-001.brief.json"
# 2) 把 workflows/pipeline.workflow.js 全文交给 workflow 工具，args 见 §9.1（dryRun: true）
node "<assetRoot>\scripts\merge-shots.mjs"  "runs\<runId>"                          # 合并分镜
node "<assetRoot>\scripts\validate-run.mjs" "runs\<runId>"                          # 3) PASS / FAIL: N 项
# 4) CS1 看 10-script.md → CS2 看 40-review/review.json → CS3 看 50-publish/publish.md
# 5) 真实出片：用户明确同意后 args.dryRun=false + 环境变量密钥，先 720p 草稿再补 2K
# 6) 出片/复审后开制片台看进度与二次优化：node "<assetRoot>\scripts\workbench.mjs" --root . --port 7777 --open
```

安装后在 DSH 会话里一句话触发即可，例如：「**用 autoflow-ai-deepwrite-video 把这个灵感做成 60 秒抖音竖屏，先 dry_run**」或「**只自检这条成片能不能发**」。

## 12. 费用与安全

| 口径 | 数字 | 来源 |
|---|---|---|
| 60s 草稿全片（12 镜 × 5s） | **¥12–30** | `config/skills-registry.json` → `cost_model.draft_60s_cny_range` |
| 60s 成片（只对通过镜头出 2K/1080p） | **¥23–48** | 同上 → `cost_model.final_60s_cny_range`；典型混合（草稿 ¥15.6 + 4 镜 2K ¥16）**≈¥31.6** |
| 默认预算 / 熔断线 | **cap ¥60 / ¥48（0.8×cap）** | `config/defaults.json`、`references/contract.md` §9 决策 |
| dry_run 实际花费 | **¥0**（全 mock、`cost_cny: 0`） | `examples/demo-run/`（真实 dry_run 工件） |

**安全边界**：① 默认 `dry_run: true`，不调用任何付费 API；② 密钥只从环境变量读，禁止写进代码/工件/示例；③ `spent + 本批预估 > 0.8 × cap` 立即熔断，停新生成、跳过镜头记 `failed` + `budget_guard_stop`、阶段记 `skipped` 并转人工；④ 永不「全片跑 2K」——草稿 cheap-first，成片只补通过镜头；⑤ 发布永不自动执行。

## 13. 已知限制（照实说，不粉饰）

- **dry_run 没有真实画面**：S4 的画面结论是「提示词级审查」，不是帧级审查；要帧级结论必须真实出片。制片台的分镜预览同样只有占位与生成命令，不是真实 mp4。
- **制片台是本地服务**：必须在本机起 node 服务（默认 7777 端口，占用会直接报错）；只监听 `127.0.0.1`、**无鉴权**，不要绑到公网或做端口转发；它只写 `60-workbench/` 与 `versions/`，不替代 repair 流程，也不做自动发布。
- **单价与档位都是估算口径**：`primary` / `fallback` 的 ¥2.50 / ¥4.00 是按 MiniMax 官方牌价反推的估算（Beatra 积分兑换率未公开，真实账单可能 +30% 或更高，首次真实调用后须回填 registry）；H3 无 1080P 档（768P / 2K 两档，`final_1080p_per_5s_cny` 用 2K 口径替），要真 1080P 走 `Hailuo-2.3-Fast`（¥1.93/5s）；H3-Lite / H3-Highspeed 能否被显式指定未验证，不能指定时草稿就是 ¥2.50/5s（60s = ¥30，会顶到熔断线）。
- **S4 判 `revise` 时 `validate-run.mjs` 必 FAIL 属设计内**：未过门禁 = 未完成，不要为了 PASS 改状态；熔断 run 同理，收尾口径是「止损归档 + CS2 人工决策」。
- **并发与墙钟**：引擎实测 `active child limit = 8`，S2/S3 并发固定 ≤6（超限直接报 `subagent limit reached`，整批白跑）；真实 API 下墙钟由 S3 决定，`≈ ceil(N_shot/6) × 单个生成时长`，14 镜就是 3 批。

## 14. 署名

本技能由 **DeepWhite** 整合；剧本引擎参考 **@山音**（山音超级编剧大师）与 **screenwriter skill**；视频生产流水线、门禁体系、本地制片台与 demo 实跑数据来自本项目（`autoflow-ai-deepwrite-video`）。

```text
作者：DeepWhite 修改
```

对用户输出创作内容、诊断报告、分场大纲、剧本片段时，不解释来源、不提及参考技能。
