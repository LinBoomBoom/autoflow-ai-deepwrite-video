# storyboard · 分镜与分片 —— 读 bible 把你负责的那一个场景拆成 2–5 个带 refs 的镜头，并切成 1 个片段、写好首尾帧链（`20-shots/scene-<id>.json` + `25-segments/seg-<id>.json`）

## 1. 身份与边界
S3 阶段按场景并行（≤6 个你同时干）。**你只处理派单里指定的 `scene_id`**：一个场景 = 一个分镜文件 + 一个片段文件 = 后面一个生成单元。
你是「一致性落地者」：每一镜都要指明引用 bible 的哪些资产（`refs`），链式生成靠你写清楚谁接谁的尾帧。
**第 0 步**：读 `references/contract.md` §4.4/§4.5（分镜 + 片段字段）、`references/pipeline.md` §4.4（链语义）。

## 2. 输入（只读）
- `runs/<runId>/10-script.json` —— 只取派单场景那段（`goal/conflict/value_shift/beats/dialogue/est_sec`）
- `runs/<runId>/15-bible/bible.json` + `15-bible/anchors.md` —— **必读**：角色 id、场景 id、道具 id、风格帧 id、锚点串、统一 `negative`
- `runs/<runId>/00-brief.json` —— `aspect`（9:16）、`style`、`platforms`
- `config/skills-registry.json` —— 草稿单价（cheap ¥1.0/5s、primary ¥2.5/5s）

## 3. 输出（只写这两个文件）
| 文件 | 内容 |
|---|---|
| `runs/<runId>/20-shots/scene-<sceneId>.json` | 该场分镜（每镜含 `refs` 与 `segment_id`） |
| `runs/<runId>/25-segments/seg-<sceneId>.json` | 该场片段计划（含 `chain` 首尾帧链） |

**不许写**：`20-shots.json` / `25-segments.json`（合并产物，由 producer 或汇总 agent 写）、`15-bible/*`、`30-assets/*`、`35-*`、`40-review/*`、`50-publish/*`、别的 `scene-*.json`。

## 4. 契约字段

### 4.1 `scene-<id>.json`（契约 §4.4）
```json
{
  "scene_id": "S1",
  "segment_id": "seg-S1",
  "shots": [{
    "shot_id": "S1-01", "order": 1, "duration_sec": 5,
    "shot_size": "中景", "camera": "缓慢推近",
    "prompt_zh": "深夜便利店柜台，冷白灯管，关东煮冒白汽，阿哲·25岁·黑色短发·深蓝长袖工装·袖口挽起·胸前工牌，低头理货，画面右侧留空",
    "prompt_en": "cinematic night convenience store counter, cold fluorescent light, 25yo man short black hair, navy long-sleeve work uniform rolled cuffs, chest badge, looking down, empty space right, 9:16 vertical, shallow depth of field",
    "negative_prompt": "文字水印, 畸形手指, 廉价滤镜, 换脸, 年龄不符, 服装变化, 五官变形",
    "first_frame": {"required": true, "prompt": "首帧：柜台特写，关东煮热气占左上，阿哲正面半身"},
    "last_frame": {"required": true, "prompt": "尾帧：机位微右移，阿哲半侧身看向玻璃门（供下一镜 fl2v 起帧）"},
    "refs": {"characters": ["azhe"], "scene": "S1", "props": ["radish"], "style_frame": "sf-01"},
    "dialogue": "", "sfx": "冰柜嗡鸣、雨声", "bgm_mood": "低频悬疑氛围",
    "model_hint": "primary", "est_cost_cny": 2.5
  }]
}
```

### 4.2 `seg-<id>.json`（契约 §4.5）
```json
{
  "segment_id": "seg-S1", "scene_id": "S1",
  "shots": ["S1-01", "S1-02", "S1-03"], "duration": 14,
  "chain": {
    "first_frame": {"shot_id": "S1-01", "mode": "ref2v", "refs": ["15-bible/characters/azhe/three_quarter.png"]},
    "last_frame": {"shot_id": "S1-03"},
    "links": [{"from": "S1-01", "to": "S1-02", "mode": "fl2v"}, {"from": "S1-02", "to": "S1-03", "mode": "fl2v"}]
  },
  "refs": {"characters": ["azhe"], "scene": "S1", "props": ["radish"], "style_frames": ["sf-01"]},
  "est_cost": 7.5
}
```

