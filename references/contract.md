> 本文件为 autoflow-ai-deepwrite-video 技能包内版本；文中 `docs/00-contract.md` 对应 `references/contract.md`，`team/roles` 对应 `roles/`，`pipeline/config` 对应 `config/`，`pipeline/scripts` 对应 `scripts/`，`pipeline/*.workflow.js` 对应 `workflows/`。
> 除上表外，正文中的其余开发环境路径均为原项目记录，阅读时按本包目录与你的项目根换算。

# 00 · 共享契约：工件 / 阶段 / 门禁 / 角色

> 本文件是本次交付的唯一接口契约。所有 teammate 必须先读完本文件，再写自己的产物。
> 目录：`C:\Users\EDY\Desktop\剧本V1`。所有路径均相对该目录。
> 契约冻结时间：2026-12-15。修改契约必须由 Lead 执行。

## 1. 目标与边界

把「剧本创作 → 视频生产 → 内容自检 → 视频发布」做成一条可复用的多 Agent 并行生产流水线：

- 输入端只要一个 `brief`（选题 + 时长 + 平台 + 预算）。
- 中间产物全部落盘为 JSON + Markdown，标准目录 `runs/<runId>/`。
- 每个阶段有门禁（gate），不过门禁不进入下一阶段；失败可定向重跑（只重跑某个镜头/某个场景）。
- 支持两种编排：**Workflow 模式**（单脚本自动扇出，默认）与 **Agent Team 模式**（durable teammates + 人工门禁）。

不做的事（本轮明确不交付）：

- 不真实调用付费视频 API（没有密钥）；demo 走 `dry_run: true`，素材阶段产出「生成指令 + mock manifest」，但提示词、时长、成本估算、命令全部是真实可执行的。
- 不做剪映/发布平台自动上传（只产出发布包与操作清单，发布动作保留人工确认）。

## 2. 目录结构（写作用域）

```
剧本V1/
├─ deepwhite-screenwriting-v1/        既有：剧本创作 skill（只读，不改）
├─ docs/
│  ├─ 00-contract.md                  Lead：本契约
│  ├─ 01-video-skill-selection.md     scout：视频生成 skill 选型报告
│  ├─ 02-agent-workflow-design.md     architect：多 Agent 工作流设计
│  └─ 03-qa-report.md                 qa：验收报告
├─ config/
│  └─ skills-registry.json            scout：选型结论的机读版（pipeline 运行时读它）
├─ team/
│  ├─ roles/*.md                       architect：各 Agent 角色提示词（可直接贴进 spawn_teammate）
│  └─ RUNBOOK.md                      architect：Agent Team 模式操作手册
├─ pipeline/
│  ├─ pipeline.workflow.js            engineer：DSH workflow 工具脚本体（JS body）
│  ├─ README.md                       engineer：怎么跑（两种模式）
│  ├─ config/defaults.json            engineer：预算/分辨率/并行度/重试默认值
│  ├─ schemas/*.schema.json           engineer：各工件的 JSON Schema
│  └─ scripts/
│     ├─ scaffold-run.mjs             engineer：node 生成 run 目录骨架（可执行）
│     └─ validate-run.mjs             engineer：node 校验一次 run 的完整性（可执行）
├─ briefs/
│  └─ demo-001.brief.json             Lead：demo 输入
└─ runs/
   └─ demo-001/                       Lead + 多 Agent：一次真实并行跑的产物
```

**写作用域规则**：只写自己那一格目录；需要改别人的文件时，发消息给 Lead，不要直接改。

## 3. 一次 run 的目录与工件

```
runs/<runId>/
├─ 00-brief.json            输入（scaffold-run.mjs 复制生成）
├─ run.json                 运行状态机（producer 维护，脚本/agent 更新）
├─ 10-script.json           剧本结构化工件（screenwriter）
├─ 10-script.md             可读剧本（screenwriter）
├─ 20-shots/
│  ├─ scene-S1.json         分镜（按场景并行，每个场景一个文件）
│  └─ ...
├─ 20-shots.json            分镜合并 + 总时长/总成本（合并器产出，可为 json 数组汇总）
├─ 30-assets/
│  ├─ manifest.json         素材 manifest（每镜一条）
│  └─ commands.md           真实生成命令清单（dry_run 时交付物）
├─ 40-review/
│  ├─ story.md
│  ├─ visual.md
│  ├─ platform.md
│  └─ review.json           自检汇总（verdict / 分数 / issues / regen_shots）
├─ 50-publish/
│  ├─ publish.json
│  └─ publish.md            发布包（标题/封面/文案/话题/清单）
└─ 99-summary.json          一次 run 的总摘要（脚本或 producer 产出）
```

