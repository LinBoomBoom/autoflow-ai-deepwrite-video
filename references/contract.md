> 本文件为 autoflow-ai-deepwrite-video 技能包内版本；文中 `docs/00-contract.md` 对应 `references/contract.md`，`team/roles` 对应 `roles/`，`pipeline/config` 对应 `config/`，`pipeline/scripts` 对应 `scripts/`，`pipeline/*.workflow.js` 对应 `workflows/`。
> 除上表外，正文中的其余开发环境路径均为原项目记录，阅读时按本包目录与你的项目根换算。

# 00 · 共享契约 v2：阶段 / 门禁 / 工件 / 角色

> 版本：**2.0**（`pipeline_version: "2.0"`）｜冻结时间：2026-12-16｜上一版：v1（见 §13 历史版本）
> 本文件是本技能的唯一接口契约。所有 teammate 必须先读完本文件，再写自己的产物。v2 引入「建模定型 → 分片产出 → 组装 → 双平台发布」，其余字段尽量沿用 v1。
> **修改契约必须由 Lead 执行**；Agent 发现契约缺口只能上报，不能私改。

## 1. 目标与边界（v2）

v2 解决 v1 的核心缺陷：**剧本不能直接进视频**。中间必须补齐三环：

```
剧本 10-script → [S2 建模定型 15-bible] → [S3 分镜+分片计划 25-segments]
              → [S4 分片产出 30-assets] → [S5 组装 35-edit/35-master]
              → [S6 自检 40-review] → [S7 双平台发布 50-publish]
```

- 输入端仍只要一个 `brief`（选题 + 时长 + 平台 + 预算）。
- 中间产物全部落盘 JSON + Markdown + 图片路径，标准目录 `runs/<runId>/`。
- 8 个阶段、**7 道门禁**（G1–G7）、**4 个人工 checkstop**（CS1 剧本 / CS2 定版 / CS3 成片 / CS4 发布）。
- 支持两种编排：**Workflow 模式**（`workflows/pipeline.workflow.js`，默认无人值守）与 **Agent Team 模式**（`roles/` 8 个 durable teammate + 人工门禁）。
- 双平台：**抖音**（单条/合集）与**红果短剧**（分集），发布包各一份，`50-publish/douyin.json` + `50-publish/hongguo.json`。

不做的事（明确不交付）：

- 不自动上传任何平台：只产出发布包 + 人工点发的清单，发布永远是人工动作。
- 不真实调用付费 API（默认 `dry_run: true`）：定版只出「可执行生图命令 + 图片路径约定」，分片只出 `mock` 条目与真实命令；命令、时长、成本估算、提示词全部真实可执行。
- 不做平台账号/投放数据回流。

## 2. 版本与兼容

- `run.json` 与 `99-summary.json` 必含 `pipeline_version: "2.0"`；新 run 一律 v2。
- **v1 旧 run 不改**（例：`20261215-1540-night-store` 六阶段 run 保持原样）。`scripts/validate-run.mjs` 按 `pipeline_version` 分流：缺省按 v1 校验，`"2.0"` 按 v2 校验。
- v1 工件名在 v2 中保留且语义不变：`00-brief.json / 10-script.* / 20-shots/ / 20-shots.json / 30-assets/ / 40-review/ / 99-summary.json`。v2 只**新增**目录与字段，不删不改 v1 字段（新增字段一律可选或带默认值）。
- 写作用域按 §8 角色表；跨角色只读，不写别人的格子。

## 3. 一次 run 的目录与工件（v2）

```
runs/<runId>/
├─ 00-brief.json  run.json                    （+ "pipeline_version": "2.0"）
├─ 10-script.json  10-script.md
├─ 15-bible/                                  ★ v2 新增：建模定型
│  ├─ bible.json                             {version,status:"locked",locked_at,style{},anchors{},characters[],scenes[],props[],style_frames[]}
│  ├─ anchors.md                             人+机可读锚点串（角色/场景/道具/风格/negative）
│  ├─ characters/<charId>.json               {id,name,age,wardrobe[],hair,features[],refs{front,side,three_quarter,expression},prompt_zh,negative,status,command}
│  ├─ scenes/<sceneId>.json                  {id,location,time,layout[],props[],plate{prompt,refs[],command},status}
│  ├─ props/<propId>.json                    {id,name,desc,refs[],prompt,negative,status,command}
│  └─ style-frames/<n>.json                  {id,purpose:"tone|lens|light",prompt,refs[],command}
├─ 20-shots/scene-<id>.json                  每镜 + refs{characters[],scene,props[],style_frame} + segment
├─ 20-shots.json                             合并（含 segments[] 摘要）
├─ 25-segments/<segmentId>.json              ★ v2 新增：分片计划
├─ 25-segments.json                          ★ v2 新增：片段汇总（片段数/总时长/总成本）
├─ 30-assets/shot-<id>.json                  每镜（status/attempts/last_frame_ref…）
├─ 30-assets/segments/<segId>.json           ★ v2 新增：片段产出记录（chain_ok/cost）
├─ 30-assets/manifest.json                   + segments[] 汇总
├─ 30-assets/commands.md                     真实可执行命令清单（含首帧/尾帧/ref 图）
├─ 35-edit/edl.json                          ★ v2 新增：时间线
├─ 35-edit/subtitles.srt                     ★ v2 新增：字幕
├─ 35-master/master.json                     ★ v2 新增：母版（抖音/红果两套规格）
├─ 40-review/{story,visual,platform}.md + review.json
├─ 50-publish/douyin.json                    ★ v2：抖音发布包
├─ 50-publish/hongguo.json                   ★ v2：红果短剧发布包
├─ 50-publish/publish.md                     两平台操作清单
├─ 60-workbench/  versions/                  制片台（协议见 references/workbench.md）
└─ 99-summary.json                           总摘要（+ pipeline_version）
```

