# DeepWrite 制片台（内部实现仍叫 workbench）协议 · v2

> 本文件定义 autoflow-ai-deepwrite-video 的**本地制片台**：一个零依赖 Node 服务 + 单页 Web UI，用来在桌面端 Agent 应用里「看任务明细与进度、预览视频、看定版资产与分片链、做二次优化、核对双平台发布包」。
> 它不改动流水线工件，只读写 `runs/<runId>/60-workbench/`，所有执行仍由 Agent（或 CLI）完成。

## 0. v2 变更（对 v1 的增量）

| 项 | v1 | v2 |
|---|---|---|
| 阶段 | 6 阶段（G0/S1…S5） | **8 阶段** `G0_brief → S1_script → S2_bible → S3_storyboard → S4_assets → S5_assembly → S6_review → S7_publish`，步进器按 `run.json.stages` 动态渲染 |
| 新增只读工件 | — | `15-bible/`（建模定型）、`25-segments/`（分片计划）、`35-edit/`（EDL+字幕）、`35-master/`（母版）、`50-publish/{douyin,hongguo}.json` |
| 新页签 | — | **定版资产**、**分片**、**发布（抖音/红果双卡）** |
| 分镜页 | 按镜头平铺 | **按片段分组**，段内用箭头表示首尾帧链（`chain.links`） |
| 二次优化返工 | 镜头级 / 剧本级 | 增加 **定版返工**（改 bible → G2 重锁 → 下游片段作废重出） |
| 队列/CLI/安全边界 | v1 不变 | **不变**（仍是 `60-workbench/` + `versions/` 唯一写入面） |

> 兼容：v1 旧 run（如 `examples/demo-run`）在制片台里照常可看，只是没有 `15-bible/`、`25-segments/` 等目录，对应页签显示「—」并标注「v1 批次」。

## 1. 为什么是本地 Web 服务

| 诉求 | 做法 |
|---|---|
| 在 DSH / WorkBuddy 应用内打开 | 应用内浏览器侧栏 / 内置 webview 打开 `http://127.0.0.1:<port>`（DSH 有 browser 侧栏；WorkBuddy 用其内置浏览器） |
| 不依赖第三方依赖 | 纯 Node 22 标准库 + 原生 HTML/CSS/JS，零 npm 依赖 |
| 看进度 | 轮询磁盘上的 `run.json` / `manifest.json` / `review.json`，3 秒刷新 |
| 看定版资产 | 读 `15-bible/bible.json` + 角色三视图 / 场景板 / 道具图 / 风格帧（`/files/` 直出图片），并显示 `status:"locked"` 与 `anchors.md` 摘要 |
| 看分片链 | 读 `25-segments/*.json` + `30-assets/segments/*.json`，按片段展示「镜号链 + 首尾帧 + chain_ok + 时长/成本」 |
| 预览视频 | `GET /files/<runId>/30-assets/<shot>.mp4`，服务端支持 HTTP Range（可拖动进度条）；没有真实 mp4 时展示「dry_run 未生成 + 生成命令」 |
| 看双平台发布 | 读 `50-publish/douyin.json` 与 `50-publish/hongguo.json`，两张平台卡各自 checklist + 红果剧集信息 |
| 二次优化 | 制片台把人的建议 / AI 建议写进队列，Agent 用 `scripts/actions.mjs` 领取并执行，执行结果回写后制片台自动刷新 |
| 可追溯/可回滚 | 每次执行前 `actions.mjs snapshot` 把关键工件快照到 `runs/<runId>/versions/<versionId>/` |

## 2. 启动

```powershell
# 在项目根（含 runs/ 的目录）执行；脚本在技能包内
node "<assetRoot>\scripts\workbench.mjs" --root . --port 7777 --open
# 打开 http://127.0.0.1:7777
```

参数：`--root` 项目根（默认 cwd）、`--port` 端口（默认 7777，占用则报错）、`--open` 自动打开系统浏览器、`--include-examples` 额外扫描 `<root>/examples/*`（示例批次，**只读**；默认不扫，避免把样例当成真实进度）。
在 Agent 会话里可以直接说：「**打开制片台**」，Agent 负责起服务并把地址给你。

## 2.1 数据真实性（硬规则，v2 不变）