`runId` 格式：`<yyyyMMdd-HHmm>-<slug>`，例如 `20261215-1540-night-store`。

## 4. 工件 schema（字段冻结）

### 4.1 `00-brief.json`

```json
{
  "runId": "20261215-1540-night-store",
  "title": "夜班便利店的最后一单",
  "topic": "悬疑反转 / 都市孤独",
  "logline_hint": "夜班店员发现每天凌晨三点来买同一种关东煮的客人，其实早已不在人世",
  "duration_sec": 60,
  "aspect": "9:16",
  "platform": "douyin",
  "language": "zh",
  "style": "写实电影感，冷色调，手持微晃",
  "audience": "18-30 岁短视频用户",
  "budget_cny": 30,
  "dry_run": true,
  "allow_regenerate": 2
}
```

### 4.2 `10-script.json`

```json
{
  "logline": "一句高概念",
  "synopsis": "200 字内梗概",
  "genre": "悬疑",
  "tone": "冷静克制",
  "characters": [
    { "name": "阿哲", "want": "熬到下班", "need": "承认自己也在等一个人", "arc": "从麻木到松动" }
  ],
  "scenes": [
    {
      "scene_id": "S1",
      "location": "便利店夜班柜台",
      "time": "凌晨 2:58",
      "goal": "阿哲想安静下班",
      "conflict": "那个客人又来了",
      "value_shift": "安全感 → 不安",
      "est_sec": 20,
      "beats": ["关东煮冒气", "推门铃响", "客人开口只买一串"],
      "dialogue": [{ "speaker": "客人", "line": "老样子。" }]
    }
  ],
  "screenwriter_notes": "山音/编剧自检要点，短"
}
```

要求：至少 3 个场景；`sum(est_sec)` 与 brief 的 `duration_sec` 偏差 ≤ 15%；台词必须是口语、可拍。

### 4.3 `20-shots/scene-<sceneId>.json`

```json
{
  "scene_id": "S1",
  "shots": [
    {
      "shot_id": "S1-01",
      "order": 1,
      "duration_sec": 5,
      "shot_size": "中景",
      "camera": "缓慢推近",
      "prompt_zh": "中文画面提示词，只写能拍到的内容",
      "prompt_en": "English prompt for video model, cinematic, 9:16",
      "negative_prompt": "文字水印, 畸形手指, 廉价滤镜",
      "first_frame": {
        "required": true,
        "prompt": "首帧画面提示词"
      },
      "last_frame": { "required": false, "prompt": "" },
      "dialogue": "老样子。",
      "sfx": "门铃、冰柜嗡鸣",
      "bgm_mood": "低频悬疑氛围",
      "model_hint": "primary",
      "est_cost_cny": 0.9
    }
  ]
}
```

硬约束：单镜 `duration_sec ≤ 8`；每场景镜头数 ≥ 2；`prompt_zh` 不含心理描写；`est_cost_cny` 按 registry 的单价估算。

### 4.4 `30-assets/manifest.json`

```json
{
  "run_id": "20261215-1540-night-store",
  "dry_run": true,
  "shots": [
    {
      "shot_id": "S1-01",
      "status": "mock",
      "model": "minimax-hailuo-2.3",
      "resolution": "720p",
      "attempts": 1,
      "cost_cny": 0.0,
      "output_path": "runs/<runId>/30-assets/S1-01.mp4",
      "prompt_used": "...",
      "command": "npx ... 可选，真实调用时填"
    }
  ],
  "total_cost_cny": 0.0
}
```

`status` 只能是 `ok | mock | failed`。dry_run 全为 `mock` 且 `cost_cny: 0`。

### 4.5 `40-review/review.json`

```json
{
  "verdict": "pass",
  "scores": { "story": 8, "visual": 8, "compliance": 9, "publish_ready": 8 },
  "blocking": [],
  "issues": [
    { "shot_id": "S2-03", "severity": "medium", "issue": "人物服装前后不一致", "fix": "加参考图或改提示词" }
  ],
  "regen_shots": []
}
```

`verdict` 只有 `pass | revise`。有任一 `severity: high` 或 `scores.* < 6` 时必须 `revise`。

### 4.6 `50-publish/publish.json`

```json
{
  "platform": "douyin",
  "title_options": ["凌晨三点，他每天都来买同一串关东煮"],
  "description": "80 字内发布文案",
  "hashtags": ["#悬疑短剧", "#都市怪谈"],
  "cover": { "prompt": "封面提示词", "text": "封面大字" },
  "best_time": "20:00-22:00",
  "duration_sec": 60,
  "checklist": [
    { "item": "竖屏 9:16", "ok": true },
    { "item": "开头 3 秒有钩子", "ok": true },
    { "item": "字幕与配音对齐", "ok": true },
    { "item": "无违规词/无版权音乐", "ok": true }
  ],
  "status": "ready"
}
```

