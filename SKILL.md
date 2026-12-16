---
name: autoflow-ai-deepwrite-video
description: 中文优先的端到端短视频制片技能（v2 制片台）：从一句灵感到抖音/红果可发布成品，含剧本、建模定型（定版）、分镜分片、分片产出、组装、三维自检、双平台发布包、本地制片台。触发词：剧本、编剧、分镜、建模定型、定版、三视图、人物设定、分片、首尾帧、组装、剪辑母版、文生视频、图生视频、短剧、红果短剧、火山、口播、AI短视频、内容自检、发布包、抖音竖屏、制片台、看进度、预览视频、修改建议、AI检查、从灵感到发布。英文 keys：screenwriting, storyboard, character bible, text-to-video, image-to-video, shot prompts, assembly, QC, publish package, workbench.
---

# autoflow-ai-deepwrite-video（v2 · 制片台）

一句话定位：**一句灵感进来，一条能在抖音/红果发布的成片出去**——中文剧本 → **建模定型（定版）** → 分镜与分片 → 分片产出 → 组装母版 → 三维自检 → 双平台发布包，全部落盘到 `runs/<runId>/`，任何一步都能被第三方独立复核。

**核心判断（v2 的由来）：剧本不能直接进视频。** 必须先「建模定型」——把人物三视图、场景板、道具、风格帧做出来并锁定成 `bible`，再按场景**分片**、段内**首尾帧串联**产出，最后组装成片。跳过定版直接逐镜生成，人物会一套一个样（v1 demo 的真实翻车点：同一夜两个年龄的阿哲）。

**默认 dry_run，一分钱不花。**

## 1. 何时使用（触发词）

- 用户说：**剧本 / 编剧 / 分镜 / 建模定型 / 定版 / 三视图 / 人物设定 / 分片 / 首尾帧 / 组装 / 剪辑母版 / 文生视频 / 图生视频 / 短剧 / 红果短剧 / 火山 / 口播 / AI 短视频 / 内容自检 / 发布包 / 抖音竖屏 / 制片台 / 看进度 / 预览视频 / 修改建议 / AI 检查 / 从灵感到发布**。
- 要做 **15–180 秒**竖屏（9:16）叙事短片或短剧单集，希望一次拿到「剧本 + 定版资产 + 分镜分片 + 素材命令 + 母版 + 自检 + 双平台发布包」。
- 已有剧本只想**先定版**、已有定版只想**出片段**、已有成片只想**自检/发布**、只想**诊断打分**。
- 不适用：长片/剧集的正式开发（走纯剧本模式）、要 Hollywood 格式 / docx / 双语台词、要自动投稿上传（本技能只出发布包，上传永远人工）。

## 2. 启动路由（先选路线，再读文件）

| 路线 | 用户现状 | 读哪些文件 | 落哪些工件 | 停在哪 |
|---|---|---|---|---|
| **A 只有灵感** | 一句话、一个梗、一个题材 | `references/screenwriting/shanyin-engine.md` → `scorecards.md` | `10-script.json` + `.md`（可先单独交付，不建 run） | **CS1 剧本确认** |
| **B 只有剧本/梗概** | 有稿子，还没定版 | `references/contract.md`（v2 工件）、`roles/art-director.md`、`config/skills-registry.json` | `15-bible/*`（角色三视图/场景板/道具/风格帧/锚点串） | **CS2 定版确认** |
| **C 已有定版** | `bible.status="locked"` | `roles/storyboard.md`、`roles/asset-director.md` | `20-shots/*` → `25-segments/*` → `30-assets/*` → `35-edit`、`35-master` | **CS3 成片终审** |
| **D 全流程** | 只有一个 brief | `references/pipeline.md`、`workflows/pipeline.workflow.js`、`briefs/demo-001.brief.json` | 整个 `runs/<runId>/`（00 → 99 全量，8 阶段） | **CS1 / CS2 / CS3 / CS4 四点** |
| **E 已有成片** | 有 mp4/母版，要判断能不能发 | `roles/qc-reviewer.md`、`roles/publisher.md`、`references/pipeline.md` | `40-review/*` + `50-publish/{douyin,hongguo}.json` + `publish.md` | **CS4 发布确认** |
| **F 只做诊断评分** | 要「打分 / 找问题 / 能不能拍」 | `references/screenwriting/scorecards.md` + `screenwriter-engine.md` | 一份诊断报告（不建 run、不落工件） | 等用户回话，不进流水线 |

体量不明先问一句，不要直接开写：

```text
你想做哪种体量：15-60 秒竖屏概念片 / 1-3 分钟短剧单集 / 5-10 分钟短片？
```

