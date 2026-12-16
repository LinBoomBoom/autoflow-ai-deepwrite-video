# examples/demo-run · 真实 demo 产物样例（只读）

> 这是 2026-12-15 在**开发环境**跑出来的一份完整批次（`20261215-1540-night-store`：主流水线 34 个 Agent + repair/repair2 两轮定向修复，3 场 / 14 镜 / 54s / dry_run=true，S4 第 4 轮仍判 `revise`），原样收录，用于展示一次 run 的工件结构与字段形态。

## 目录里有什么

| 路径 | 内容 |
|---|---|
| `00-brief.json` / `run.json` | 本次输入（brief + runId）与状态机（stages / gate / budget） |
| `10-script.json` / `10-script.md` | 剧本层：logline / 人物 / scenes / beats / value_shift / dialogue |
| `20-shots/scene-S1..S3.json` | 分镜层：按场景分片（每场 2+ 镜，单镜 ≤8s） |
| `20-shots.json` | 分镜层合并结果（`merge-shots` 产出，shot_id 平铺） |
| `30-assets/shot-*.json` | 出片层：每镜一个分片（dry_run 下 `status=mock`、`cost_cny=0`） |
| `30-assets/manifest.json` / `commands.md` | 素材汇总与逐镜可执行命令清单 |
| `40-review/*.md` + `review.json` | 三维自检（story / visual / platform）与汇总（本样例 `verdict=revise`） |
| `99-summary.json` | 终态摘要（含 `known_limits`） |

**本样例只含流水线真实工件，不含制片台队列数据**：没有 `60-workbench/queue.json`、`proposals.json`、`history.jsonl`
等人为构造的演示文件。制片台里的「建议 / 优化建议 / 活动日志」必须由真实操作产生，示例批次不提供这些假数据。

## 制片台里怎么看这份样例（只读）

制片台默认只扫描 `<root>/runs/*`；要把本样例作为**只读示例批次**展示，需要显式开启：

```powershell
node "C:\Users\EDY\.dsh\skills\autoflow-ai-deepwrite-video\scripts\workbench.mjs" --root . --port 7777 --include-examples
```

- 示例批次带「示例批次（只读）」标记，所有写接口返回 409「示例批次只读」；
- UI 对示例批次隐藏「提建议 / 让 AI 检查本轮 / 通过驳回 / 复制 Agent 指令」等写操作；
- 想在示例上做二次优化，请先把 `examples/demo-run/` 复制到 `<root>/runs/` 下（复制出的批次是真实可写批次）。

## 重要说明

- **本样例记录于开发环境，路径字段仅作参考**：`99-summary.json` 的 `artifacts`、`20-shots.json` 的 `merged_by`、`known_limits` 等字段里的路径是原开发机工作目录，不是本技能包内的相对路径，不影响包内脚本运行。
- 本样例是**历史快照，不要直接改它**去让校验通过；S4 判 `revise`（人设锚点不一致、`scores.visual=5`、`publish_ready=5`）是内容层未过门的真实记录，属于样例本身的一部分。
- 目录里没有 `50-publish/`：该次 run 在 S4 判 `revise` 后按设计停住，没有产出发布包。

## 怎么用

```bash
# 只做一致性检查（不写文件）：应输出 OK（3 场 / 14 镜 / 54s）
node scripts/merge-shots.mjs examples/demo-run --check

# 校验这份样例：预期 FAIL 10 项 —— 缺 50-publish + verdict=revise 等内容门禁，不是路径错误
node scripts/validate-run.mjs examples/demo-run
```

> 以上命令在技能包根目录执行。想自己完整跑一遍，请用 `node scripts/scaffold-run.mjs --brief briefs/demo-001.brief.json --out runs/<runId>` 生成新的 run 目录，不要覆盖 `examples/`。