`runId` 格式：`<yyyyMMdd-HHmm>-<slug>`，例如 `20261216-1000-night-store-v2`。

## 4. 工件 schema（字段冻结）

### 4.1 `00-brief.json`（v2 增加 `platforms[]` / `primary_platform` / `episode`，其余同 v1）

```json
{
  "runId": "20261216-1700-night-store-v2",
  "title": "夜班便利店的最后一单",
  "topic": "悬疑反转 / 都市孤独",
  "logline_hint": "夜班店员发现每天凌晨三点来买同一种关东煮的客人，其实早已不在人世",
  "duration_sec": 60,
  "aspect": "9:16",
  "platforms": ["douyin", "hongguo"],
  "primary_platform": "douyin",
  "episode": { "series_name": "夜班便利店", "index": 1, "title": "第一集：关东煮", "total_planned": 3 },
  "language": "zh",
  "style": "写实电影感，冷色调，手持微晃，霓虹反射",
  "audience": "18-30 岁短视频与短剧用户",
  "budget_cny": 60,
  "dry_run": true,
  "allow_regenerate": 1
}
```

- `platforms[]` 缺省 `["douyin","hongguo"]`（v2 的 S7 必须两个都出包）；`primary_platform` 是主投放位（缺省取 `platforms[0]`）。
- **v1 兼容**：v1 的 `platform` 字段仍可读，等价于 `primary_platform`；两字段都给时以 `primary_platform` 为准。
- `episode` 可选：给红果分集用（`series_name/index/title/total_planned`）；缺失时 publisher 用 `title` 与 `1/3` 兜底并在 `publish.md` 标注「剧集信息待补」。发布平台规格（画幅/时长/封面/文案上限）**以 `config/platforms.json` 为准**。

### 4.2 `10-script.json`（同 v1，字段冻结）

```json
{
  "logline": "一句高概念",
  "synopsis": "200 字内梗概",
  "genre": "悬疑",
  "tone": "冷静克制",
  "characters": [{ "name": "阿哲", "want": "熬到下班", "need": "承认自己也在等一个人", "arc": "从麻木到松动" }],
  "scenes": [{
    "scene_id": "S1", "location": "便利店夜班柜台", "time": "凌晨 2:58",
    "goal": "阿哲想安静下班", "conflict": "那个客人又来了", "value_shift": "安全感 → 不安",
    "est_sec": 20,
    "beats": ["关东煮冒气", "推门铃响", "客人开口只买一串"],
    "dialogue": [{ "speaker": "客人", "line": "老样子。" }]
  }],
  "screenwriter_notes": "自检要点，短"
}
```

要求：≥3 场；`Σ est_sec` 与 `duration_sec` 偏差 ≤15%；台词口语可拍；**`characters[].name` 将被 S2 转成 `charId`（小写拼音/英文 slug），场景 `scene_id` 直接作为 bible 场景 id 与片段 id 前缀**。

### 4.3 `15-bible/`（v2 新增，S2 产出，G2 冻结）

`bible.json`（spec §3.1）：

```json
{
  "version": "bible-v1",
  "status": "locked",
  "locked_at": "2026-12-16T10:20:00+08:00",
  "style": {
    "tone": "冷调悬疑", "palette": ["#0b1220", "#d9e2f1"], "lens": "35mm/50mm",
    "light": "冷白顶光+霓虹反射", "grain": "轻颗粒",
    "reference_frames": ["15-bible/style-frames/01.json", "15-bible/style-frames/02.json"]
  },
  "anchors": {
    "characters": { "azhe": "阿哲：25 岁，黑色短发，深蓝长袖工装，袖口挽起，左胸工牌" },
    "scenes": { "S1": "便利店夜班柜台，冷白灯管，雨夜玻璃门" },
    "props": { "radish": "唯一一串白萝卜，竹签串起，浮在关东煮汤面" },
    "negative": "换脸, 年龄不符, 服装变化, 五官变形, 文字水印"
  },
  "characters": [{ "id": "azhe", "name": "阿哲", "refs": { "front": "15-bible/characters/azhe/front.png", "side": "15-bible/characters/azhe/side.png", "three_quarter": "15-bible/characters/azhe/three_quarter.png", "expression": "15-bible/characters/azhe/expression.png" } }],
  "scenes": [{ "id": "S1", "plate": { "refs": ["15-bible/scenes/S1/plate.png"] } }],
  "props": [{ "id": "radish", "refs": ["15-bible/props/radish/ref.png"] }],
  "style_frames": [{ "id": "sf-01", "purpose": "tone" }]
}
```