- 制片台展示的所有阶段、门禁、分数、镜头、片段、成本、队列都来自磁盘工件（`run.json` / `20-shots.json` / `25-segments*.json` / `manifest.json` / `review.json` / `50-publish/douyin.json` / `50-publish/hongguo.json` / `60-workbench/*`），每 3 秒重新读取；**不缓存成功态、不补默认值、不造样例数据**。
- 字段缺失时显示「—」，不显示 0 或编造值；阶段/门禁列表从 `run.json` 动态派生（v2 run 是 8 阶段 7 门禁，v1 run 是 6 阶段 5 门禁，**不强行补齐**）。
- `examples/` 下的样例批次只读（写接口返回 409），并在 UI 明确标注「示例批次（只读）」；真实批次标注「真实批次」并显示读取时间。
- 默认只扫描 `<root>/runs/*`；要看样例必须显式加 `--include-examples`。
- `pipeline_version` 缺省按 v1 展示，`"2.0"` 才显示定版/分片/双平台页签的完整形态；对 v1 批次这三页显示「v1 批次无此工件」。

## 3. 工件与队列（写盘协议，v2 不变）

```
runs/<runId>/60-workbench/
├─ session.json      { opened_at, port, last_seen_at }        # 制片台打开记录
├─ queue.json        { updated_at, actions: Action[] }        # 待执行动作队列（人建议 / AI 请求 / 提案决策）
├─ proposals.json    { updated_at, items: Proposal[] }        # AI 优化提案（需人工复核）
├─ history.jsonl     # 追加式事件流（提交/领取/完成/驳回，一行一条）
└─ watch.json        { polling: true, interval_ms: 3000 }     # UI 轮询配置（可选）
```

### 3.1 Action

```json
{
  "id": "act-20261216-0930-001",
  "kind": "human_suggestion | ai_review_request | proposal_decision | regen_request | publish_request",
  "created_at": "2026-12-16T09:30:00+08:00",
  "created_by": "human | ai",
  "status": "pending | claimed | done | failed | rejected",
  "target": { "scope": "run | bible | segment | shot | scene | stage", "shot_id": "S3-02", "segment_id": "seg-S3", "scene_id": "S3", "stage": "S6_review" },
  "message": "人话建议，例如：S3-02 阿哲的年龄锚点要和 S1 一致，重出时锁 25 岁短袖换成长袖",
  "proposal_id": "prop-0001",
  "decision": "approve | reject",
  "claimed_at": null,
  "agent": null,
  "done_at": null,
  "note": null,
  "result": { "artifacts": ["30-assets/shot-S3-02.json"], "review_verdict": "pass", "version": "v-20261216-0940" }
}
```

v2 说明：`target.scope` 增加 `bible`（定版资产）与 `segment`（片段）两级——人在定版卡上提的修改进 `bible`，在片段卡上提的进 `segment`。

### 3.2 Proposal（AI 自主检查 → 人工复核）