## 3. 融合原则（9 条，任何路线都不许破）

1. **只用中文输出**。剧本、分镜、定版说明、自检、发布文案全部中文。
2. **只写可拍可听**：不写心理描写、括号暗示、解释性台词、说教独白、书面化 AI 腔。摄影机拍不到、麦克风听不到的内容一律不写。
3. **不用 Hollywood 格式、不生成 docx、不写双语台词**。`prompt_en` 是给视频模型的机器提示词，不是台词，不进剧本。
4. **剧本不直接进视频**：先定版（`15-bible`）后分片；`20-shots` 的每一镜必须带 `refs` 指回 bible 的 character/scene/prop/style_frame id，指不回去就是没定版。
5. **工件即接口**：Agent 之间不传上下文，只传文件路径。任何交接都能被 `scripts/validate-run.mjs` 独立复核。
6. **一个文件一个主人**：每镜只写自己的 `30-assets/shot-<id>.json`，每片段只写自己的 `30-assets/segments/<segId>.json`；`20-shots.json` / `25-segments.json` / `manifest.json` / `review.json` 只由汇总者单写。
7. **门禁可机器判定**：只允许字段存在性、数值区间、枚举值这类布尔判断，禁止写成「看起来不错」。
8. **dry_run 默认、不虚报**：`manifest.status ∈ {ok, mock, failed}`；`dry_run: true` 时全 `mock`、`cost_cny: 0`、禁止创建 mp4，**也不许声称定版图已生成**。
9. **不花钱优先、花钱必须用户明确同意**：默认不调用付费 API；只有用户明确出资并显式要求 `dryRun: false` 才接真实模型。永远 **cheap-first**：草稿与片段全片走廉价档，成片只对自检通过的片段出 2K/1080p。

## 4. 八阶段 · 7 门禁 · 4 checkstop

阶段 id 逐字固定为 `G0_brief / S1_script / S2_bible / S3_storyboard / S4_assets / S5_assembly / S6_review / S7_publish`；`run.json` 与 `99-summary.json` 写 `pipeline_version: "2.0"`。

| 阶段 | 中文名 | 执行者 | 并行 | 输入 | 输出 | 门禁（可机器判定） | 失败处理 |
|---|---|---|---|---|---|---|---|
| `G0_brief` | 需求 | producer | 1 | `briefs/*.brief.json` | `00-brief.json`、`run.json` | 字段齐全；`15 ≤ duration_sec ≤ 180`；`aspect ∈ {9:16,16:9,1:1}`；`budget_cny > 0` | 补 brief，不重跑 |
| `S1_script` | 剧本 | screenwriter | 1 | `00-brief.json` | `10-script.json` + `.md` | G1：`scenes ≥ 3`；`\|Σest_sec − duration_sec\| / duration_sec ≤ 0.15`；每场 `goal/conflict/value_shift` 非空 | 重写 ≤2 轮 → **CS1** |
| `S2_bible` | **建模定型** | art-director（+ 角色/场景分头） | **≤6** | `10-script.json` | `15-bible/*`（bible.json / anchors.md / characters / scenes / props / style-frames） | G2：`bible.status="locked"`；每角色 ≥3 视图（front/side/three_quarter）+ 锚点串 + negative；每场景 ≥1 场布板 + 道具清单；风格帧 ≥2；`anchors.md` 存在；`bible.version` 非空 | 回 art-director 重做 → 再不过 **CS2** |
| `S3_storyboard` | 分镜 + 分片计划 | storyboard × 场景数 | **≤6** | `15-bible`、`10-script.json` | `20-shots/scene-<id>.json` → `20-shots.json`；`25-segments/<segId>.json` → `25-segments.json` | G3：每镜 `refs` 的 character/scene/prop/style_frame id 都能在 bible 找到；每场 1 个片段；片段 2–5 镜、8–25s；单镜 ≤8s；`chain.links` 连续（第 N 镜尾帧 = 第 N+1 镜首帧） | 只重跑该场 ≤2 轮 |
| `S4_assets` | **分片产出** | asset-director × 片段数 | **≤6** | `25-segments.json`、`config/skills-registry.json` | `30-assets/shot-*.json`、`30-assets/segments/<segId>.json` → `manifest.json` + `commands.md` | G4：每镜 `status ∈ {ok, mock}`；每片段 `chain_ok=true`；`total_cost ≤ 0.8 × cap`；`dry_run ⇒ 全 mock 且 cost=0` | 单片段重试 ≤ `allow_regenerate`；熔断跳过记 `failed` + `budget_guard_stop` |
| `S5_assembly` | **组装** | editor | 1 | `25-segments.json`、`manifest.json` | `35-edit/edl.json`、`35-edit/subtitles.srt`、`35-master/master.json` | G5：`edl.json` 覆盖全部片段；总时长与 brief 偏差 ≤5%；`subtitles.srt` 非空；`master.json` 含 `douyin` + `hongguo` 两套规格 | 回 editor 重做 ≤2 轮 |
| `S6_review` | 自检 | qc-story / qc-visual / qc-platform + 汇总 | **3 + 1** | `manifest.json`、`25-segments.json`、`15-bible`、`10-script.json` | `40-review/{story,visual,platform}.md` + `review.json` | G6：`verdict=pass`；无 `high`；`story/visual/compliance/publish_ready` 均 ≥6；**visual 必须核对 bible 锚点一致性** | `revise` 只回灌 `regen_shots`/`regen_segments`，≤ `max_review_rounds`(2) → **CS3** |
| `S7_publish` | **双平台发布** | publisher × 2 平台 | 2 | `35-master/master.json`、`review.json`、`00-brief.json` | `50-publish/douyin.json` + `hongguo.json` + `publish.md` | G7：抖音包与红果包都 `status="ready"` 且 `checklist` 全 ok；红果包含剧集信息（剧名/集数/单集时长/简介/封面） | 重写 ≤2 轮 → **CS4** |