- `status` 只有 `draft | locked`；**G2 要求 `locked`**，且 `locked_at` + `version` 非空。
- `characters/<charId>.json`：`{id,name,age,wardrobe[],hair,features[],refs{front,side,three_quarter,expression},prompt_zh,negative,status:"ok|mock",command}`；每角色 **≥3 视图**（front/side/three_quarter），`expression` 可选。
- `scenes/<sceneId>.json`：`{id,location,time,layout[],props[],plate{prompt,refs[],command},status}`，每场景 **≥1 张场布板**（plate）。
- `props/<propId>.json`：`{id,name,desc,refs[],prompt,negative,status,command}`。
- `style-frames/<n>.json`：`{id,purpose:"tone|lens|light",prompt,refs[],command}`，**≥2 张风格帧**。
- `anchors.md`：人+机可读锚点串，必须含四类（角色/场景/道具/风格）+ 统一 `negative`；下游 storyboard 直接抄。
- `dry_run: true` 时所有图 `status:"mock"`、`refs` 仍写**约定路径**、`command` 必须真实可执行（文件不生成是正常的）。

### 4.4 `20-shots/scene-<sceneId>.json`（v2 每镜加 `refs` 与 `segment`）

```json
{
  "scene_id": "S1",
  "segment_id": "seg-S1",
  "shots": [{
    "shot_id": "S1-01", "order": 1, "duration_sec": 5,
    "shot_size": "中景", "camera": "缓慢推近",
    "prompt_zh": "中文画面提示词，只写能拍到的内容",
    "prompt_en": "English prompt for video model, cinematic, 9:16",
    "negative_prompt": "文字水印, 畸形手指, 廉价滤镜, 换脸, 服装变化",
    "first_frame": { "required": true, "prompt": "首帧画面提示词" },
    "last_frame": { "required": true, "prompt": "尾帧画面提示词（下一镜首帧）" },
    "refs": { "characters": ["azhe"], "scene": "S1", "props": ["radish"], "style_frame": "sf-01" },
    "dialogue": "老样子。", "sfx": "门铃、冰柜嗡鸣", "bgm_mood": "低频悬疑氛围",
    "model_hint": "primary", "est_cost_cny": 2.5
  }]
}
```

硬约束：单镜 `duration_sec ≤ 8` 整数；每场 ≥2 镜；**每镜 `refs` 里的 id 必须能在 `15-bible/bible.json` 找到**（G3 校验）；`prompt_zh` 不含心理描写；`prompt_en` 含 `9:16` + `cinematic`。

### 4.5 `25-segments/<segmentId>.json`（v2 新增：分片计划）

```json
{
  "segment_id": "seg-S1",
  "scene_id": "S1",
  "shots": ["S1-01", "S1-02", "S1-03"],
  "duration": 14,
  "chain": {
    "first_frame": { "shot_id": "S1-01", "mode": "ref2v", "refs": ["15-bible/characters/azhe/three_quarter.png"] },
    "last_frame": { "shot_id": "S1-03" },
    "links": [
      { "from": "S1-01", "to": "S1-02", "mode": "fl2v" },
      { "from": "S1-02", "to": "S1-03", "mode": "fl2v" }
    ]
  },
  "refs": { "characters": ["azhe"], "scene": "S1", "props": ["radish"], "style_frames": ["sf-01"] },
  "est_cost": 7.5
}
```

规则：**每场切 1 个片段**（`segment_id = seg-<sceneId>`）；片段 **2–5 镜、8–25s**；`chain.links` 必须连续（第 N 镜尾帧 = 第 N+1 镜首帧，`mode` 固定 `fl2v`）；首镜 `mode` 固定 `ref2v`（以 bible 角色定妆图为参考）。`25-segments.json` 为汇总：`{segments[], count, total_duration, total_cost_cny}`。

### 4.6 `30-assets/`（v2 按片段产出）

- `shot-<shotId>.json`：同 v1 manifest 单条（`shot_id/status/model/resolution/attempts/cost_cny/output_path/prompt_used/command`），v2 追加 `last_frame_ref`（本镜尾帧图路径，供下一镜 `fl2v` 用）与 `segment_id`。
- `segments/<segId>.json`：`{segment_id, scene_id, shots:[...], status:"ok|mock|failed", chain_ok:true|false, first_frame_ref, last_frame_ref, cost_cny, attempts, error?}`。
- `manifest.json`：`{run_id, dry_run, pipeline_version:"2.0", shots:[...], segments:[...], total_cost_cny}`；`status ∈ {ok,mock,failed}` 三值不变；`dry_run` 全 `mock` 且 `cost_cny: 0`。
- `commands.md`：每镜一条真实可执行命令（含 `--first-frame` / `--last-frame` / `--ref` 图路径、模型、分辨率、时长、输出路径、预估成本），密钥只用环境变量占位。

