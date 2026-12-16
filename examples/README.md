# examples/ · 真实样例（只读）

> **版本说明：`examples/demo-run/` 是 v1 管线（6 阶段）的历史样例，不是 v2 样例。**
> 2026-12-15 在开发环境跑出的公开批次 `20261215-1540-night-store`（主流水线 34 个 Agent + repair/repair2 两轮定向修复，3 场 / 14 镜 / 54s / `dry_run=true`，S4 第 4 轮仍判 `revise`），原样收录，用于展示**一次 run 的工件结构与字段形态**。
> **v2 样例（8 阶段 + `15-bible` 建模定型 + `25-segments` 分片 + `35-edit/35-master` 组装 + 抖音/红果双平台包）后续补充**；在新样例落盘前，不要把 v1 样例当成 v2 的参考实现。

## demo-run 里有什么（v1 · 6 阶段）

| 路径 | 内容 |
|---|---|
| `00-brief.json` / `run.json` | 输入 brief 与状态机（v1 是 6 阶段 / 5 门禁，**没有** `pipeline_version:"2.0"`） |
| `10-script.json` / `10-script.md` | 剧本层：logline / 人物 / scenes / beats / value_shift / dialogue |
| `20-shots/scene-S1..S3.json` | 分镜层：按场景拆分（每场 2+ 镜，单镜 ≤8s），无 `refs` 指回 bible（v1 没有定版层） |
| `20-shots.json` | 分镜层合并结果（`merge-shots` 产出，shot_id 平铺） |
| `30-assets/shot-*.json` | 出片层：每镜一个分片（dry_run 下 `status=mock`、`cost_cny=0`） |
| `30-assets/manifest.json` / `commands.md` | 素材汇总与逐镜可执行命令清单 |
| `40-review/*.md` + `review.json` | 三维自检（story / visual / platform）与汇总（本样例 `verdict=revise`） |
| `99-summary.json` | 终态摘要（含 `known_limits`） |

**v2 才有的目录，本样例里没有**：`15-bible/`（角色三视图/场景板/道具/风格帧/锚点串）、`25-segments/`（分片计划 + 首尾帧链）、`30-assets/segments/`、`35-edit/{edl.json,subtitles.srt}`、`35-master/master.json`、`50-publish/{douyin.json,hongguo.json}`。看样例时缺这些属正常，不是损坏。

**本样例只含流水线真实工件，不含制片台队列数据**：没有 `60-workbench/queue.json`、`proposals.json`、`history.jsonl`
等人为构造的演示文件。制片台里的「建议 / 优化建议 / 活动日志」必须由真实操作产生，示例批次不提供这些假数据。

## 制片台里怎么看这份样例（只读）

制片台默认只扫描 `<root>/runs/*`；要把本样例作为**只读示例批次**展示，需要显式开启：

```powershell
node "<assetRoot>\scripts\workbench.mjs" --root . --port 7777 --include-examples
```

- 示例批次带「示例批次（只读）」标记，所有写接口返回 409「示例批次只读」；
- UI 对示例批次隐藏「提建议 / 让 AI 检查本轮 / 通过驳回 / 复制 Agent 指令」等写操作；
- **定版资产 / 分片 / 发布**三个页签在 v1 批次上显示「v1 批次无此工件」，不会补空数据；
- 想在示例上做二次优化，请先把 `examples/demo-run/` 复制到 `<root>/runs/` 下（复制出的批次是真实可写批次）。

## 重要说明

- **本样例记录于开发环境，路径字段仅作参考**：`99-summary.json` 的 `artifacts`、`20-shots.json` 的 `merged_by`、`known_limits` 等字段里的路径是原开发机工作目录，不是本技能包内的相对路径，不影响包内脚本运行。
- 本样例是**历史快照，不要直接改它**去让校验通过；S4 判 `revise`（人设锚点不一致、`scores.visual=5`、`publish_ready=5`）是内容层未过门的真实记录，属于样例本身的一部分。
- 目录里没有 `50-publish/`：该次 run 在 S4 判 `revise` 后按设计停住，没有产出发布包（v2 的抖音/红果双包同样只在 G6 通过后产）。
- **v1 样例按 v1 规则校验**：`validate-run.mjs` 按 `pipeline_version` 分流，缺省按 v1（6 阶段 / 5 门禁），不会被强行按 v2 的 8 阶段 7 门禁去卡。

## 怎么用

```bash
# 只做一致性检查（不写文件）：应输出 OK（3 场 / 14 镜 / 54s）
node scripts/merge-shots.mjs examples/demo-run --check

# 校验这份样例：预期 FAIL 10 项 —— 缺 50-publish + verdict=revise 等内容门禁，不是路径错误
node scripts/validate-run.mjs examples/demo-run
```

> 以上命令在技能包根目录执行。想自己完整跑一遍 v2，请用 `node scripts/scaffold-run.mjs --brief briefs/demo-001.brief.json` 生成新的 run 目录（v2 骨架含 `15-bible/`、`25-segments/`、`35-edit/`、`35-master/`），不要覆盖 `examples/`。