### 4.7 `run.json`

```json
{
  "run_id": "...",
  "mode": "workflow",
  "dry_run": true,
  "stages": [
    { "id": "S1_script", "status": "done", "agent": "screenwriter", "artifact": "10-script.json" }
  ],
  "budget": { "cap_cny": 30, "spent_cny": 0 },
  "gate": { "G4_review": "pass" }
}
```

阶段 id 固定：`G0_brief, S1_script, S2_storyboard, S3_assets, S4_review, S5_publish`。
`stages[].status` 枚举固定：`pending | running | done | failed | skipped`（`skipped` = 预算熔断或上游失败跳过的镜头/阶段，不算失败，但对应门禁降级并需人工确认）。

## 5. 阶段与门禁

| 阶段 | 执行者 | 并行度 | 产出 | 门禁 |
|---|---|---|---|---|
| G0 brief | producer/Lead | 1 | `00-brief.json` | 字段齐全、时长 15-180s |
| S1 剧本 | screenwriter（加载 `deepwhite-screenwriting-v1`） | 1 | `10-script.json` + `.md` | ≥3 场；总时长偏差 ≤15%；台词口语化 |
| S2 分镜/提示词 | storyboard × 场景数 | ≤6 | `20-shots/scene-*.json` | 每场 ≥2 镜；单镜 ≤8s；提示词可拍 |
| S3 素材 | asset-director × 镜头数 | ≤6 | `30-assets/manifest.json` | 所有镜头 `ok/mock`；成本 ≤ 预算 80% |
| S4 自检 | qc-story / qc-visual / qc-platform 并行 + 汇总 | 3+1 | `40-review/*` | `verdict: pass`，无 high issue |
| S5 发布 | publisher | 1 | `50-publish/*` | checklist 全 ok；标题 ≤20 字（可选） |

失败策略：S3 单镜失败最多重试 `allow_regenerate`（默认 2）次；S4 判 `revise` 时只把 `regen_shots` 回灌 S3，不重跑全链路。

## 6. 预算与模型策略

- 默认单价（registry 为准，此处为占位）：草稿 720p ≈ ¥0.8/5s，成片 1080p ≈ ¥2.0/5s。
- 60s 成片 ≈ 12 镜：按 registry 实价，全片 cheap 草稿 720p ≈ ¥12，全片 2K 成片 ≈ ¥48；默认预算 **¥60**（见 §9 决策记录）可覆盖「cheap 草稿全片 + 9 镜 2K 重出」，熔断线 ¥48。
- 硬规则：**先低成本草稿全片过自检，再只对通过镜头出 1080p**；`spent_cny > 0.8 * cap` 时停止新生成，进入人工确认。
- 模型选择：`primary`（registry 首选）用于人物/情绪镜头；`cheap`（registry 备选）用于空镜/转场。
- **单价口径**：真实单价以 `config/skills-registry.json` 为准（primary 草稿 ¥2.5/5s、成片 ¥4.0/5s；cheap 草稿 ¥1.0/5s、成片 ¥2.4/5s）。上面 0.8/2.0 只是占位示例，不得据此判断预算充足。两段式必须 **cheap-first**：草稿全片走 cheap/H3-Lite，成片只对 S4 通过的镜头出 2K/1080P。

## 7. Agent 角色（team/roles/）

| 文件 | 角色 | 职责 | 写作用域 |
|---|---|---|---|
| `producer.md` | 制片统筹 | 建 run、跑门禁、记预算、汇总 `run.json` | `runs/<runId>/run.json`, `99-summary.json` |
| `screenwriter.md` | 编剧 | 用 deepwhite skill 出剧本 | `10-script.*` |
| `storyboard.md` | 分镜/提示词 | 场景→镜头→提示词/首尾帧/成本 | `20-shots/scene-*.json` |
| `asset-director.md` | 素材生成 | 调视频 skill（或 dry_run 出命令） | `30-assets/*` |
| `qc-reviewer.md` | 内容自检 | 故事/画面/平台三维审查 | `40-review/*` |
| `publisher.md` | 发行 | 标题/封面/文案/清单 | `50-publish/*` |

角色提示词要求：中文、可直接复制进 `spawn_teammate.prompt`；包含输入文件、输出文件、验收标准、禁止事项（不改别人的文件、不虚构已生成的视频、不调用付费 API 除 dry_run=false）。