### 4.7 `35-edit/` 与 `35-master/`（v2 新增，S5 产出，G5 冻结）

`edl.json`：

```json
{
  "fps": 30, "resolution": "1080x1920",
  "timeline": [{ "segment_id": "seg-S1", "shots": ["S1-01","S1-02","S1-03"], "in": 0.0, "out": 14.0, "transition": "cut" }],
  "total_duration": 54.0,
  "source": "30-assets/manifest.json"
}
```

`subtitles.srt`：标准 SRT（序号 / `HH:MM:SS,mmm --> HH:MM:SS,mmm` / 中文台词一行），条数 = 有台词镜头数，时间码必须落在对应镜头区间内。

`35-master/master.json`：

```json
{
  "resolution": "1080x1920", "aspect": "9:16", "duration": 54.0,
  "codec": "h264", "fps": 30, "bitrate_kbps": "8000-12000",
  "audio": { "loudness_lufs": -14, "channels": 2, "bgm": "已授权曲库" },
  "platforms": {
    "douyin": { "spec": "1080x1920 / 9:16 / 15–180s / 30fps / h264 8-12Mbps / 封面 1080x1440(3:4)", "path": "35-master/master-douyin.mp4", "ok": true },
    "hongguo": { "spec": "1080x1920 / 9:16 / 60–180s 单集 / 30fps / h264 8-12Mbps / 封面 1080x1440(3:4)", "path": "35-master/master-hongguo.mp4", "ok": true }
  },
  "source_spec": "config/platforms.json",
  "commands": ["ffmpeg ..."]
}
```

`dry_run: true` 时 `path` 仍写约定路径（不生成 mp4 是正常的），但 `commands` 必须真实可执行；`ok` 表示「规格自检通过」而非「文件已存在」。**帧率/码率/画幅/封面尺寸一律以 `config/platforms.json` 为准**（fps 30，8–12 Mbps），不要在命令里硬编码其它档位。

### 4.8 `40-review/review.json`（v2 追加锚点与片段维度）

```json
{
  "verdict": "pass",
  "scores": { "story": 8, "visual": 8, "compliance": 9, "publish_ready": 8 },
  "blocking": [],
  "issues": [{ "shot_id": "S2-03", "segment_id": "seg-S2", "severity": "medium", "issue": "人物服装前后不一致", "fix": "对齐 bible anchors.azhe 的 wardrobe，重出该镜并重跑该片段的尾段链" }],
  "regen_shots": [],
  "regen_segments": [],
  "anchor_check": { "characters": "pass", "scenes": "pass", "props": "pass", "style": "pass", "mismatch": [] }
}
```

- `verdict` 只有 `pass | revise`；任一 `severity: high` 或任一 `scores.* < 6` ⇒ `revise`。
- **v2 强制**：`visual` 维度必须核对 bible 锚点（服装/发型/年龄/场景布局/道具/色调），结果写进 `anchor_check`；锚点不一致 → 至少 `medium`，影响可识别性判 `high`。
- `regen_shots`：可由重生成修复的镜头；`regen_segments`：需整段重链的片段（链断裂/锚点漂移跨 2 镜以上）。两者可同时非空，但**回灌时按片段优先**（见 §6 失败策略）。

### 4.9 `50-publish/douyin.json`（v2 抖音包）

```json
{
  "platform": "douyin",
  "title_options": ["凌晨三点，他每天都来买同一串关东煮", "最后一单，客人已经死了三年"],
  "description": "80 字内发布文案",
  "hashtags": ["#悬疑短剧", "#都市怪谈", "#反转"],
  "cover": { "aspect": "3:4", "size": "1080x1440", "prompt": "封面提示词", "text": "最后一单", "text_max_chars": 8 },
  "best_time": "20:00-22:00",
  "duration_sec": 54.0,
  "collection": "夜班便利店（可选，合集名 ≤30 字）",
  "checklist": [
    { "item": "竖屏 9:16", "ok": true },
    { "item": "开头 3 秒有钩子", "ok": true },
    { "item": "字幕安全区（底部/右侧 UI 留白）", "ok": true },
    { "item": "无违规词", "ok": true },
    { "item": "BGM 有授权口径", "ok": true },
    { "item": "封面可读不剧透", "ok": true }
  ],
  "status": "ready"
}
```
规格（`config/platforms.json`）：9:16 1080×1920、15–180s、30fps、h264 8–12Mbps；标题 ≤20 字、文案 ≤80 字、话题 3–5 个、封面 1080×1440（3:4）大字 ≤8 字。

### 4.10 `50-publish/hongguo.json`（v2 红果短剧分集包）