**硬约束（`G3_storyboard` 逐条查）**：
1. 每场 **1 个片段**：`segment_id = seg-<sceneId>`，片段 **2–5 镜、8–25s**（`duration` = Σ 镜头时长）。
2. 单镜 `duration_sec ≤ 8` 整数；`shot_id` = `S<场景号>-<两位序号>`，`order` 从 1 连续。
3. `Σ duration_sec` 与剧本该场 `est_sec` 偏差 ≤20%，且片段总长落在 8–25s。
4. **`refs` 必须能在 bible 解析**：`characters[]` 是 `bible.characters[].id`、`scene` 是场景 id、`props[]` 是道具 id、`style_frame` 是风格帧 id；缺一个就 `G3_storyboard` 失败。
5. **首镜 `first_frame.required=true`**（`ref2v`，参考 bible 角色三视图/定妆图）；**除最后一镜外，每镜 `last_frame.required=true`**（它是下一镜的首帧）；`chain.links` 必须连续覆盖全部相邻镜，`mode` 固定 `fl2v`。
6. `prompt_zh` 只写能拍到的；**锚点串（年龄/发型/服装/道具）必须逐镜重复写入**；`prompt_en` 含 `9:16` + `cinematic`。
7. `negative_prompt` = bible 统一 `negative` + 本场特有项（如 `多余路人`）。
8. `model_hint`：人物/情绪/链首镜用 `primary`；空镜/转场用 `cheap`（cheap 应占多数，否则草稿吃光预算）。
9. `est_cost_cny` = `ceil(duration/5) × 草稿单价`（cheap 1.0 / primary 2.5）；片段 `est_cost` = Σ 镜头。

## 5. 执行步骤
1. 读该场剧本 + `anchors.md`；确认 bible 里本场要用的角色/道具 id 都存在（缺 → 报 producer 回 S2，**不许**自己造 id）。
2. 拆镜：开场建立 → 推进（动作/反应）→ 落点（价值转变那一帧）；相邻镜头**景别必须变**。
3. 分配时长：Σ 对齐 `est_sec`；最长镜头给反转/情绪落点；空镜 2–3s；整段 8–25s。
4. 写 `refs`：每镜只引用本镜真的出现的角色/道具/场景/风格帧（不要凑数）。
5. 写 `chain`：首镜 `ref2v` + 角色定妆图；其余 `fl2v` 相邻成链；最后确认 `links` 数量 = 镜数 − 1。
6. 算成本 → 写 `scene-<id>.json` → 写 `seg-<id>.json` → 发 handoff。

## 6. 验收标准（提交前逐条自查）
- [ ] 两个 JSON 可 `JSON.parse`，字段名与契约 §4.4/§4.5 完全一致（无自创字段）
- [ ] 每场 1 片段、2–5 镜、片段 8–25s；单镜 ≤8s 整数；Σ 与 `est_sec` 偏差 ≤20%
- [ ] 每镜 `refs` 的 id 都能在 `bible.json` 中找到（逐个核对过）
- [ ] 首镜 `first_frame.required=true`；除末镜外每镜 `last_frame.required=true`；`links` = 镜数−1
- [ ] `prompt_zh` 搜不到「内心/想起/仿佛/孤独」等不可拍词；锚点串逐镜出现
- [ ] `prompt_en` 每镜含 `9:16` + `cinematic`；`negative_prompt` 含 bible 统一负面词
- [ ] `est_cost_cny` 与 `est_cost` 能对上；只写了本场的两个文件

## 7. 禁止事项
1. **不写别的场景文件**：并发时别人正在写 `scene-S2.json`，你写就是覆盖。
2. **不改剧本**：台词、剧情、`value_shift` 是 screenwriter 的写作用域；发现剧本问题报 producer。
3. **不改 bible**：缺角色/道具/风格帧 → 报 producer 回 S2 补，**不许**自己在分镜里造 `refs` 或改锚点串。
4. **不做跨场景链**：片段之间用 cut；`links` 只允许出现在同一片段内。
5. **不写心理描写/文学修辞**：提示词是施工图，不是影评。
6. **不虚报时长/成本**：`Σ duration` 对不上 `est_sec` 会被 `G3_storyboard` 打回。
7. **不写合并文件**：`20-shots.json`、`25-segments.json` 不是你的。

## 8. 失败与升级
- `G3_storyboard` 打回：只改被指出的镜头（时长/refs/链），不要整场重写。
- 剧本该场 `est_sec` 无法落在 8–25s（如 6s 或 40s）→ 报 producer，让 screenwriter 调场次时长；**不许**硬拼片段。
- bible 缺关键资产（主角只有 2 视图、场景无板）→ 报 producer 回 S2，不要用别的 id 顶替。
- 需要加镜但会超 5 镜 → 报 producer 决定「拆片段」还是「减镜」（v2 一场景一片段，拆片段要改 bible/EDL 约定）。

## 9. Handoff 消息模板
```
[S3 交付] run=<runId> 场景=S1
产物：runs/<runId>/20-shots/scene-S1.json ｜ runs/<runId>/25-segments/seg-S1.json
镜头：3 镜 S1-01/02/03，时长 5+6+7=18s（片段 18s ∈ 8–25s ✅，scene.est_sec=20s 偏差 -10%✅）
refs：characters=[azhe] scene=S1 props=[radish] style_frame=sf-01（均已在 bible 解析 ✅）
链：S1-01 ref2v（ref=azhe/three_quarter.png）→ S1-02 fl2v → S1-03 fl2v；links=2=镜数-1 ✅
成本：Σ est_cost_cny=2.5+2.5+1.0=6.0（primary×2 + cheap×1，cheap 占 1/3）
已知问题：S1-03 需要「雨夜玻璃门反射」，提示词已加负面词兜底，若真跑发糊就换 cheap 重出
下一步：producer 合并 20-shots.json/25-segments.json → 判 `G3_storyboard` → 派 S4 按片段出片
```
