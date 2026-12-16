# autoflow-ai-deepwrite-video

[![ci](https://github.com/LinBoomBoom/autoflow-ai-deepwrite-video/actions/workflows/ci.yml/badge.svg)](https://github.com/LinBoomBoom/autoflow-ai-deepwrite-video/actions/workflows/ci.yml)

> 一句灵感进，一条可发布的竖屏短片出 —— 剧本、分镜、逐镜提示词与生成命令、三维内容自检、发布包，全部落盘可复核。

**DeepSeek Harness / DSH 技能**。中文优先，默认 `dry_run`（¥0、不调付费 API）。剧本层沿用两套中文剧作引擎，视频层按 registry 选档，自检层把「能不能发」变成可核对的分数。

## 它做什么

- **剧本**：从一句灵感走到可拍剧本（`10-script.json` + `10-script.md`），只用中文、只写可拍可听、不用好莱坞格式 / docx / 双语台词。
- **分镜**：按场景并行拆镜头（≤6），每镜给 `prompt_zh` / `prompt_en` / `negative_prompt` / 首尾帧 / 预计成本，单镜 ≤8s。
- **出片**：按 `config/skills-registry.json` 选 `primary / fallback / cheap`，首尾帧链路锁人物一致性；`dry_run` 产出 mock manifest + 真实可执行命令，不伪造 mp4。
- **自检**：story / visual / compliance 三维独立打分 + `publish_ready`，`verdict` 由规则算出（无 high 且分 ≥6 才 pass），只回灌失败镜头。
- **发布包**：标题 3 选 ≤20 字、文案 ≤80 字、话题、封面提示词 + 大字、最佳时间、逐项 checklist；**上传永远人工**。
- **三种入口**：Workflow 模式（单脚本扇出，默认）、Agent Team 模式（6 角色 durable teammates + 人工门禁）、本地制片台（看板 + 二次优化队列），共用同一套 `runs/<runId>/` 工件。

## 制片台

> 命名：**DeepWrite 制片台**——把剧本、分镜、出片、自检、发布放在同一块看板上控制的「制片控制台」；内部实现/命令仍叫 workbench，便于脚本与插件寻址。

![制片台](docs/workbench.png)

| 分镜预览（视频位 / 试运行占位 / 提建议） | 优化建议（AI 提案 → 人工通过/驳回） |
|---|---|
| ![分镜预览](docs/workbench-shots.png) | ![优化建议](docs/workbench-proposals.png) |

| 自检与问题清单（全中文评分/阻断项） |
|---|
| ![自检](docs/workbench-review.png) |

零依赖本地 Web 制片台：`node "<assetRoot>\scripts\workbench.mjs" --root . --port 7777 --open`，在 DSH **browser 侧栏** / **WorkBuddy 内置浏览器**打开 `http://127.0.0.1:7777`——看 6 阶段进度与 门禁、镜头卡与视频预览、自检四分数、发布包（**3 秒轮询**自动刷新）。

### DSH 原生面板（左侧栏「制片台」图标）

仓库带一个可选的 DSH 插件 `dsh-plugin/autoflow-workbench`：装好后 **DSH 左侧栏出现「制片台」图标**，点开就是主面板里的制片台 UI（内嵌 iframe，无需浏览器切窗）；插件启动时会自动拉起本地服务。面板内嵌的就是上面这套全中文界面。

```powershell
# 1) 装插件（本仓库 clone 到本地后，路径换成你的实际路径）
node "<dsh>\lib\bin.js" plugin --profile web add "file:<repo>\dsh-plugin\autoflow-workbench"
# 2) 把 dsh-plugin/autoflow-workbench/install/cordis.patch.yml 的 - insert: 段追加到
#    %USERPROFILE%\.dsh\profiles\web\cordis.patch.yml（root/port/skillDir 可改）
# 3) 重启桌面端（或 dsh web）后，左侧栏出现「制片台」
```

插件只做两件事：读运行参数（`root` 项目根 / `port` / `skillDir` 技能目录）→ 拉起 `scripts/workbench.mjs`；面板内嵌该服务。卸载：删掉 `cordis.patch.yml` 里的 insert 段，再 `dsh plugin --profile web remove dsh-autoflow-workbench`。细节见 [`dsh-plugin/autoflow-workbench/README.md`](dsh-plugin/autoflow-workbench/README.md)。

两条二次优化链路（**AI 不能自己改片，提案必须人工复核**）：① **人工建议**——分镜卡「提建议」→ `human_suggestion` 入队 → Agent `actions.mjs list → claim → snapshot → 定向 repair → done`；② **AI 自主检查**——「让 AI 检查本轮」→ Agent 写 3–8 条 proposals → 人在「优化建议」逐条**通过/驳回** → 通过项入队执行 → 回写 `applied`。

安全：制片台只写 `60-workbench/` 与 `versions/`，不改 `10-script` / `20-shots` / `30-assets`，不自动发布；只监听 `127.0.0.1`、无鉴权，别做端口转发。

**数据真实性**：界面全中文；所有进度、门禁、分数、镜头、成本、队列都实时读磁盘工件（3 秒刷新），字段缺失显示「—」而不是补 0；`examples/` 样例批次默认不扫描，显式加 `--include-examples` 才可见且**只读**（写接口 409），不会被当成真实进度。

## 架构

```
                     brief（选题 / 时长 / 平台 / 预算 / dry_run）
                                      │
      ┌───────────────────────────────┴───────────────────────────────┐
      │  编排层   Lead ⇄ Producer（run.json · 预算 · 门禁判定 · 汇总）  │
      └───────────────────────────────┬───────────────────────────────┘
              G0 ──▶ S1 ──▶ S2 ──▶ S3 ──▶ S4 ──▶ S5
             brief  剧本   分镜   素材   自检   发布
              1      1     ≤6     ≤6    3+1     1
              │      │      │      │      │      │
            00-brief  10-script  20-shots  30-assets  40-review  50-publish
              └───────┴──────────┴─────────┴──────────┴──────────┘
                          runs/<runId>/  ← 唯一事实源（工件即接口）
                                      │
                    validate-run.mjs 机器裁判 → PASS / FAIL: N 项
                                      │
              CS1 剧本确认 · CS2 成片终审 · CS3 发布确认（人工，不可跳过）
```

门禁：`G1_script`（≥3 场、时长偏差 ≤15%）、`G2_storyboard`（每场 ≥2 镜、单镜 ≤8s）、`G3_assets`（全 `ok/mock`、成本 ≤ 80% 预算）、`G4_review`（`pass`、无 high、分 ≥6）、`G5_publish`（checklist 全 ok）。预算熔断：cap ¥60，`spent > 0.8×cap`（¥48）即停新生成。

## 安装

```powershell
# 方式 1：复制到 DSH 技能目录
git clone https://github.com/LinBoomBoom/autoflow-ai-deepwrite-video
Copy-Item -Recurse autoflow-ai-deepwrite-video "$HOME\.dsh\skills\autoflow-ai-deepwrite-video"

# 方式 2：DSH 技能市场 / GUI 导入 → 指向本仓库目录（含 SKILL.md）即可
```

装好后在会话里一句话触发，例如「**用 autoflow-ai-deepwrite-video 把这个灵感做成 60 秒抖音竖屏，先 dry_run**」。

## 快速开始

下面 `<assetRoot>` = 本技能目录绝对路径，`<runId>` = `runs/` 下的目录名（取自 brief）。

```powershell
node "<assetRoot>\scripts\scaffold-run.mjs" --brief "briefs\demo-001.brief.json"   # 1) 建骨架（项目根执行）
# 2) 把 workflows/pipeline.workflow.js 全文喂给 DSH workflow 工具：args = { root, assetRoot, briefPath, dryRun: true }
node "<assetRoot>\scripts\validate-run.mjs" "runs\<runId>"                         # 3) 机器校验 PASS / FAIL
# 4) CS1 看 10-script.md → CS2 看 40-review/review.json → CS3 看 50-publish/publish.md
# 5) 真实出片：用户明确同意后 dryRun=false + 环境变量密钥，先 720p 草稿再补 2K
# 6) 开制片台看进度 + 做二次优化：node "<assetRoot>\scripts\workbench.mjs" --root . --port 7777 --open
```

## 成本（60 秒成片，registry 实价口径）

| 项 | 金额 | 说明 |
|---|---|---|
| 草稿全片（12 镜 × 5s，720p） | **¥12–30** | 下沿走 cheap（万相 kf2v ¥1.00/5s），上沿是 primary 默认档 |
| 成片（只对通过镜头出 2K/1080p） | **¥23–48** | 下沿 `Hailuo-2.3-Fast` ¥1.93/5s，上沿 H3 2K ¥4.00/5s |
| 典型混合打法 | **≈¥31.6** | 草稿 ¥15.6（H3-Lite）+ 4 镜 2K ¥16 |
| 默认预算 / 熔断线 | **¥60 / ¥48** | `spent > 0.8×cap` 立即停新生成，转人工 |
| dry_run | **¥0** | 全 `mock`、`cost_cny: 0`、不生成 mp4 |

**硬规则**：草稿 cheap-first；成片只补自检通过的镜头；永不全片跑 2K/1080p。

## 一次真实 demo（dry_run，54 秒竖屏）

输入 `briefs/demo-001.brief.json`（《夜班便利店的最后一单》，悬疑反转，54s，9:16，抖音）：

| 项 | 实测 |
|---|---|
| 主流水线 | **34 个 agent**、**31m32s**、**14 镜 / 54s / 3 场**、`dry_run` ¥0 |
| 门禁链 | G1 3 场 54s（偏差 0%）pass → G2 14 镜 54s pass → G3 全 mock ¥0 pass → **G4 revise** → G5 被拦 |
| 修复路径 | repair2 把分镜层与出片层归位后，**high issue 7 → 0**；三轮共 53 个 agent、约 70 min |
| 机器裁判 | `validate FAIL: 10 项`——全部是「未过门禁 + 无发布包」的**预期失败**，schema/字段/时长/成本 40+ 项全过 |
| 剩余问题 | blocking 7 条（medium/low，**无 high**）、issues 37 条：布景两套、锚点漏写、道具矛盾、平台合规缺项，**属内容不属流水线** |

完整工件见 `examples/demo-run/`。这说明的是：门禁真的会拦、失败真的能定向重跑，而不是「跑一遍就绿」。

## 目录

```text
SKILL.md              技能说明（路由 / 阶段 / 门禁 / 执行入口，共 14 节）
references/           契约、流水线、视频生成、Team 操作手册、制片台协议
references/screenwriting/   山音引擎 · screenwriter 审计引擎 · 量化评分表 · 模板
roles/                6 个角色提示词（producer / screenwriter / storyboard / asset-director / qc-reviewer / publisher）
config/               skills-registry.json（选型与单价）· defaults.json（预算/并行/阈值）
schemas/              7 个工件 JSON Schema
scripts/              scaffold-run / merge-shots / validate-run / check-workflow / workbench / actions（node 22，零依赖）
workflows/            pipeline / repair / repair2（DSH workflow script body）
workbench/            index.html · app.js · styles.css（单页 UI，零依赖）
dsh-plugin/           autoflow-workbench/（DSH 原生面板：左侧栏「制片台」→ 主面板内嵌）
.github/workflows/    ci.yml（语法 / JSON / 门禁 / 制片台冒烟 / 路径门禁）
docs/                 workbench*.png（制片台实拍截图）
briefs/               demo 输入
examples/demo-run/    一次真实 dry_run 的全量工件（含 60-workbench/）
```

## 已知限制

- `dry_run` 没有真实视频：S4 的画面结论是**提示词级审查**，不是帧级审查；制片台视频位是占位 + 生成命令。
- 制片台需在本机起 node 服务（默认 7777，占用报错）；只监听 `127.0.0.1`、无鉴权；只写 `60-workbench/` 与 `versions/`。
- 单价都是估算口径：Beatra 积分兑换率未公开，`primary/fallback` 按 MiniMax 官方牌价反推，首次真实调用后须回填；H3 无 1080P 档（768P / 2K），要真 1080P 用 `Hailuo-2.3-Fast`。
- S4 判 `revise` 或预算熔断时 `validate-run.mjs` 必 FAIL，**属设计内**，不要为 PASS 改状态。
- 引擎实测 `active child limit = 8`，S2/S3 并发固定 ≤6。
- 不做剪映/平台自动上传，只产出发布包 + 人工清单。

## License

MIT © 2026 **LinBoomBoom / DeepWhite**。见 [LICENSE](LICENSE)。

## 致谢

- 剧本引擎参考 **@山音**（山音超级编剧大师）与 **screenwriter skill**，中文全流程、视听化写作、结构审计与量化评分表由其方法论演化而来；视频生产流水线、门禁体系、制片台与 demo 实跑数据来自本项目。
- 本技能由 **DeepWhite** 整合。

```text
作者：DeepWhite 修改
```