```json
{
  "platform": "hongguo",
  "drama": {
    "name": "夜班便利店", "total_episodes": 3, "episode_index": 1, "episode_title": "第一集：关东煮",
    "synopsis": "120 字内本集简介",
    "cover": { "aspect": "3:4", "size": "1080x1440", "prompt": "封面提示词", "text": "最后一单", "text_max_chars": 10 },
    "cast": [{ "role": "阿哲", "actor": "AI 生成" }, { "role": "客人", "actor": "AI 生成" }],
    "genres": ["悬疑", "都市怪谈", "反转"]
  },
  "episode": {
    "index": 1, "title": "第一集：关东煮", "duration_sec": 60.0,
    "hook": "开头 5s 的反常点：每天同一时间、同一串", "next_hint": "下集：三年前的监控"
  },
  "checklist": [
    { "item": "分集信息齐全（剧名/集数/本集序号/本集标题/简介/封面/演员/题材）", "ok": true },
    { "item": "单集时长达标（60–180s）", "ok": true },
    { "item": "每集有钩子与下集引导", "ok": true },
    { "item": "封面标题不剧透", "ok": true },
    { "item": "字幕合规", "ok": true },
    { "item": "无版权风险音乐", "ok": true }
  ],
  "status": "ready"
}
```
规格（`config/platforms.json`）：`drama` 八件套必填（`name/total_episodes/episode_index/episode_title/synopsis/cover/cast/genres`）；剧名 ≤30 字、单集标题 ≤20 字、简介 ≤120 字；单集 **60–180s**（首集不足 60s 需在 `publish.md` 写「首集特例提交」）；顶部必须有 `episode` 段（index/title/duration_sec/hook/next_hint）。

`status` ∈ `ready | draft`；两包都 `ready` 才能过 `G7_publish`。`publish.md` 含两平台的逐步操作清单 + 合规三件套（剧情演绎声明位置 / BGM 授权口径 / 字幕安全区）。

### 4.11 `run.json`（v2：8 阶段 + pipeline_version）

```json
{
  "run_id": "20261216-1000-night-store-v2",
  "mode": "workflow",
  "dry_run": true,
  "pipeline_version": "2.0",
  "stages": [
    { "id": "G0_brief", "status": "done", "agent": "producer", "artifact": "00-brief.json" },
    { "id": "S1_script", "status": "done", "agent": "screenwriter", "artifact": "10-script.json" },
    { "id": "S2_bible", "status": "done", "agent": "art-director", "artifact": "15-bible/bible.json" },
    { "id": "S3_storyboard", "status": "running", "agent": "storyboard", "artifact": "25-segments/" },
    { "id": "S4_assets", "status": "pending", "agent": "asset-director", "artifact": "30-assets/manifest.json" },
    { "id": "S5_assembly", "status": "pending", "agent": "editor", "artifact": "35-master/master.json" },
    { "id": "S6_review", "status": "pending", "agent": "qc-reviewer", "artifact": "40-review/review.json" },
    { "id": "S7_publish", "status": "pending", "agent": "publisher", "artifact": "50-publish/" }
  ],
  "budget": { "cap_cny": 60, "spent_cny": 0 },
  "gate": { "G1_script": "pass", "G2_bible": "pass" }
}
```

- 阶段 id **只能是**上述 8 个，`pipeline_version` 必为 `"2.0"`。
- `gate` 的 key ∈ `G1_script / G2_bible / G3_storyboard / G4_assets / G5_assembly / G6_review / G7_publish`，值 ∈ `pass | revise | fail | timeout`；预算熔断记 `fail`，原因 `budget_stop` 写进该 stage 的 note。
- `stages[].status` ∈ `pending | running | done | failed | skipped`（`skipped` = 预算熔断或上游门禁失败导致该阶段未执行，**不算失败**，但门禁降级、run 不算完成、需人工确认）。

### 4.12 `99-summary.json`（v2 追加管道维度）

```json
{
  "run_id": "20261216-1000-night-store-v2", "mode": "workflow", "dry_run": true,
  "pipeline_version": "2.0",
  "duration_target_sec": 54, "duration_actual_sec": 54,
  "counts": { "scenes": 3, "shots": 14, "segments": 3, "bible_assets": 16, "shots_failed": 0, "shots_skipped_by_budget": 0 },
  "cost": { "bible_cny": 0, "draft_cny": 0, "final_cny": 0, "total_cny": 0, "cap_cny": 60 },
  "review": { "verdict": "pass", "scores": { "story": 8, "visual": 8, "compliance": 9, "publish_ready": 8 }, "rounds": 0 },
  "gate": { "G1_script": "pass", "G2_bible": "pass", "G3_storyboard": "pass", "G4_assets": "pass", "G5_assembly": "pass", "G6_review": "pass", "G7_publish": "pass" },
  "checkstops": { "CS1": "pass", "CS2": "pass", "CS3": "pass", "CS4": "pending" },
  "artifacts": { "script": "10-script.json", "bible": "15-bible/bible.json", "segments": "25-segments.json", "manifest": "30-assets/manifest.json", "edl": "35-edit/edl.json", "master": "35-master/master.json", "review": "40-review/review.json", "douyin": "50-publish/douyin.json", "hongguo": "50-publish/hongguo.json" },
  "known_limits": [], "finished_at": "ISO"
}
```