## 8. 两种编排接口

### 8.1 Workflow 模式（默认）

`pipeline/pipeline.workflow.js` 是 DSH `workflow` 工具的脚本体，约定：

- 入参 `args = { runId, briefPath, dryRun }`。
- 阶段顺序：S1 → (S2 按场景 `parallel/pipeline`) → (S3 按镜头并行) → (S4 三审查并行 + 汇总) → S5。
- 脚本无文件系统权限，所有落盘由子 Agent 完成；脚本只负责拼 prompt、扇出、拿结构化结果、聚合。
- 返回：`{ runId, stages: [...], gate: {...}, artifacts: {...} }`。
- 任何环节失败返回该阶段 `failed`，不阻塞其它场景/镜头。

### 8.2 Agent Team 模式（生产/人工门禁）

`team/RUNBOOK.md` 给出：任务板建法（team_task_create）、角色 spawn 顺序、handoff 消息模板、门禁确认点、失败回滚。与 Workflow 模式共用同一套 `runs/<runId>/` 工件。

## 9. 决策记录（Lead 维护）

- **2026-12-15 16:20｜并行度 8 → 6**：实测 DSH `workflow` 引擎有全局子 Agent 上限 `active child limit = 8`，S3 按 8 路扇出直接报 `subagent limit reached`；`pipeline/config/defaults.json` 的 `parallel.assets` 固定为 6，给 producer/汇总留 2 个余量，S2 仍为 6、S4 为 3+1。第 5 节表格与 `pipeline/README`、`docs/02` 已同步；代码 clamp 上限同步为 6。
- **2026-12-15 15:52｜预算口径上调 ¥30 → ¥60**：依据 `docs/01-video-skill-selection.md`，MiniMax-H3 默认档 768P 跑满 60s 草稿恰为 ¥30，会吃穿原预算；上调后覆盖「H3-Lite 草稿全片 ¥15.6 + 抽检/重出 4 镜 2K ¥16 ≈ ¥31.6」并留 20% 熔断余量。`pipeline/config/defaults.json` 与 `briefs/demo-001.brief.json` 已同步；契约第 6 节金额以本条为准。
- **2026-12-15 15:52｜草稿档写死 `MiniMax-H3-Lite`**（如技能支持显式指定；否则按 H3 768P 计），成片仅对 S4 通过的镜头出 2K/1080P。

## 10. 验收标准（qa 按此打分）

1. 选型报告能回答「哪个 skill 最省钱且质量最好」，有可核对的数据来源与不确定性说明，有首选 + 备选 + 停用条件。✅/❌
2. `config/skills-registry.json` 字段能被 pipeline 直接读取。
3. 工作流设计覆盖四阶段、并行点、门禁、失败重跑、预算，且有 Agent 数量/耗时估算。
4. `pipeline.workflow.js` 语法正确（`node --check` 通过），结构含并行扇出，无硬编码密钥。
5. `scaffold-run.mjs` / `validate-run.mjs` 能真实执行：scaffold 生成合法骨架；validate 对 demo run 输出 `PASS`（或明确指出缺失字段）。
6. `runs/demo-001/` 各工件齐全、schema 合规、时长与预算自洽。
7. 角色提示词可直接使用，包含输出路径与禁止事项。

---

## 11. 工作台工件（60-workbench/ + versions/）

> 2026-12-16 追加。协议正文见 `references/workbench.md`；本节只冻结两件事：工作台写哪些文件、以及**它能不能碰流水线工件**。
> 工作台是本地零依赖 Node 服务 + 单页 UI（默认端口 **7777**，**3 秒轮询**），只监听 `127.0.0.1`。

### 11.1 目录与文件

```text
runs/<runId>/
├─ 60-workbench/
│  ├─ session.json      { opened_at, port, last_seen_at }        # 工作台打开记录
│  ├─ queue.json        { updated_at, actions: Action[] }        # 待执行动作队列
│  ├─ proposals.json    { updated_at, items: Proposal[] }        # AI 优化提案（需人工复核）
│  ├─ history.jsonl     追加式事件流，一行一条（提交/领取/完成/驳回）
│  └─ watch.json        { polling: true, interval_ms: 3000 }     # UI 轮询配置（可选）
└─ versions/<versionId>/         执行前工件快照（actions.mjs snapshot 生成）
```

`session.json` / `watch.json` 是可选的运行记录；`queue.json` / `proposals.json` / `history.jsonl` 缺一个都视为工作台未初始化（工作台首次写入时创建）。

### 11.2 Action（队列项，字段冻结）

