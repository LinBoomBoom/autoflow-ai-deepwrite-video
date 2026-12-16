# run 20261216-1700-night-store-v2

> 由 `scripts/scaffold-run.mjs` 生成。工件 schema 见 `references/contract.md` 第 3、4 节。

## 输入

- brief：`00-brief.json`（由 `briefs\demo-002-v2.brief.json` 复制并补 runId）
- 标题：夜班便利店的最后一单
- 目标时长：60s ｜ 画幅：9:16 ｜ 平台：douyin + hongguo
- 预算上限：¥60（消耗超过 48 即熔断）
- dry_run：**true**（素材阶段只产出 mock manifest + 真实可执行命令，不调用付费 API）

## 阶段与产物

| 阶段 | 执行者 | 产物 | 门禁 |
|---|---|---|---|
| G0 brief | producer | `00-brief.json` | 时长 15-180s、字段齐全 |
| S1 剧本 | screenwriter | `10-script.json` / `10-script.md` | ≥3 场、时长偏差 ≤15% |
| S2 分镜 | storyboard × 场景数 | `20-shots/scene-*.json` → `20-shots.json` | 每场 ≥2 镜、单镜 ≤8s |
| S3 素材 | asset-director × 镜头数 | `30-assets/shot-*.json` → `manifest.json` / `commands.md` | status ∈ {ok,mock,failed}、成本 ≤ 预算 80% |
| S4 自检 | qc-story / qc-visual / qc-platform + 汇总 | `40-review/*.md` + `40-review/review.json` | verdict=pass 且无 high issue |
| S5 发布 | publisher | `50-publish/publish.json` / `publish.md` | checklist 全 ok |

## 常用命令

```bash
# 分镜合并（S2 完成后）
node scripts/merge-shots.mjs runs\20261216-1700-night-store-v2
# 分片合并（S3 完成后）
node scripts/merge-segments.mjs runs\20261216-1700-night-store-v2

# 校验整个 run
node scripts/validate-run.mjs runs\20261216-1700-night-store-v2
```

## 纪律

- 只写本 run 目录内属于自己角色的文件：剧本 → `10-script.*`；分镜 → `20-shots/`；素材 → `30-assets/`；自检 → `40-review/`；发布 → `50-publish/`；`run.json` / `99-summary.json` 由 producer 写。
- dry_run=true 时 **禁止调用任何付费 API**，`manifest.json` 的 `status` 只能是 `mock`、`cost_cny` 只能是 0。
- 不得虚构已生成的视频文件；`output_path` 在 dry_run 下只是「将来会生成的位置」。