**门禁编号**：`G0_brief` 是入口校验（校验输入 brief，不计入阶段门禁）；**7 道阶段门禁 = `G1_script` / `G2_bible` / `G3_storyboard` / `G4_assets` / `G5_assembly` / `G6_review` / `G7_publish`**，写进 `run.json.gate`，值 ∈ `pass | revise | fail | timeout`。

**4 个 checkstop（人机确认点，不经确认不得越过）**：

| | CS1 剧本通过 | CS2 **定版确认** | CS3 成片终审 | CS4 发布确认 |
|---|---|---|---|---|
| 时机 | S1 出口（G1 pass 后） | **S2 出口（G2 pass 后，花钱前锁定人物/场景/风格）** | S6 出口（G6 pass 或 revise 用尽后） | S7 出口（G7 pass 后，**唯一对外动作**） |
| 看什么 | `10-script.md` 前 30 行 + `est_sec` 求和 | `15-bible/bible.json` + `anchors.md` + 角色三视图/场景板/道具/风格帧 | `review.json` + 抽看 1–2 个片段 | 抖音包 + 红果包 + `master.json` + `checklist` |
| 通过 | 派 S2 定版 | 派 S3 分镜分片（定版后不再改人设） | 派 S7 出成片集 | 人工上传（本技能不做自动发布） |
| 不通过 | 回写意见给 screenwriter（≤2 轮） | 补/改三视图与锚点，重锁 bible → 重跑 G2 | 指定 `regen_shots` / `regen_segments` 回灌 S4 | 回 publisher 改标题/封面/剧集信息，不动视频 |

## 5. 剧本层（A / D 路线，S1）

**从零创作**走山音八步，一步不跳：破题与核心动作 → 梗概草稿 → 人物 Want/Need/Arc → 前史与世界观 → 结构大纲（含开场钩子）→ 分场大纲（目标/阻碍/结果/价值转变/双轨节奏）→ 场景写作 → 剧本医生。

**已有材料**走 screenwriter 审计引擎，不重建故事：Controlling Idea 一句话说不清就先别写场景；每场必须回答「进入价值 → 退出价值」；逐场问「第 N 场发生，是因为第 N-1 场发生了什么」；用 `[因果] [价值] [人物] [世界观] [节奏]` 打标签。

**量化评分表**用于定位问题、给修改优先级（10 分制，分数必须带一句理由，且必须给优先级）：1–3 分钟概念片 7 维、5–10 分钟短片 8 维、长片 10 维、剧集 10 维、单场 8 维，完整维度见 `references/screenwriting/scorecards.md`。

落盘 `10-script.json`（字段冻结，art-director 与 storyboard 直接消费）：

| 字段 | 要求 |
|---|---|
| `logline` / `synopsis` / `genre` / `tone` | 一句高概念 / 200 字内梗概 / 类型 / 基调 |
| `characters[]` | `name / want / need / arc` + **年龄、服装、发型、随身物**（定版要照着做三视图，写不清就定不了版） |
| `scenes[]` | `scene_id / location / time / goal / conflict / value_shift / est_sec / beats[] / dialogue[]` + 场景陈设与关键道具 |
| `screenwriter_notes` | 自检要点，短 |

**改写规则**：只改用户指定的范围，不顺手优化相邻内容；只给一个版本，用户否定后先问一个窄问题再给新版本；`10-script.md` 必须单独可读（CS1 人看它，不看聊天记录）。