```json
{
  "id": "prop-0001",
  "created_at": "2026-12-16T09:25:00+08:00",
  "created_by": "ai",
  "scope": "bible | segment | shot | scene | publish",
  "shot_id": "S2-01",
  "segment_id": null,
  "title": "门区布景统一为玻璃门+门铃绳",
  "diagnosis": "分镜层写塑料门帘，其余镜头是玻璃门；同扇门剪起来会穿帮（visual 锚点不一致）",
  "action": "regen_shot | regen_segment | relock_bible | rewrite_script | fix_prompt | reorder_shots | publish_fix",
  "patch": {
    "prompt_replace": [{ "from": "塑料门帘", "to": "玻璃门 + 门铃绳" }],
    "prompt_add": "negative_prompt: 塑料门帘, 条状门帘",
    "bible_edit": null,
    "script_edit": null,
    "edl_edit": null,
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

规则（v2）：`status=proposed` 时只能由人决定；`approve` → 自动生成一条 `kind=proposal_decision, decision=approve` 的 Action；`reject` → 提案归档，不进队列。`action=relock_bible` 属于**定版返工**，必须重跑 G2 并把下游片段置为待重出（见 §6.1）。

### 3.3 v2 只读工件（制片台只读展示，不写入）

| 路径 | 制片台展示什么 |
|---|---|
| `15-bible/bible.json` | `version` / `status`（locked 或 draft）/ `locked_at` / `style`（tone/palette/lens/light/grain）/ `anchors` 摘要 |
| `15-bible/anchors.md` | 锚点串原文（角色/场景/道具/negative），不解析成分数 |
| `15-bible/characters/<id>.json` | 角色卡：`refs.front/side/three_quarter/expression` 四张图 + `prompt_zh` / `negative` / `status` |
| `15-bible/scenes/<id>.json` | 场景板：`layout` / `props` / `plate`（提示词 + 参考图） |
| `15-bible/props/<id>.json`、`style-frames/<n>.json` | 道具与风格帧缩略图 + 提示词 |
| `25-segments/<segmentId>.json` | 片段卡：`shots[]` / `duration` / `chain.first_frame` / `chain.links[]` / `refs` / `est_cost` |
| `30-assets/segments/<segId>.json` | 片段产出记录：`chain_ok` / `cost` / 每镜状态 |
| `35-edit/edl.json` | 时间线：`fps` / `resolution` / `timeline[]` / `total_duration`（组装是否完成） |
| `35-edit/subtitles.srt` | 字幕是否已产出（只统计行数/首末时间码，不渲染样式） |
| `35-master/master.json` | 母版：分辨率/画幅/时长/响度 + `platforms.douyin` / `platforms.hongguo` 两套规格 |
| `50-publish/douyin.json`、`hongguo.json` | 平台卡：`status` + `checklist[]`（红果另显示剧集信息：剧名/集数/本集序号/简介/封面/角色表/题材） |

**只读**：制片台不提供任何写 `15-bible/` / `25-segments/` / `35-*` / `50-publish/` 的接口；要改只能让 Agent 走 repair（见 §6）。

## 4. HTTP API（服务端实现，JSON）

| 方法 | 路径 | 作用 |
|---|---|---|
| GET | `/` | 制片台 UI |
| GET | `/app.js`、`/styles.css` | 静态资源 |
| GET | `/api/runs` | 全部 run 摘要（runId/title/verdict/ok/dry_run/pipeline_version/duration_sec/shots/segments/stages_done/budget/updated_at） |
| GET | `/api/runs/:id` | 一次 run 的全量视图：brief / run / script / shots / **segments** / manifest / **bible** / **edl** / **master** / review / **publish（douyin+hongguo）** / workbench / files |
| GET | `/api/runs/:id/queue` | Action 列表（可按 `?status=`） |
| POST | `/api/runs/:id/feedback` | body `{target, message, created_by}` → 新建 `human_suggestion` Action（status=pending） |
| POST | `/api/runs/:id/ai-review` | body `{target, message}` → 新建 `ai_review_request` Action（Agent 收到后产出 Proposal） |
| POST | `/api/runs/:id/proposals` | body `{items:[Proposal]}` → 批量写入提案（Agent 调用，created_by=ai） |
| POST | `/api/runs/:id/proposals/:pid/decision` | body `{decision: approve 或 reject, note}` → 更新提案；approve 同时入队 Action |
| POST | `/api/runs/:id/queue/:aid/claim` | Agent 领取（status=pending→claimed） |
| POST | `/api/runs/:id/queue/:aid/done` | body `{note, result}` → done |
| POST | `/api/runs/:id/queue/:aid/fail` | body `{note}` → failed |
| GET | `/api/runs/:id/events` | history.jsonl 最近 200 条 |
| GET | `/files/:id/<相对路径>` | 工件静态文件（支持 Range；仅允许 `runs/<id>/` 下）。v2 额外用于 `15-bible/**/*.png\|jpg`（定版图）、`30-assets/*.mp4`（片段视频） |

所有写接口先做「路径白名单 + JSON 解析失败 400」，不做鉴权（仅监听 `127.0.0.1`）。v2 不新增写接口：**定版/分片/组装/双平台包一律由 Agent 落盘，制片台只读**。

## 5. CLI（Agent 侧，零依赖）

```powershell
node "<assetRoot>\scripts\actions.mjs" list     --run <runId> [--status pending] [--root .]
node "<assetRoot>\scripts\actions.mjs" claim    <actionId> --run <runId> --agent <角色名>
node "<assetRoot>\scripts\actions.mjs" snapshot --run <runId> [--tag before-fix]   # 执行前快照
node "<assetRoot>\scripts\actions.mjs" done     <actionId> --run <runId> --note "..." [--result result.json]
node "<assetRoot>\scripts\actions.mjs" fail     <actionId> --run <runId> --note "..."
node "<assetRoot>\scripts\actions.mjs" propose  --run <runId> --file proposals.json  # 批量写提案
node "<assetRoot>\scripts\actions.mjs" proposals --run <runId> [--status proposed]
```

`list` 默认只显示 `pending`，输出「人类可读 + 一行 JSON」，方便 Agent 直接消费。

## 6. Agent 闭环（v2）

```
用户在制片台点「提交建议」或「让 AI 检查」
        │
        ▼
queue.json 出现 pending Action（target.scope 可能是 bible / segment / shot / scene / publish）
        │  Agent 执行：actions.mjs list --run <id>
        ▼
claim → snapshot → 判断返工层级：
        · 剧本级   → workflows/repair.workflow.js
        · 定版级   → 重写 15-bible/** → 重锁 bible（G2）→ 下游片段全部标待重出
        · 片段/镜头级 → workflows/repair2.workflow.js（按 segment / regen_shots）
        ▼
重出片段 / 重锁定版 / 改 10-script → 重合并 25-segments.json + manifest → 重跑 S6 → actions.mjs done（回写 note+result+version）
        ▼
制片台轮询自动刷新：定版卡锁定态、片段换新、分数变化、队列显示 done
```

### 6.1 定版返工（v2 新增，最贵的返工）

定版是**全片唯一事实源**：`bible.status="locked"` 后，任何角色的脸/服装/年龄、场景陈设、道具、风格帧都以 bible 为准。

- 改 bible 必须走 `relock_bible`：改 `15-bible/**` → 更新 `anchors.md` → `bible.version` 递增 → `locked_at` 刷新 → 重跑 G2。
- 锁版本一变，所有引用旧版本的 `25-segments/*.json` 的 `refs` 视为过期：制片台把相关片段标「待重出」，Agent 只重出这些片段（不重跑全片）。
- **禁止**直接改 `20-shots/` 的 `refs` 绕过 bible——那样分镜层与出片层会变成两套锚点（v1 demo 的真实教训）。

**AI 自主检查流程**：人在制片台点「让 AI 检查本轮」→ `ai_review_request` → Agent 读 `40-review/review.json` + `30-assets/manifest.json` + `25-segments*.json`（有定版问题再读 `15-bible/`），产出 3–8 条 Proposal（每条含诊断/改法/预期收益/成本/风险 + `action` 层级）→ `actions.mjs propose` → 制片台「优化建议」页签逐条 **通过/驳回** → 通过项自动入队 → Agent 执行 → `applied`。

## 7. UI 信息架构（单页，v2）

```
┌ 顶栏：技能名 · run 选择器 · pipeline_version 徽章 · verdict 徽章 · dry_run/预算/时长 · 刷新时间 ┐
├ 左栏：run 列表（状态点）/ 阶段步进器（G0→S7 八段 + 门禁结果；v1 批次自动退化为 6 段）          │
├ 主区 Tab：概览 · 定版资产 · 分镜与分片 · 自检 · 优化建议 · 发布 · 活动日志                      │
│  概览：logline / 人物 / 场景 / 预算水位 / 门禁表（G1–G7）                                       │
│  定版资产：bible 锁定态（version/locked_at）+ 角色卡（三视图/表情四图 + 锚点串 + negative）      │
│           + 场景板 + 道具 + 风格帧 + anchors.md 摘要；未锁定时顶部红条「未定版，不可进 S3」        │
│  分镜与分片：按片段分组；片段头显示 segment_id/时长/成本/chain_ok；段内镜头卡 + 首尾帧箭头       │
│            （箭头 = chain.links 的 from→to），每镜状态/成本/prompt 摘要 + <video> 或 dry_run 占位 │
│  自检：四分数条 + issues 表（severity 过滤）+ regen_shots + 「让 AI 检查」                        │
│  优化建议：Proposal 卡（诊断/层级/改法/预期/成本/风险 + 通过/驳回 + 状态）                        │
│  发布：抖音卡（标题/文案/话题/封面/checklist）+ 红果卡（剧集信息/单集信息/checklist）双列         │
│        + 母版规格（35-master）与 EDL 总时长；缺包显示「S7 未执行」                                │
│  活动日志：Action 时间线（pending/claimed/done/failed）+ 「复制给 Agent 的指令」                  │
└ 底栏：健康检查（server 版本、runs 数、最后事件）                                                  ┘
```

交互：3 秒轮询；所有写操作即时 POST 并刷新；接口失败在右下角 toast；空 run 显示引导文案。
v2 只读页签（定版/分片/发布）不提供写按钮，只提供「复制给 Agent 的指令」（如「按 §6.1 重锁定版并重出 seg-S3」）。

## 8. 安全边界

- 只监听 `127.0.0.1`；静态文件只允许 `runs/` 下的路径（防目录穿越）。
- 写接口只写 `60-workbench/` 与 `versions/`，不直接改剧本/分镜/定版/素材/发布包；真正的工件修改由 Agent 的 repair 流程完成（可审计）。
- `examples/` 示例批次一律只读（写接口 409），不允许在制片台里给样例造队列/提案。
- 不做自动上传发布；抖音/红果发布包仍由人确认后手动上传。
- 视频与图片预览只读本地文件，不做转码；mp4 / 定版图未生成时明确标注「dry_run 占位」。
- 不显示任何未落盘的能力（如自动生成 LoRA、自助训练模型、平台自动投稿）——没有实现就不出现在界面上。