```json
{
  "id": "act-20261216-0930-001",
  "kind": "human_suggestion | ai_review_request | proposal_decision | regen_request | publish_request",
  "created_at": "2026-12-16T09:30:00+08:00",
  "created_by": "human | ai",
  "status": "pending | claimed | done | failed | rejected",
  "target": { "scope": "run | shot | scene | stage", "shot_id": "S3-02", "scene_id": "S3", "stage": "S4_review" },
  "message": "人话建议（一句可执行的指令，不写「优化一下」这种空话）",
  "proposal_id": "prop-0001",
  "decision": "approve | reject",
  "claimed_at": null,
  "agent": null,
  "done_at": null,
  "note": null,
  "result": { "artifacts": ["30-assets/shot-S3-02.json"], "review_verdict": "pass", "version": "v-20261216-0940" }
}
```

| 字段 | 枚举（冻结） |
|---|---|
| `kind` | `human_suggestion` / `ai_review_request` / `proposal_decision` / `regen_request` / `publish_request` |
| `status` | `pending` / `claimed` / `done` / `failed` / `rejected` |
| `created_by` | `human` / `ai` |
| `target.scope` | `run` / `shot` / `scene` / `stage` |
| `decision` | `approve` / `reject`（仅 `proposal_decision` 使用） |

流转：`pending` →（Agent `claim`）→ `claimed` →（执行完）`done` 或 `failed`；`rejected` 仅用于「已入队后被撤回」的 Action——被驳回的 Proposal 只归档、不进队列。

### 11.3 Proposal（AI 自主检查产物，必须人工复核）

```json
{
  "id": "prop-0001",
  "created_at": "2026-12-16T09:25:00+08:00",
  "created_by": "ai",
  "shot_id": "S2-01",
  "scope": "shot",
  "title": "门区布景统一为玻璃门+门铃绳",
  "diagnosis": "诊断：分镜写塑料门帘、其余镜头是玻璃门，同扇门剪起来会穿帮",
  "action": "regen_shot | rewrite_script | fix_prompt | reorder_shots | publish_fix",
  "patch": {
    "prompt_replace": [{ "from": "塑料门帘", "to": "玻璃门 + 门铃绳" }],
    "prompt_add": "negative_prompt: 塑料门帘, 条状门帘",
    "script_edit": null,
    "notes": "只改 S2-01 的分镜/出片提示词，不动剧情"
  },
  "expected_gain": "visual 5→6，消除穿帮",
  "cost_cny": 0.0,
  "risk": "low | medium | high",
  "status": "proposed | approved | rejected | applied",
  "decided_at": null,
  "decision_note": null,
  "applied_at": null,
  "result": null
}
```

| 字段 | 枚举（冻结） |
|---|---|
| `action` | `regen_shot` / `rewrite_script` / `fix_prompt` / `reorder_shots` / `publish_fix` |
| `status` | `proposed` / `approved` / `rejected` / `applied` |
| `risk` | `low` / `medium` / `high` |

规则：`status=proposed` 时只能由**人**裁决；`approve` 同时生成一条 `kind=proposal_decision, decision=approve` 的 Action 入队；`reject` 只归档，不进队列。AI 只能写提案，不能自己 `approve`。

### 11.4 与 §4 流水线工件的关系（边界裁决）

1. **只写、不参与判定**：工作台与 `actions.mjs` 只写 `60-workbench/` 与 `versions/`；它们读取 §4 工件只用于展示。**G1–G5 门禁仍只认 §4 工件**，不得拿 Action/Proposal 当门禁证据。
2. **`validate-run.mjs` 不校验**：不检查 `60-workbench/` 与 `versions/`——缺它们不算 run 不完整，有它们也不影响 `PASS/FAIL`。
3. **工作台不得直接改流水线工件（裁决）**：**禁止**直接写 `10-script.*` / `20-shots/*` / `30-assets/*` / `40-review/*` / `50-publish/*`。一切修改必须由 Agent 走 repair 流程执行——镜头级 `workflows/repair2.workflow.js`、剧本级 `workflows/repair.workflow.js`——并在执行前 `actions.mjs snapshot`、执行后 `done --note --result` 留痕，保证可审计、可回滚。
4. **不新增 checkstop**：二次优化发生在 **CS2** 窗口内，轮数仍受 `allow_regenerate` / `max_review_rounds` 约束；发布仍只走 **CS3** 人工确认，工作台不做上传。
5. **状态回写**：成功 `done`（写 `note` / `result` / `version`），失败 `fail`（写 `note`）；工作台 3 秒轮询后自动反映，不要求 Agent 额外通知。