**交互节奏**：单独走 A 路线时，每个正式创作步骤结束都停一次——

```text
请回复"通过"进入下一步，或告诉我修改意见。你也可以要求我做"自检"。
```

只有用户明确要「快速总览」才允许一次性给全流程。进 D 路线（流水线）后，逐步节奏收敛为 **CS1 一次全稿确认**。

## 6. 建模定型层（B / D 路线，S2_bible）★ v2 核心

定版是**全片唯一事实源**：人设、服装、年龄、场景陈设、道具、色调一旦锁定，后面所有镜头都以它为准。定版不锁，不进 S3。

`15-bible/` 产物：

| 文件 | 内容 |
|---|---|
| `bible.json` | `{version, status:"locked", locked_at, style{tone,palette,lens,light,grain}, anchors{characters,scenes,props,negative}, characters[], scenes[], props[], style_frames[]}` |
| `anchors.md` | 人+机可读的锚点串：每个角色一句「姓名：年龄，发型，服装，标识物」，场景/道具/negative 各一段 |
| `characters/<charId>.json` | `{id,name,age,wardrobe[],hair,features[],refs{front,side,three_quarter,expression},prompt_zh,negative,status}` |
| `scenes/<sceneId>.json` | `{id,location,time,layout[],props[],plate{prompt,refs[]},status}` |
| `props/<propId>.json` | `{id,name,desc,refs[],prompt,negative,status}` |
| `style-frames/<n>.json` | `{id, purpose: tone / lens / light, prompt, refs[]}` |

**定版硬规矩**：

- 每个角色 **≥3 视图**（正面 / 侧面 / 四分之三），再补一张表情图；四张图同一套服装发型年龄，锚点串逐字一致。
- 每个出现场景 **≥1 张场布板**（`plate`）+ 道具清单；关键道具（贯穿全片那一个）单独出图。
- **风格帧 ≥2**：控制色调/镜头/光线，供后续所有片段引用。
- `negative` 必写：换脸、年龄不符、服装变化、五官变形、文字水印。
- 锁定动作 = `bible.status="locked"` + `bible.version` 递增 + `locked_at` 落时间；**CS2 由人确认后才锁**。
- 锁定后要改人设 → 走**定版返工**：改 bible → 重锁（G2）→ 所有引旧的片段标待重出（见 §11 制片台 6.1 口径）。**不许直接改 `20-shots` 的 `refs` 绕过 bible。**

dry_run 下定版只产出**提示词与参考图占位**（`refs` 指向将生成的位置），不生成真实图片；真实出图需要图像模型（见 §15 已知限制）。

## 7. 分镜与分片层（C / D 路线，S3 + S4）

**S3 分镜**在定版之后做：每镜带 `refs{characters[],scene,props[],style_frame}`，全部指向 bible id；同场切 **1 个片段**（`segment`），片段 **2–5 镜、8–25s**，单镜 ≤8s；`prompt_zh` 只写能拍到的，`prompt_en` 含 `9:16` + `cinematic`。

**片段内首尾帧串联（v2 一致性关键）**：

```
seg-S1: S1-01 ──fl2v──▶ S1-02 ──fl2v──▶ S1-03
        首镜 ref2v（拿角色三视图/场景板当参考）
        每一镜的尾帧 = 下一镜的首帧（chain.links 必须连续）
```

- `chain.first_frame` 声明首镜用哪种模式与参考图；`chain.links[]` 逐条写 `{from,to,mode:"fl2v"}`。
- 片段首镜优先 `ref2v`（bible 参考图），后续 `fl2v`；跨场景切换可用 `t2v` 重起一段。
- 片段是**返工的最小单位**：S6 判 revise 时回灌的是 `regen_shots` 或 `regen_segments`，不是全片。

**S4 分片产出**按片段扇出（≤6），每片写 `30-assets/segments/<segId>.json`（含 `chain_ok`、每镜状态、成本），汇总者写 `manifest.json`（含 `segments[]`）+ `commands.md`（每镜一条真实可执行命令）。成本口径见 §14。

## 8. 组装层（C / D 路线，S5）

editor 把通过的片段装成母版，产出三件套：

| 文件 | 内容 | 门禁 |
|---|---|---|
| `35-edit/edl.json` | `{fps,resolution,timeline[{segment_id,shots[],in,out,transition}],total_duration}` | 覆盖全部片段；总时长与 brief 偏差 ≤5% |
| `35-edit/subtitles.srt` | 字幕轨（与配音对齐） | 非空 |
| `35-master/master.json` | `{resolution,aspect,duration,audio{loudness},platforms{douyin,hongguo}}` | 含抖音/红果两套规格 |