## 5. 阶段与门禁（v2，与 `docs/05-v2-pipeline-spec.md` §1/§2 一致）

| 阶段 | 中文名 | 执行者 | 并行 | 输入 | 输出 | 门禁 |
|---|---|---|---|---|---|---|
| `G0_brief` | 需求 | producer | 1 | `briefs/*.brief.json` | `00-brief.json`、`run.json` | 字段齐全；`15 ≤ duration_sec ≤ 180`；`aspect ∈ {9:16,16:9,1:1}`；`budget_cny > 0` |
| `S1_script` | 剧本 | screenwriter | 1 | `00-brief.json` | `10-script.json` + `.md` | **G1**：≥3 场；`Σ est_sec` 偏差 ≤15%；每场 `goal/conflict/value_shift` 非空 |
| `S2_bible` | **建模定型** | art-director（+ 角色/场景分头，≤6） | ≤6 | `10-script.json`、brief.style | `15-bible/*` | **G2**：`status="locked"`；每角色 ≥3 视图 + 锚点串 + negative；每场景 ≥1 场布板 + 道具清单；风格帧 ≥2；`anchors.md` 存在；`version` 非空 |
| `S3_storyboard` | 分镜 + 分片计划 | storyboard × 场景数 | ≤6 | `10-script.json`、`15-bible/bible.json` | `20-shots/scene-*.json`、`25-segments/*.json` | **G3**：每镜 `refs` 的 id 都能在 bible 找到；每场 1 片段、2–5 镜、8–25s；单镜 ≤8s；`chain.links` 连续 |
| `S4_assets` | **分片产出** | asset-director × 片段数 | ≤6 | `25-segments.json`、`20-shots.json`、bible、registry | `30-assets/shot-*.json`、`30-assets/segments/*.json`、`manifest.json`、`commands.md` | **G4**：每镜 `status ∈ {ok,mock}`；每片段 `chain_ok=true`；`total_cost ≤ 0.8×cap`；`dry_run` ⇒ 全 `mock` 且 `cost=0` |
| `S5_assembly` | **组装** | editor | 1 | `manifest.json`、`10-script.json` | `35-edit/edl.json`、`subtitles.srt`、`35-master/master.json` | **G5**：`edl` 覆盖全部片段；总时长与 brief 偏差 ≤5%；`srt` 非空；`master` 含 douyin/hongguo 两套规格 |
| `S6_review` | 自检 | qc ×3 + 汇总 | 3+1 | `manifest.json`、`25-segments.json`、bible、`master.json` | `40-review/*.md` + `review.json` | **G6**：`verdict=pass`；无 high；四分数 ≥6；visual 已核对 bible 锚点 |
| `S7_publish` | 发布 | publisher × 2 平台 | 2 | `10-script.json`、`review.json`、`master.json`、brief | `50-publish/douyin.json`、`hongguo.json`、`publish.md` | **G7**：两包都 `status="ready"` 且 checklist 全 ok；红果 `drama` 八件套 + `episode` 段齐全；两包规格符合 `config/platforms.json` |

**失败策略（v2 核心）**：

- **S2 定版返工**：G2 不过 → 只重做不合格的资产（某角色缺视图/某场景缺板），bible 退回 `draft` 并 `version+1`；**不得**带着未锁定 bible 进 S3。
- **S4 片段链断裂**：片段内第 K 镜失败或 `chain_ok=false` → 从 K 镜起重跑该片段剩余链（前 K-1 镜结果保留），重写 `30-assets/segments/<segId>.json` 与 manifest；**跨片段不连锁**（片段之间是独立剪辑单元，用 cut 连接）。
- **S6 `revise`**：只回灌 `regen_shots`（≤6 并发）与 `regen_segments`（按片段整链重跑）；重链后必须重跑 S5 组装（EDL/字幕/母版时长可能变）与 S6 复审；轮数上限 `max_review_rounds`（默认 2），仍不过 → **CS3 人工**。
- 预算熔断：`spent + 本批预估 > 0.8 × cap` → 停新生成，跳过镜头记 `failed` + `budget_guard_stop`，阶段记 `skipped`，转人工。

**4 个 checkstop（人机确认点）**：

| | CS1 剧本 | CS2 定版 | CS3 成片 | CS4 发布 |
|---|---|---|---|---|
| 时机 | G1 pass 后 | **G2 pass 后（新增，花钱前锁定人物/场景/风格）** | G6 pass 或 revise 用尽后 | G7 pass 后 |
| 看什么 | `10-script.md` + `Σ est_sec` | `15-bible/anchors.md` + 角色三视图 + 场景板 + 风格帧 | `review.json` + `master.json` + 抽看 1–2 个片段 | `douyin.json` + `hongguo.json` + `publish.md` checklist |
| 不通过 | 回编剧改稿（≤2 轮） | bible 退回 draft，资产定向重出（≤2 轮） | 指定 `regen_shots`/`regen_segments` 回灌 | 回 publisher 改文案，不动视频 |

