# DeepWrite 制片台（内部实现仍叫 workbench）协议 · v1

> 本文件定义 autoflow-ai-deepwrite-video 的**本地制片台**：一个零依赖 Node 服务 + 单页 Web UI，用来在桌面端 Agent 应用里「看任务明细与进度、预览视频、做二次优化」。
> 它不改动流水线工件，只读写 `runs/<runId>/60-workbench/`，所有执行仍由 Agent（或 CLI）完成。

## 1. 为什么是本地 Web 服务

| 诉求 | 做法 |
|---|---|
| 在 DSH / WorkBuddy 应用内打开 | 应用内浏览器侧栏 / 内置 webview 打开 `http://127.0.0.1:<port>`（DSH 有 browser 侧栏；WorkBuddy 用其内置浏览器） |
| 不依赖第三方依赖 | 纯 Node 22 标准库 + 原生 HTML/CSS/JS，零 npm 依赖 |
| 看进度 | 轮询磁盘上的 `run.json` / `manifest.json` / `review.json`，3 秒刷新 |
| 预览视频 | `GET /files/<runId>/30-assets/<shot>.mp4`，服务端支持 HTTP Range（可拖动进度条）；没有真实 mp4 时展示「dry_run 未生成 + 生成命令」 |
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

## 2.1 数据真实性（硬规则）

- 制片台展示的所有阶段、门禁、分数、镜头、成本、队列都来自磁盘工件（`run.json` / `20-shots.json` / `manifest.json` / `review.json` / `publish.json` / `60-workbench/*`），每 3 秒重新读取；**不缓存成功态、不补默认值、不造样例数据**。
- 字段缺失时显示「—」，不显示 0 或编造值；阶段/门禁列表从 `run.json` 动态派生。
- `examples/` 下的样例批次只读（写接口返回 409），并在 UI 明确标注「示例批次（只读）」；真实批次标注「真实批次」并显示读取时间。
- 默认只扫描 `<root>/runs/*`；要看样例必须显式加 `--include-examples`。

## 3. 工件与队列（写盘协议）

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
  "target": { "scope": "run | shot | scene | stage", "shot_id": "S3-02", "scene_id": "S3", "stage": "S4_review" },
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

### 3.2 Proposal（AI 自主检查 → 人工复核）

```json
{
  "id": "prop-0001",
  "created_at": "2026-12-16T09:25:00+08:00",
  "created_by": "ai",
  "shot_id": "S2-01",
  "scope": "shot",
  "title": "门区布景统一为玻璃门+门铃绳",
  "diagnosis": "分镜层写塑料门帘，其余镜头是玻璃门；同扇门剪起来会穿帮（visual B6 同镜两条 medium）",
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

规则：`status=proposed` 时只能由人决定；`approve` → 自动生成一条 `kind=proposal_decision, decision=approve` 的 Action；`reject` → 提案归档，不进队列。

## 4. HTTP API（服务端实现，JSON）

| 方法 | 路径 | 作用 |
|---|---|---|
| GET | `/` | 制片台 UI |
| GET | `/app.js`、`/styles.css` | 静态资源 |
| GET | `/api/runs` | 全部 run 摘要（runId/title/verdict/ok/dry_run/duration_sec/shots/stages_done/budget/updated_at） |
| GET | `/api/runs/:id` | 一次 run 的全量视图（brief/run/script/shots/manifest/review/publish/workbench/files） |
| GET | `/api/runs/:id/queue` | Action 列表（可按 `?status=`） |
| POST | `/api/runs/:id/feedback` | body `{target, message, created_by}` → 新建 `human_suggestion` Action（status=pending） |
| POST | `/api/runs/:id/ai-review` | body `{target, message}` → 新建 `ai_review_request` Action（Agent 收到后产出 Proposal） |
| POST | `/api/runs/:id/proposals` | body `{items:[Proposal]}` → 批量写入提案（Agent 调用，created_by=ai） |
| POST | `/api/runs/:id/proposals/:pid/decision` | body `{decision:"approve"|"reject", note}` → 更新提案；approve 同时入队 Action |
| POST | `/api/runs/:id/queue/:aid/claim` | Agent 领取（status=pending→claimed） |
| POST | `/api/runs/:id/queue/:aid/done` | body `{note, result}` → done |
| POST | `/api/runs/:id/queue/:aid/fail` | body `{note}` → failed |
| GET | `/api/runs/:id/events` | history.jsonl 最近 200 条 |
| GET | `/files/:id/<相对路径>` | 工件静态文件（支持 Range，仅允许 `runs/<id>/` 下） |

所有写接口先做「路径白名单 + JSON 解析失败 400」，不做鉴权（仅监听 `127.0.0.1`）。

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

## 6. Agent 闭环（写进 SKILL.md §9.3）

```
用户在制片台点「提交建议」或「让 AI 检查」
        │
        ▼
queue.json 出现 pending Action
        │  Agent 执行：actions.mjs list --run <id>
        ▼
claim → snapshot → 判断修法（镜头级：workflows/repair2.workflow.js；剧本级：workflows/repair.workflow.js）
        ▼
重出 regen_shots / 改 10-script → 重合并 manifest → 重跑 S4 → actions.mjs done（回写 note+result+version）
        ▼
制片台轮询自动刷新：镜头换新、分数变化、队列显示 done
```

**AI 自主检查流程**：人在制片台点「让 AI 检查本轮」→ `ai_review_request` → Agent 读 `40-review/review.json` + `30-assets/manifest.json`，产出 3–8 条 Proposal（每条含诊断/改法/预期收益/成本/风险）→ `actions.mjs propose` → 制片台「优化建议」页签逐条 **通过/驳回** → 通过项自动入队 → Agent 执行 → `applied`。

## 7. UI 信息架构（单页）

```
┌ 顶栏：技能名 · run 选择器 · verdict 徽章 · dry_run/预算/时长 · 刷新时间 ┐
├ 左栏：run 列表（状态点）/ 阶段步进器（G0→S5 与 门禁 结果）            │
├ 主区 Tab：概览 · 分镜预览 · 自检 · 优化建议 · 发布包 · 活动日志        │
│  分镜预览：镜头卡（镜号/时长/景别/状态/成本）+ <video> 或 dry_run 占位  │
│  自检：四分数条 + issues 表（severity 过滤）+ regen_shots + 「让 AI 检查」│
│  优化建议：Proposal 卡（诊断/改法/预期/成本/风险 + 通过/驳回）          │
│  活动日志：Action 时间线（pending/claimed/done）+ 「复制给 Agent 的指令」│
└ 底栏：健康检查（server 版本、runs 数、最后事件）                        ┘
```

交互：3 秒轮询；所有写操作即时 POST 并刷新；接口失败在右下角 toast；空 run 显示引导文案。

## 8. 安全边界

- 只监听 `127.0.0.1`；静态文件只允许 `runs/` 下的路径（防目录穿越）。
- 写接口只写 `60-workbench/` 与 `versions/`，不直接改剧本/分镜/素材；真正的工件修改由 Agent 的 repair 流程完成（可审计）。
- `examples/` 示例批次一律只读（写接口 409），不允许在制片台里给样例造队列/提案。
- 不做自动上传发布；发布包仍由人确认。
- 视频预览只读本地文件，不做转码；mp4 未生成时明确标注「dry_run 占位」。