组装只做剪辑/字幕/母版规格，**不做平台投稿**；dry_run 下 EDL 与母版是「可执行清单 + 规格声明」，不产出真实 mp4。

## 9. 自检层（S6）

三个审查员并行 + 一个汇总，**四分数来自三个审查员，汇总者不得自创分数**；汇总者只写 `review.json`、机械合并、按规则算 verdict：

| 审查员 | 产出文件 | 给的分 | 关注点 |
|---|---|---|---|
| qc-story | `40-review/story.md` | `story` | 因果链、价值转变、开场钩子、台词可拍性、反转是否成立 |
| qc-visual | `40-review/visual.md` | `visual` | **bible 锚点一致性**（脸/年龄/服装/场景陈设/道具）、片段首尾帧连续、文件存在性 |
| qc-platform | `40-review/platform.md` | `compliance` + `publish_ready` | 违规词、版权音乐、时长/画幅、抖音与红果双平台合规 |
| qc-aggregator | `review.json` | — | 机械合并，按规则算 verdict |

判定规则（确定性，不是主观）：

```text
blocking = [high issues] ∪ [scores.* < 6 的维度] ∪ [status=ok 但文件缺失]
         ∪ [dry_run 却出现 ok / cost≠0] ∪ [manifest 镜数 ≠ 镜头表镜数]
         ∪ [chain_ok=false 的片段] ∪ [同镜 ≥2 条 medium]
verdict  = "revise" if blocking 非空 else "pass"
regen_shots    = unique(可由重生成修复的问题所属 shot_id)
regen_segments = unique(可由重出片段修复的问题所属 segment_id)
```

**通过线 = `verdict: pass`，即无 high issue 且 `story/visual/compliance/publish_ready` 全部 ≥6**。`revise` 时只回灌 `regen_shots` / `regen_segments`（≤6 并发出片 + 重合并 + 复审），**不重跑全链路**；轮数上限 `max_review_rounds`（默认 2），仍不过 → CS3 人工终审。

**防造假四道闸**：① 枚举封死 `status ∈ {ok, mock, failed}`；② `status=ok` 必须有可解析的 `output_path`，qc-visual 逐条核存在性；③ `scripts/validate-run.mjs` 按 `pipeline_version` 分流校验，`dry_run` 出现 `ok`、成本对不上、镜数/片段数对不上、`chain_ok=false` 一律 FAIL；④ `99-summary.json` / `manifest.json` / `20-shots.json` / `25-segments.json` 四方交叉对账。

## 10. 发布层（S7，抖音 + 红果）

只做发布包，**不做自动上传**。平台规格的机读版见 `config/platforms.json`（字段/时长/画幅/checklist 以它为准）；两个平台包分开落盘，别混成一个 `publish.json`：

| | 抖音（`50-publish/douyin.json`） | 红果短剧（`50-publish/hongguo.json`） |
|---|---|---|
| 形态 | 单条 / 合集 | 分集（短剧） |
| 规格 | 竖屏 9:16、1080×1920、15–180s | 竖屏 9:16、单集 60–180s（首集可短） |
| 标题 | ≤20 字，3 选 1 | 剧名 + 本集标题（不剧透） |
| 文案 | ≤80 字 | 本集简介 ≤120 字 |
| 话题/标签 | 话题 3–5 | 题材标签 |
| 封面 | 1080×1440（3:4）或首帧 | 剧集封面 + 本集封面 |
| 额外必填 | 合集名（可选） | **剧集信息**：剧名、总集数、本集序号、演员/角色表 |
| checklist | 竖屏 / 前 3 秒钩子 / 字幕安全区 / 无违规词 / BGM 授权口径 / 封面可读 | 分集信息齐全 / 单集时长达标 / 每集有钩子与下集引导 / 封面不剧透 / 字幕合规 / 无版权风险音乐 |

两包都必须 `status: "ready"` 且 `checklist` 全 `ok: true` 才算 G7 通过；红果包缺剧集信息 = 直接 fail。`50-publish/publish.md` 是人看的操作清单（含「剧情演绎 · 纯属虚构」位置、BGM 曲源与授权口径、字幕安全区），发布动作永远人工。

## 11. 执行模式与制片台（Workflow / Agent Team / DeepWrite 制片台）

### 11.1 Workflow 模式（默认，无人值守扇出）

把 `workflows/pipeline.workflow.js` 的**全文**交给 DSH `workflow` 工具（它是 workflow 的 script body，不是 node 脚本，别用 `node` 跑）：