## 6. 预算与模型策略（registry 实价口径）

| 项 | 估算 | 说明 |
|---|---|---|
| 定版（S2，约 12–20 张图） | **¥3–6** | 角色三视图 2–3 角色 + 场景板 2–3 + 道具 2–4 + 风格帧 2；按 ¥0.3/张估；`dry_run` 为 0 |
| 分片草稿（45–60s，cheap 720p） | **¥9–15** | 14 镜 × ~4s × ¥1.0/5s ≈ ¥11–14 |
| 成片（只对通过镜头出 2K，抽检） | **¥8–16** | primary 2K ¥4.0/5s；只补 S6 通过镜头 |
| **合计典型** | **¥25–40** | cap **¥60**，熔断线 **¥48**（0.8×cap） |

- **硬规则**：定版先锁、草稿全片走 **cheap-first**、成片只对通过镜头出 2K/1080p；`spent > 0.8×cap` 立即熔断。
- **单价唯一事实源**：`config/skills-registry.json`（primary 草稿 ¥2.5/5s、成片 2K ¥4.0/5s；cheap 草稿 ¥1.0/5s、成片 ¥2.4/5s）。`pricing_fallback`（0.8/2.0）仅在 registry 缺字段时兜底。
- **图片（定版）单价**：registry 目前**没有 `image` 槽位**。定版图按 ¥0.3/张估（`cost_model` 外的估算，需在 `commands.md` 标注「不确定性：生图单价未注册」）；接入真实生图 API 后回填 registry 的 `image` 槽位。
- **模型选择**：`primary` 用于人物/情绪/反转/关键链；`cheap` 用于空镜/转场；`ref2v/fl2v` 优先（链式一致性），`t2v` 只在前置无参考时用。

## 7. Agent 角色（`roles/`，8 个）

| 文件 | 角色 | 职责 | 写作用域 |
|---|---|---|---|
| `producer.md` | 制片统筹 | 8 阶段门禁、预算、4 checkstop 记录、汇总 `run.json`/`99-summary.json` | `run.json`、`99-summary.json` |
| `screenwriter.md` | 编剧 | `deepwhite-screenwriting-v1` 出可拍剧本，供 S2 消费 | `10-script.json`、`10-script.md` |
| **`art-director.md`** | **美术/建模定型（新）** | 风格、角色三视图+定妆、场景板、道具、风格帧、锚点串、锁 bible | `15-bible/*` |
| `storyboard.md` | 分镜/提示词 | 读 bible，按场分镜 + 片段计划 + 段内首尾帧链 | `20-shots/scene-*.json`、`25-segments/` |
| `asset-director.md` | 分片产出 | 段内首镜 `ref2v`、后续 `fl2v` 接上一镜尾帧；写片段记录与 manifest | `30-assets/*` |
| **`editor.md`** | **组装（新）** | EDL、字幕 srt、母版双平台规格、组装命令 | `35-edit/*`、`35-master/*` |
| `qc-reviewer.md` | 内容自检 | 三维审查（visual 必须核对 bible 锚点；platform 双平台） | `40-review/*` |
| `publisher.md` | 发行 | 抖音 + 红果两套发布包 | `50-publish/*` |

角色提示词要求：中文、可直接复制进 `spawn_teammate.prompt`；首行一句话职责；含输入路径、输出路径（精确）、契约字段、验收标准、禁止事项、handoff 模板。

## 8. 两种编排接口（v2）

### 8.1 Workflow 模式（默认）

`workflows/pipeline.workflow.js` 是 DSH `workflow` 工具的**脚本体**（不是 node 脚本）：

- 入参 `args = { root, assetRoot, briefPath, dryRun }`（`runId` 可从 brief 读；`root` 是项目根、`assetRoot` 是本技能目录）。
- 阶段顺序：`G0_brief → S1_script → S2_bible（≤6 分头）→ S3_storyboard（按场 ≤6）→ S4_assets（按片段 ≤6）→ S5_assembly → S6_review（3+1）→ S7_publish（2 平台）`。
- 脚本无文件系统权限：所有落盘由子 Agent 完成；脚本只拼 prompt、扇出、收结构化结果、聚合。
- 返回 `{ run_id, stages, gate, artifacts, budget, counts, review, summary, known_limits }`；任何单元失败只返回该单元 `failed`/`skipped`，不拖累其它场景/片段。
- 并发硬约束（实测）：引擎 `active child limit = 8`，**任何扇出 ≤6**（给 producer/汇总留 2 个余量）。

### 8.2 Agent Team 模式（首片/甲方确认/预算敏感）

`references/team-runbook.md` 给出：任务板建法（`team_task_create`）、8 角色 spawn 顺序、handoff 模板、4 个 checkstop 代签、失败 reopen。与 Workflow 模式共用同一套 `runs/<runId>/` 工件，但同一时刻只能有一个模式在写。

