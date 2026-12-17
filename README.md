# autoflow-ai-deepwrite-video

[![ci](https://github.com/LinBoomBoom/autoflow-ai-deepwrite-video/actions/workflows/ci.yml/badge.svg)](https://github.com/LinBoomBoom/autoflow-ai-deepwrite-video/actions/workflows/ci.yml)

> 一句灵感进，一条能在**抖音 / 红果**发布的竖屏成片出 —— 剧本、**建模定型**、分镜分片、分片产出、组装母版、三维自检、双平台发布包，全部落盘可复核。

**DeepSeek Harness / DSH 技能 · v2 制片台**。中文优先，默认 `dry_run`（¥0、不调付费 API）。核心判断：**剧本不能直接进视频**——先锁人物三视图/场景板/道具/风格帧与锚点，再按场景分片、段内首尾帧串联产出，最后组装成片。

## 它做什么

- **剧本**：从一句灵感走到可拍剧本（`10-script.json` + `.md`），只用中文、只写可拍可听、不用好莱坞格式 / docx / 双语台词。
- **建模定型（定版）**：`15-bible/` 产出角色三视图 + 表情图 + 场景板 + 道具 + 风格帧 + 锚点串，`bible.status="locked"` 后作为全片唯一事实源（CS2 人工确认才锁）。
- **分镜 + 分片**：每镜带指回 bible 的 `refs`；同场切 1 个片段（2–5 镜、8–25s），`25-segments/` 写清首尾帧链（第 N 镜尾帧 = 第 N+1 镜首帧）。
- **分片产出**：按片段扇出（≤6），首镜 `ref2v` 拿定版参考图、后续 `fl2v` 串联；dry_run 出 mock manifest + 真实可执行命令，不伪造 mp4。
- **组装**：`35-edit/edl.json` + `subtitles.srt` + `35-master/master.json`（抖音/红果两套规格）。
- **自检**：story / visual / compliance 三维独立打分 + `publish_ready`，visual 必须核对 bible 锚点一致性；`revise` 只回灌失败片段/镜头。
- **双平台发布包**：`50-publish/douyin.json`（单条/合集）+ `50-publish/hongguo.json`（分集/剧集信息）；**上传永远人工**。
- **三种入口**：Workflow 模式（单脚本扇出，默认）、Agent Team 模式（8 角色 durable teammates + 人工门禁）、本地制片台（看板 + 二次优化队列），共用同一套 `runs/<runId>/` 工件。

## 制片台

> 命名：**DeepWrite 制片台**——把剧本、定版、分片、出片、自检、双平台发布放在同一块看板上控制的「制片控制台」；内部实现/命令仍叫 workbench，便于脚本与插件寻址。

![制片台](docs/workbench.png)

| 分镜预览（视频位 / 试运行占位 / 提建议） | 优化建议（AI 提案 → 人工通过/驳回） |
|---|---|
| ![分镜预览](docs/workbench-shots.png) | ![优化建议](docs/workbench-proposals.png) |

| 自检与问题清单（全中文评分/阻断项） |
|---|
| ![自检](docs/workbench-review.png) |

| 定版资产（建模定型） | 分片（片段链） |
|---|---|
| ![定版资产](docs/workbench-v2-bible.png) | ![分片](docs/workbench-v2-segments.png) |

零依赖本地 Web 制片台：`node "<assetRoot>\scripts\workbench.mjs" --root . --port 7777 --open`，在 DSH **browser 侧栏** / **WorkBuddy 内置浏览器**打开 `http://127.0.0.1:7777`——看 **8 阶段**进度与 7 道门禁、**定版资产**、**分片链**、镜头与视频预览、自检四分数、**抖音/红果双平台发布包**（**3 秒轮询**自动刷新）。

## 怎么做（可操作，不是只读看板）

1. **新建批次**：顶栏「＋ 新建批次」→ 填标题/题材/一句话灵感/时长/平台（抖音/红果）/预算，默认勾选「试运行」→ 创建后自动生成 `runs/<id>/` 骨架；
2. **写剧本**：「剧本」页签点「✍ AI 写剧本」（真实调用 Agent 写 `10-script.json/md`），也可直接编辑 Markdown 后「💾 保存」；
3. **定版**：阶段步进器 S2 行点「▶ 开始」→ 生成 15-bible（角色三视图/场景板/道具/风格帧/锚点），完成后在「定版资产」页确认；
4. **分镜+分片**：S3「▶ 开始」→ 20-shots + 25-segments；**分片产出** S4、**组装** S5、**自检** S6、**发布** S7 依次点「▶ 开始」；
5. **一键跑全流程**：顶栏「▶ 跑全流程」（dry_run）；若 S6 判 revise，修完内容后点「↻ 从自检续跑」；
6. **看执行**：顶栏「任务(N)」打开任务抽屉，能看状态/耗时/日志/错误，随时「⏹ 停止」（真 kill 子进程）；
7. **真实出片**：必须在新建时取消「试运行」并二次确认预算，否则一律 ¥0 的 dry_run。

> 执行由本机 DSH headless Agent 完成（读取技能契约与角色提示词、真实落盘、更新 run.json 阶段与门禁），不是前端假进度。

### DSH 原生面板（左侧栏「制片台」图标）

仓库带一个可选的 DSH 插件 `dsh-plugin/autoflow-workbench`：装好后 **DSH 左侧栏出现「制片台」图标**，点开就是主面板里的制片台 UI（内嵌 iframe，无需浏览器切窗）；插件启动时会自动拉起本地服务。面板内嵌的就是上面这套全中文界面。

```powershell
# 1) 装插件（本仓库 clone 到本地后，路径换成你的实际路径）
node "<dsh>\lib\bin.js" plugin --profile web add "file:<repo>\dsh-plugin\autoflow-workbench"
# 2) 把 dsh-plugin/autoflow-workbench/install/cordis.patch.yml 的 - insert: 段追加到
#    %USERPROFILE%\.dsh\profiles\web\cordis.patch.yml（root/port/skillDir 可改）
# 3) 重启桌面端（或 dsh web）后，左侧栏出现「制片台」
```

v2 新增三个只读页签：**定版资产**（bible 锁定态 + 三视图/场景板/道具/风格帧/锚点串）、**分片**（片段卡 + 首尾帧链 + `chain_ok`）、**发布**（抖音/红果双卡各自 checklist + 红果剧集信息）。缺工件显示「—」，未定版时顶部红条「未定版，不可进 S3」。

两条二次优化链路（**AI 不能自己改片，提案必须人工复核**）：① **人工建议**——定版卡/片段卡/分镜卡「提建议」→ `human_suggestion` 入队 → Agent `actions.mjs list → claim → snapshot → 定版重锁或定向 repair2 → done`；② **AI 自主检查**——「让 AI 检查本轮」→ Agent 写 3–8 条 proposals（带 `relock_bible` / `regen_segment` / `regen_shot` 层级）→ 人在「优化建议」逐条**通过/驳回** → 通过项入队执行 → 回写 `applied`。

安全：制片台只写 `60-workbench/` 与 `versions/`，不改 `10-script` / `15-bible` / `20-shots` / `25-segments` / `30-assets` / `35-*` / `50-publish`，不自动发布；只监听 `127.0.0.1`、无鉴权，别做端口转发。

**数据真实性**：界面全中文；所有进度、门禁、分数、镜头、片段、成本、队列都实时读磁盘工件（3 秒刷新），字段缺失显示「—」而不是补 0；`examples/` 样例批次默认不扫描，显式加 `--include-examples` 才可见且**只读**（写接口 409），不会被当成真实进度。

## 架构（v2 · 8 阶段）

```
                     brief（选题 / 时长 / 平台 / 预算 / dry_run）
                                      │
      ┌───────────────────────────────┴───────────────────────────────┐
      │  编排层   Lead ⇄ Producer（run.json · 预算 · 门禁 · checkstop） │
      └───────────────────────────────┬───────────────────────────────┘
        G0 ──▶ S1 ──▶ S2 ──▶ S3 ──▶ S4 ──▶ S5 ──▶ S6 ──▶ S7
      需求   剧本  建模定型 分镜分片 分片产出 组装   自检  双平台发布
        1     1     ≤6     ≤6     ≤6     1    3+1     2
        │     │      │      │      │      │     │       │
     00-brief 10-script 15-bible 20-shots 30-assets 35-edit 40-review 50-publish
                                   25-segments      35-master        {douyin,hongguo}
        └─────┴──────┴──────┴──────┴──────┴─────┴───────┘
                    runs/<runId>/  ← 唯一事实源（工件即接口）
                                      │
           validate-run.mjs（按 pipeline_version 分流）→ PASS / FAIL: N 项
                                      │
   CS1 剧本 · CS2 定版 · CS3 成片 · CS4 发布（人工，不可跳过）
```

门禁：`G1_script`（≥3 场、时长偏差 ≤15%）、`G2_bible`（bible 锁定 + 每角色 ≥3 视图 + 锚点串 + 每场布板 + 风格帧 ≥2）、`G3_storyboard`（refs 可回溯 bible、片段 2–5 镜/8–25s、首尾帧链连续）、`G4_assets`（全 `ok/mock`、`chain_ok=true`、成本 ≤80% 预算）、`G5_assembly`（EDL 覆盖全部片段、时长偏差 ≤5%、字幕非空、母版含双平台规格）、`G6_review`（`pass`、无 high、分 ≥6、锚点一致）、`G7_publish`（双平台包均 `ready` + checklist 全 ok + 红果剧集信息）。预算熔断：cap ¥60，`spent > 0.8×cap`（¥48）即停新生成。

## 安装

```powershell
# 方式 1：复制到 DSH 技能目录
git clone https://github.com/LinBoomBoom/autoflow-ai-deepwrite-video
Copy-Item -Recurse autoflow-ai-deepwrite-video "$HOME\.dsh\skills\autoflow-ai-deepwrite-video"

# 方式 2：DSH 技能市场 / GUI 导入 → 指向本仓库目录（含 SKILL.md）即可
```

装好后在会话里一句话触发，例如「**把这个灵感做成 60 秒抖音短剧，先 dry_run**」「**剧本我有了，先建模定版**」。

## 快速开始

下面 `<assetRoot>` = 本技能目录绝对路径，`<runId>` = `runs/` 下的目录名（取自 brief）。

```powershell
node "<assetRoot>\scripts\scaffold-run.mjs" --brief "briefs\demo-002-v2.brief.json"   # 1) 建 v2 骨架（8 阶段）
# 2) 把 workflows/pipeline.workflow.js 全文喂给 DSH workflow 工具：args = { root, assetRoot, briefPath, dryRun: true }
node "<assetRoot>\scripts\validate-run.mjs" "runs\<runId>"                         # 3) 按版本分流 PASS / FAIL
# 4) 卡点：CS1 剧本 → CS2 定版（15-bible + anchors.md）→ CS3 成片（review.json）→ CS4 发布（douyin/hongguo 双包）
# 5) 真实出片：用户同意后 dryRun=false + 密钥，先定版出图 → 720p 片段草稿 → 只补通过片段 2K
# 6) 开制片台：node "<assetRoot>\scripts\workbench.mjs" --root . --port 7777 --open（8 阶段/定版/分片/双平台）
# 7) 若 S6 判 revise：修完内容后断点续跑 → workflows/resume-review.workflow.js（args: runId/root/assetRoot）
```

## 成本（registry 实价口径，60 秒量级）

| 项 | 金额 | 说明 |
|---|---|---|
| 定版（12–20 张图 @≈¥0.3/张） | **¥3–6** | 角色三视图 2–3 人 + 场景 2–3 + 道具 2–4 + 风格帧 2；dry_run 为 0 |
| 分片草稿（45–60s，cheap 720p） | **¥9–15** | 草稿 cheap-first，一次跑完全片片段 |
| 成片（只对通过片段出 2K，抽检） | **¥8–16** | 只补 S6 通过的片段，不全片重出 |
| **合计典型** | **≈¥25–40** | cap ¥60 / 熔断线 ¥48（0.8×cap） |
| dry_run | **¥0** | 全 `mock`、`cost_cny: 0`、不出图不出片 |

**硬规则**：先定版再出片；草稿 cheap-first；成片只补自检通过的片段；永不全片跑 2K/1080p。

## 示例批次（v1 历史样例，6 阶段）

`examples/demo-run/` 是 **v1 管线**的真实 dry_run 批次（`20261215-1540-night-store`，6 阶段），用于展示工件结构与「门禁真会拦」：

| 项 | 实测（v1） |
|---|---|
| 主流水线 | **34 个 agent**、**31m32s**、**14 镜 / 54s / 3 场**、`dry_run` ¥0 |
| 门禁链 | G1 3 场 54s（偏差 0%）pass → G2 14 镜 54s pass → G3 全 mock ¥0 pass → **G4 revise** → G5 被拦 |
| 修复路径 | repair2 把分镜层与出片层归位后，**high issue 7 → 0**；三轮共 53 个 agent、约 70 min |
| 机器裁判 | `validate FAIL: 10 项`——全部是「未过门禁 + 无发布包」的**预期失败** |
| 剩余问题 | blocking 7 条（medium/low，**无 high**）：布景两套、锚点漏写、道具矛盾、平台合规缺项 |

该样例没有 `15-bible/`、`25-segments/`、`35-*`、红果包。**v1 batch 按 v1 规则校验**，不会被强行按 v2 卡。

### v2 示例：`examples/demo-run-v2/`（8 阶段真实 dry_run）

G0–S5 全部完成（定版 bible 锁定 17 个文件、15 镜切成 3 个片段且首尾帧链成立、EDL/字幕/母版齐全），**S6 自检判 `revise`**（道具闭环的内容问题），**S7 双平台发布按门禁跳过**——这是门禁真实拦截的样例。内容修好后用 `workflows/resume-review.workflow.js` 从 S6 续跑即可，不必重跑 G0–S5。

## 目录

```text
SKILL.md              技能说明（路由 / 8 阶段 / 门禁 / 执行入口 / 制片台，共 16 节）
references/           契约、流水线、视频生成、Team 操作手册、制片台协议
references/screenwriting/   山音引擎 · screenwriter 审计引擎 · 量化评分表 · 模板
roles/                8 个角色提示词（producer / screenwriter / art-director / storyboard / asset-director / editor / qc-reviewer / publisher）
config/               skills-registry.json（选型与单价）· defaults.json（预算/并行/阈值）· platforms.json（抖音/红果规格）
schemas/              v2 工件 JSON Schema（brief/script/bible/segment/shot/manifest/edl/master/review/publish/run 等）
scripts/              scaffold-run / merge-shots / validate-run / check-workflow / workbench / actions（node 22，零依赖）
workflows/            pipeline（v2 八阶段）/ repair / repair2（DSH workflow script body）
workbench/            index.html · app.js · styles.css（单页 UI，零依赖）
dsh-plugin/           autoflow-workbench/（DSH 原生面板：左侧栏「制片台」→ 主面板内嵌）
.github/workflows/    ci.yml（语法 / JSON / 门禁 / 制片台冒烟 / 路径门禁）
docs/                 workbench*.png（制片台实拍截图）
briefs/               demo 输入
examples/demo-run/    v1 历史样例（6 阶段，只读；v2 样例后续补充）
```

## 已知限制

- **定版要真图需要图像模型**：`dry_run` 下只有提示词、锚点与参考图占位，没有真实三视图/场景板；本技能不内置出图服务。
- `dry_run` 没有真实视频：S6 是**提示词级 + 锚点一致性审查**，不是帧级审查；制片台视频位是占位 + 生成命令。
- **红果需剧集信息**：红果是分集形态，必须给剧名/总集数/本集序号/单集时长/简介/封面；单条概念片未定集数时红果包只能是草稿、不满足 G7。
- 制片台需在本机起 node 服务（默认 7777，占用报错）；只监听 `127.0.0.1`、无鉴权；只写 `60-workbench/` 与 `versions/`。
- 单价都是估算口径：Beatra 积分兑换率未公开，`primary/fallback` 按 MiniMax 官方牌价反推，首次真实调用后须回填；H3 无 1080P 档（768P / 2K），要真 1080P 用 `Hailuo-2.3-Fast`；定版 ¥0.3/张也是估算。
- S6 判 `revise` 或预算熔断时 `validate-run.mjs` 必 FAIL，**属设计内**，不要为 PASS 改状态。
- 引擎实测 `active child limit = 8`，S2/S3/S4 并发固定 ≤6。
- 不做剪映/平台自动上传，只产出双平台发布包 + 人工清单。

## License

MIT © 2026 **LinBoomBoom / DeepWhite**。见 [LICENSE](LICENSE)。

## 致谢

- 剧本引擎参考 **@山音**（山音超级编剧大师）与 **screenwriter skill**，中文全流程、视听化写作、结构审计与量化评分表由其方法论演化而来；建模定型、分片链路、8 阶段管线、门禁体系、制片台与 demo 实跑数据来自本项目。
- 本技能由 **DeepWhite** 整合。

```text
作者：DeepWhite 修改
```