```js
workflow({
  meta: { name: "autoflow-deepwrite-video", phases: [
    { title: "G0_brief" }, { title: "S1_script" }, { title: "S2_bible" }, { title: "S3_storyboard" },
    { title: "S4_assets" }, { title: "S5_assembly" }, { title: "S6_review" }, { title: "S7_publish" } ] },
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
node "<assetRoot>\scripts\scaffold-run.mjs"  --brief "briefs\demo-001.brief.json"   # 建 v2 骨架（8 阶段目录）
node "<assetRoot>\scripts\merge-shots.mjs"   "runs\<runId>"                         # 分镜合并：20-shots.json
node "<assetRoot>\scripts\validate-run.mjs"  "runs\<runId>"                         # 按 pipeline_version 分流：PASS / FAIL: N 项
```

`25-segments.json`（片段/总时长/总成本汇总）由 S3 汇总者与 S4 汇总者产出（同一套「一个文件一个主人 + 汇总单写」规则），合并实现以 `references/pipeline.md` 与 `scripts/` 实际提供者为准。

返回 `{ run_id, pipeline_version, stages[], gate{}, artifacts{}, budget{}, counts{}, review{}, summary{}, known_limits[] }`。任一单元失败只返回该单元 `failed`，不拖累其它场景/片段/镜头；失败清单必须进 `99-summary.json`，不许吞。

### 11.2 Agent Team 模式（首片 / 甲方确认 / 预算敏感）

按 `roles/` 的 **8 个角色**建 durable teammates，流程见 `references/team-runbook.md`：

1. `team_task_create` 建任务板（8 阶段 + 定版分头任务）。
2. 按序 spawn：`producer` → `s1-screenwriter` →（G1+CS1）→ `art-director` + `bible-char-*` / `bible-scene-*`（≤6）→（G2+**CS2 定版**）→ `sb-<sceneId>`×N（≤6）→（G3）→ `asset-<segId>`×≤6 + `asset-sum` →（G4）→ `editor` →（G5）→ `qc-story/qc-visual/qc-platform` + `qc-agg` →（G6+CS3）→ `pub-douyin` + `pub-hongguo` →（G7+CS4）。
3. **只有 Lead 能 spawn**；teammate 之间只发 `send_message`；角色提示**全文粘贴**（fresh context 不共享历史）。
4. 写作用域按角色表分配（advisory 而已，真正保护是「一个文件一个主人」+ 文件名带 ID + 汇总单写）；**四个 checkstop 由 Lead 代签**，未签不得进入下一阶段；CS4 未回话 = 未结项，`99-summary.checkstops.CS4` 留 `pending`。

Workflow 与 Team 模式**共用同一套 `runs/<runId>/` 工件**，可随时互换；但同一时刻只能有一个模式在写。典型用法：Workflow 出草稿 → CS3 提修改 → Team 模式只重跑 `regen_segments`。制片台（§11.3）不写流水线工件，只提供看板与二次优化队列。

### 11.3 DeepWrite 制片台（看板 + 二次优化）

零依赖本地服务 + 单页 Web 制片台：在 DSH **browser 侧栏**或 **WorkBuddy 内置浏览器**里打开 `http://127.0.0.1:7777`，看 **8 阶段**进度与 7 道门禁、**定版资产**、**分片链**、镜头与视频预览、自检四分数、**抖音/红果双平台发布包**，并在同一页发起二次优化。协议全文见 `references/workbench.md`。

启动：`node "<assetRoot>\scripts\workbench.mjs" --root . --port 7777 --open`（端口占用会直接报错→换 `--port 7788`；关服务 = 终端 `Ctrl+C`）。

**DSH 原生入口（推荐）**：装 `dsh-plugin/autoflow-workbench` 后 DSH **左侧栏出现「制片台」图标**，点开在主面板直接内嵌（插件自动拉起本地服务）；WorkBuddy 等其它桌面端用内置浏览器打开 `http://127.0.0.1:7777` 即可。

v2 新增页签（只读，不提供写按钮）：

- **定版资产**：bible 锁定态（version/locked_at）+ 角色三视图/表情四图 + 场景板 + 道具 + 风格帧 + 锚点串摘要；未锁定时顶部红条「未定版，不可进 S3」。
- **分片**：按片段分组，片段头显示 `segment_id`/时长/成本/`chain_ok`，段内镜头卡用箭头表示首尾帧链。
- **发布**：抖音卡（标题/文案/话题/封面/checklist）+ 红果卡（剧集信息/单集信息/checklist）双列 + 母版规格与 EDL 总时长；缺包显示「S7 未执行」。

**二次优化两个入口（AI 不能自己改片，提案必须人工复核）**：