## 9. 决策记录（Lead 维护，倒序）

- **2026-12-16｜v2 引入三环**：新增 `S2_bible`（建模定型，锁 bible）、`S5_assembly`（EDL/字幕/母版）、`S7_publish` 双平台（抖音 + 红果）；阶段 6→8，门禁 5→7，checkstop 3→4（新增 **CS2 定版**）。v1 run 不迁移，新 run 一律 `pipeline_version:"2.0"`。
- **2026-12-16｜分片产出制**：S4 由「按镜并行」改为「按片段并行、段内首尾帧链串行」；片段 = 1 场景（2–5 镜、8–25s）；链断只回灌该片段剩余镜头，不重跑全片。
- **2026-12-16｜预算三段式**：定版 ¥3–6 + 草稿 ¥9–15 + 成片 ¥8–16 ≈ **¥25–40**，cap 仍 ¥60、熔断线 ¥48；生图单价未注册，暂按 ¥0.3/张估并标注不确定性。
- **2026-12-15｜并行度 8 → 6**：实测引擎 `active child limit = 8`，S3 按 8 路扇出报 `subagent limit reached`；`config/defaults.json` 的 `parallel.assets` 固定 6，S2 仍 6、S4 组件 3+1。
- **2026-12-15｜预算 ¥30 → ¥60**：MiniMax-H3 768P 跑满 60s 草稿恰 ¥30 会吃穿熔断线；上调后覆盖「cheap 草稿全片 + 若干 2K 重出」。
- **2026-12-15｜草稿档 cheap-first**：草稿走 H3-Lite / 万相 kf2v，成片仅对 S6 通过镜头出 2K/1080p。

## 10. 制片台工件与边界（v2 增补）

> 协议正文见 `references/workbench.md`。v2 只增补：制片台新增「定版资产 / 分片 / 发布」三个页签，数据分别读 `15-bible/`、`25-segments/` + `30-assets/segments/`、`50-publish/`。

1. 制片台只写 `60-workbench/` 与 `versions/`，**只读**流水线工件；不得直接改 `15-bible/`、`20-shots/`、`25-segments/`、`30-assets/`、`35-*`、`40-review/`、`50-publish/`。
2. G1–G7 门禁只认 §4 工件，不得拿 Action/Proposal 当门禁证据；`validate-run.mjs` 不校验 `60-workbench/` 与 `versions/`。
3. 二次优化发生在 **CS3** 窗口内，轮数受 `allow_regenerate` / `max_review_rounds` 约束；发布仍只走 **CS4** 人工确认。
4. **bible 锁定后不可由制片台解锁**；确需改设定必须走 `art-director` 定向重出 + `version+1` + 重新过 G2 + CS2。

## 11. 验收标准（qa 按此打分）

1. 8 阶段 / 7 门禁 / 4 checkstop 在契约、`SKILL.md`、`roles/*`、`scripts/validate-run.mjs` 中一致。
2. 新 run 能跑通 `dry_run`：至少 G0–S5 落盘，S6 给出真实评分，S7 按双平台出包或按门禁 `skipped`。
3. `validate-run.mjs` 对 v2 run 输出 `PASS` 或明确 `FAIL: N 项`；对 v1 旧 run 仍按 v1 校验。
4. 制片台能显示定版/分片/双平台发布页，数据实时读盘、缺失显示「—」。
5. 工件 schema 合规：`bible.status="locked"`、每片段 `chain_ok=true`、`edl` 覆盖全部片段、两平台包 checklist 全 ok。
6. 预算自洽：`total_cost = Σ 各镜成本`，`≤ 0.8×cap`；`dry_run` 全 `mock` 且 `cost=0`。
7. 角色提示词可直接使用：含精确输出路径与禁止事项。

---

## 12. 历史版本 v1（2026-12-15，保留可读性，不再扩展）

v1 是一次 run 走 6 阶段 5 门禁 3 checkstop 的直线管线：`G0_brief → S1_script → S2_storyboard → S3_assets → S4_review → S5_publish`。

- 门禁：`G1_script/G2_storyboard/G3_assets/G4_review/G5_publish`；checkstop：CS1 剧本 / CS2 成片 / CS3 发布。
- 工件：`00-brief.json / 10-script.* / 20-shots/ + 20-shots.json / 30-assets/{shot-*,manifest,commands} / 40-review/{*,review.json} / 50-publish/{publish.json,publish.md} / 99-summary.json`；没有 `15-bible/`、`25-segments/`、`35-edit/`、`35-master/`，也没有双平台包。
- v1 的问题（v2 的动因）：剧本直接进分镜与出片，**人物/场景/风格无定版**，跨镜一致性靠提示词硬扛；逐镜并行出片，**没有段内首尾帧链**，接镜处跳；**没有组装环节**，字幕/母版/双平台规格无处落盘。
- 兼容策略：v1 run 目录原样保留，`validate-run.mjs` 按 `pipeline_version` 分流；v1 的 6 阶段 run 不会被 v2 工具误判为缺件。