- **人工建议**：定版卡/片段卡/分镜卡「提建议」→ `60-workbench/queue.json` 出现 `human_suggestion`（pending），`target.scope` 为 `bible` / `segment` / `shot`。
- **AI 自主检查**：自检页「让 AI 检查本轮」→ `ai_review_request` → Agent 读 `review.json` + `manifest.json` + `25-segments.json`，写 3–8 条 `proposals.json`（含 `action` 层级：`relock_bible` / `regen_segment` / `regen_shot` / …）→ 人在「优化建议」页逐条**通过/驳回**，通过项自动入队。

**Agent 闭环（照抄；制片台 3 秒轮询，`done` 后自动刷新）**：

```powershell
node "<assetRoot>\scripts\actions.mjs" list     --run <runId>                    # 只看 pending
node "<assetRoot>\scripts\actions.mjs" claim    <actionId> --run <runId> --agent repair-runner
node "<assetRoot>\scripts\actions.mjs" snapshot --run <runId> --tag before-fix   # 快照到 versions/
# 返工层级：定版 → 重写 15-bible + 重锁 + 回灌片段；片段/镜头 → workflows/repair2.workflow.js；剧本 → workflows/repair.workflow.js
node "<assetRoot>\scripts\actions.mjs" done     <actionId> --run <runId> --note "..." --result result.json
```

失败用 `actions.mjs fail <actionId> --run <runId> --note "..."` 回写。**安全边界**：制片台只写 `60-workbench/` 与 `versions/`，**不直接改** `10-script` / `15-bible` / `20-shots` / `25-segments` / `30-assets` / `35-*` / `50-publish`——真正的修改仍由 Agent 的 repair 流程执行（可审计），发布仍人工。

**界面与数据口径**：制片台全中文；所有进度与数字实时读 `runs/<runId>/` 工件，字段缺失显示「—」，**不缓存成功态、不造样例、不用默认值兜底**；`examples/` 样例批次默认不扫描（`--include-examples` 才可见）且只读。

## 12. 包内目录地图

```text
autoflow-ai-deepwrite-video/
├─ SKILL.md  README.md  LICENSE  .gitignore
├─ references/           contract.md  pipeline.md  video-generation.md  team-runbook.md  workbench.md
│  └─ screenwriting/     shanyin-engine.md  screenwriter-engine.md  scorecards.md  templates/  original-skill.md
├─ roles/                producer  screenwriter  art-director  storyboard  asset-director  editor  qc-reviewer  publisher（8 个）
├─ config/               skills-registry.json  defaults.json  platforms.json（抖音/红果规格与 checklist）
├─ schemas/              v2 工件 JSON Schema（brief/script/bible/segment/shot/manifest/edl/master/review/publish/run 等）
├─ scripts/              scaffold-run  merge-shots  validate-run  check-workflow  workbench  actions  lib/schema-lite
├─ workflows/            pipeline.workflow.js（v2 八阶段）  repair.workflow.js  repair2.workflow.js
├─ workbench/            index.html  app.js  styles.css（单页 UI，零依赖）
├─ dsh-plugin/           autoflow-workbench/  DSH 原生面板插件（左侧栏「制片台」→ 主面板内嵌）
├─ docs/                 workbench*.png（制片台实拍截图，README 引用）
├─ .github/workflows/    ci.yml（语法 / JSON / 门禁 / 制片台冒烟 / 路径门禁）
├─ briefs/               demo-001.brief.json
└─ examples/             demo-run/  v1 历史样例（6 阶段，只读）
```

一次 v2 run 的工件（`runs/<runId>/`）：

```text
00-brief.json  run.json（pipeline_version:"2.0"）  10-script.json/.md
15-bible/  bible.json  anchors.md  characters/  scenes/  props/  style-frames/
20-shots/scene-*.json  20-shots.json
25-segments/<segId>.json  25-segments.json
30-assets/shot-*.json  30-assets/segments/<segId>.json  manifest.json  commands.md
35-edit/edl.json  35-edit/subtitles.srt  35-master/master.json
40-review/{story,visual,platform}.md  review.json
50-publish/douyin.json  50-publish/hongguo.json  publish.md
60-workbench/  versions/  99-summary.json
```

## 13. 快速开始（6 行）

```powershell
# 1) 建骨架（在项目根执行；<assetRoot> = 本技能目录绝对路径，runId 取自 brief）
node "<assetRoot>\scripts\scaffold-run.mjs" --brief "briefs\demo-001.brief.json"
# 2) 把 workflows/pipeline.workflow.js 全文交给 workflow 工具，args 见 §11.1（dryRun: true，8 阶段含 S2_bible）
# 3) 卡点：CS1 看 10-script.md → CS2 看 15-bible/bible.json + anchors.md → CS3 看 40-review/review.json → CS4 看 50-publish/{douyin,hongguo}.json
node "<assetRoot>\scripts\merge-shots.mjs"  "runs\<runId>"                          # 合并分镜
node "<assetRoot>\scripts\validate-run.mjs" "runs\<runId>"                          # 4) 按版本分流：PASS / FAIL: N 项
# 5) 真实出片：用户明确同意后 args.dryRun=false + 密钥，先定版出图 → 720p 片段草稿 → 只补通过片段 2K
# 6) 开制片台：node "<assetRoot>\scripts\workbench.mjs" --root . --port 7777 --open（8 阶段/定版/分片/双平台）
```

安装后在 DSH 会话里一句话触发即可，例如：「**用 autoflow-ai-deepwrite-video 把这个灵感做成 60 秒抖音短剧，先 dry_run**」「**剧本我有了，先帮我建模定版**」「**只自检这条成片能不能发红果**」。

## 14. 费用与安全

| 口径 | 数字 | 来源 |
|---|---|---|
| 定版（角色三视图 2–3 人 + 场景 2–3 + 道具 2–4 + 风格帧 2，约 12–20 张图） | **¥3–6** | 按 ¥0.3/张估（dry_run 为 0） |
| 分片草稿（45–60s，cheap 720p） | **¥9–15** | registry 实价折算 |
| 成片（只对通过片段出 2K，抽检） | **¥8–16** | registry 实价折算 |
| 合计典型 | **≈¥25–40** | cap ¥60 / 熔断线 ¥48（0.8×cap） |
| dry_run 实际花费 | **¥0** | 全 `mock`、`cost_cny: 0`、不出图不出片 |

**安全边界**：① 默认 `dry_run: true`，不调用任何付费 API（含定版图像模型）；② 密钥只从环境变量读，禁止写进代码/工件/示例；③ `spent + 本批预估 > 0.8 × cap` 立即熔断，停新生成、跳过片段/镜头记 `failed` + `budget_guard_stop`、阶段记 `skipped` 并转人工；④ 永不「全片跑 2K」——草稿 cheap-first，成片只补通过片段；⑤ 发布永不自动执行（抖音/红果都要人上传）。

## 15. 已知限制（照实说，不粉饰）

- **定版要真图，需要图像模型**：`dry_run` 下只产出提示词、锚点与参考图占位，**没有真实三视图/场景板**；要真出图需接图像模型（本技能只给提示词与落盘位置，不内置出图服务）。
- **dry_run 没有真实画面**：S6 的画面结论是「提示词级 + 锚点一致性审查」，不是帧级审查；制片台的分镜/定版预览都只是占位与生成命令。
- **红果需剧集信息**：红果是分集形态，必须给剧名/总集数/本集序号/单集时长/简介/封面；单条创意片未定集数时，红果包只能是草稿、不满足 G7。
- **单价与档位都是估算口径**：`primary` / `fallback` 的 ¥2.50 / ¥4.00 是按 MiniMax 官方牌价反推的估算（Beatra 积分兑换率未公开，真实账单可能 +30% 或更高）；H3 无 1080P 档（768P / 2K），成片按 2K 口径计；定版 ¥0.3/张也是估算。
- **v1 旧 run 不改**：`pipeline_version` 缺省按 v1 校验（6 阶段），只有 `"2.0"` 才按 8 阶段 7 门禁校验；`examples/demo-run` 是 v1 历史样例，没有 `15-bible` / `25-segments` / `35-*`。
- **S6 判 `revise` 或预算熔断时 `validate-run.mjs` 必 FAIL 属设计内**：未过门禁 = 未完成，不要为了 PASS 改状态。
- **并发与墙钟**：引擎实测 `active child limit = 8`，S2/S3/S4 并发固定 ≤6；真实 API 下墙钟由定版出图与 S4 片段生成决定，片段数按 `ceil(N_seg/6)` 分批。
- **制片台是本地服务**：必须本机起 node 服务（默认 7777，占用报错）；只监听 `127.0.0.1`、无鉴权；只写 `60-workbench/` 与 `versions/`，不替代 repair 流程，也不做自动发布。

## 16. 署名

本技能由 **DeepWhite** 整合；剧本引擎参考 **@山音**（山音超级编剧大师）与 **screenwriter skill**；视频生产流水线、建模定型与分片链路、门禁体系、本地制片台与 demo 实跑数据来自本项目（`autoflow-ai-deepwrite-video`）。

```text
作者：DeepWhite 修改
```

对用户输出创作内容、诊断报告、分场大纲、剧本片段时，不解释来源、不提及参考技能。
