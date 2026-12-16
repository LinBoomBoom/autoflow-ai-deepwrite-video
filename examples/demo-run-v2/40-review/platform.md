# S6 内容自检 · platform（抖音单条 + 红果分集）· 第 4 轮（S3-05 修复定向复审）

> run：`20261216-1700-night-store-v2` ｜ 维度：**platform（平台规格 + 合规 + 一致性）** ｜ 审查员：qc-platform（S6 单维度，只审不改）
> 审查对象（只读）：`00-brief.json`、`10-script.json` / `10-script.md`、`15-bible/bible.json` / `anchors.md` / `props/paper_cup.json`、`20-shots.json` / `20-shots/scene-S3.json`、`25-segments.json`、`30-assets/manifest.json` / `shot-S3-05.json` / `segments/seg-S3.json` / `commands.md`、`35-edit/edl.json` / `subtitles.srt`、`35-master/master.json`、`50-publish/`（**空目录**）、`run.json`、`99-summary.json`、`40-review/review.json`
> 基准：`config/platforms.json`（platforms/2.0）+ `references/contract.md` §4.8/§4.9/§4.10 + `roles/qc-reviewer.md` §4.3/§5/§7 + `docs/05-v2-pipeline-spec.md` §2/§4
> **诚实性声明**：本 run `dry_run=true`。实测 run 目录内 **mp4 = 0、png = 0、音频 = 0**（`Get-ChildItem -Include *.mp4,*.png,*.m4a…` 返回 none）；`35-master/master-*.mp4` 未生成；`50-publish/` **存在但 0 文件**；`30-assets/manifest.json` 15 镜全 `status="mock"`、`cost_cny` 合计 **¥0**、`budget.est_cost_cny = ¥34`。故本报告是**规格 + 命令 + 提示词 + 时间码 + 跨文件一致性**级审查：字幕被平台 UI 遮挡的**像素级**结论、封面色、BGM 听感三项**本轮不下结论**；未调用任何付费 API，未把 mock 写成已生成。
> **轮次说明**：`40-review/platform.md` 上一版 17:36 落盘（7 分 / 无 high / blocking 空），`review.json` 17:39 由 visual 的 S3-05 high 判 `revise`；**17:45:21 有一批写入**（`20-shots/scene-S3.json`、`20-shots.json`、`30-assets/shot-S3-05.json`、`manifest.json`、`commands.md`、`25-segments.json` 同一秒；`25-segments/seg-*.json` 17:45:48），**只改 S3-05 一个镜头的提示词**。本轮就是**对 17:45 之后当前工件**的重审，不引用上一版结论当证据；编号沿用平台报告自述的「第 4 轮」（`review.json.review_round` 由流水线核算，与上一版口径差异照旧不辩）。

---

## 一、结论（维度 / 分数 / 是否 blocking）

- **dimension**：`platform`
- **score**：**7 / 10**（5 项 × 0–2：违规内容 **2** + 版权风险 **1** + 抖音规格 **1** + 红果分集规格 **1** + 标题/封面合规 **2**）
- **publish_ready**：**6 / 10**
- **blocking（本维度）**：**1 条** —— S3-05 修复未闭环（**跨维**，归 visual/story；high，命中 B1/B7 同源）。平台硬规格（画幅/时长/帧率/编码/响度/无违规词）**无 high**。
- **是否建议重生成素材**：**不需要**。本轮所有平台项与 S3-05 新命中项都能在**提示词 / 命令 / SRT / 文案**层改完，`dry_run` 下零成本、零素材；真实模式则 S3-05 改完提示词后从 `seg-S3` 断点整链重跑（`contract §5` 失败策略）。
- **一句话**：**「7 分」不等于「变好了」** —— `35-edit/`（17:32）与 `35-master/`（17:32）自上一轮点名后**一字未动**（mtime 可证），上一篇的 6 条 medium **原样保留**；而 17:45 的 S3-05 修复把分镜侧的数量矛盾关掉了、却顺手开了个形态/首帧/证据的新口子。→ 平台维度自身仍 `pass`（无硬规格 high），但**按派单要求复核的 S3-05 修复未闭环 ⇒ 本维度 blocking 非空、verdict 记 `revise`**，且 `publish_ready` 停在 6：**S7 不补齐字幕安全区、BGM、红果八件套，G7 不能写 `ready`**。

---

## 二、评分表（5 项 × 0–2 分，`roles/qc-reviewer.md` §4.3）

| 项 | 分 | 判据 | 证据（本轮实测） |
|---|---|---|---|
| 违规内容 | **2** | 0=涉政/血腥/低俗/引战；1=边缘词但无碍；2=干净 | 12 条中文字幕（`subtitles.srt` 1–47 行，共 **51 字**）＋ `10-script.json` 12 句台词逐条核：无涉政、无低俗、无引战、无血腥（亡魂只做暗示：白花＋锈铁牌＋单行脚印，全片无尸体/鬼脸/血）；15 镜 `negative_prompt` **15/15** 含「文字水印, LOGO 水印, 画面撕裂」。唯一敏感项是硬币图样（M7），属**预防性补强**，非已发生违规。 |
| 版权风险 | **1** | 0=直接用知名 IP/热歌；1=音乐来源不明；2=原创/可商用 | `master.json` L19 仍只有「已授权曲库（低频悬疑氛围垫，无旋律）」一句：**曲库名/曲目 ID/授权编号/期限四项全缺**；`master.commands` L98–105 五条命令（concat→subtitles→loudnorm×2→ffprobe×2）**无任何 BGM 输入、无 amix**，`30-assets/commands.md` 497 行里 `bgm`/`amix` 命中 **0**。视觉侧无知名 IP（无品牌店招、无真人肖像、无影视截图）。→ M2。 |
| 抖音规格 | **1** | 0=画幅/时长/字幕安全区不符；1=轻微越界；2=全达标 | 达标：1080×1920 / 9:16（`master.json` L6–7、`edl.json` L6–7、15 镜 `prompt_en` **15/15** 含 `9:16 vertical`）；60.0s ∈ 15–180；30fps/h264；-14 LUFS/TP -1.5/LRA 11 双平台同口径。**不达标三项**：① 字幕安全区命令仍错（M1：`MarginV=96` 无 PlayRes ⇒ 640px/120px）；② 抖音母版 `-c:v copy` 无 maxrate（M3）；③ 1080 是上采非原生（M4）。→ 记 1 分；**若下一轮 S5 重装仍不改字幕命令，按 §4.3 字面应直接判 0 并升 high**。 |
| 红果分集规格 | **1** | 0=缺剧集信息或单集时长不合规；1=信息齐但时长需特例说明；2=齐全且达标 | 时长：单集 **60.0s** ∈ 60–180 ✅（下沿 0 余量）。剧集信息：`drama` 八件套**仅 4/8**（有 `夜班便利店`/`total_planned=3`/`index=1`/`第一集：关东煮`，缺 `synopsis`/`cover`/`cast`/`genres`），`episode` 无 `next_hint`（M8）；`50-publish/hongguo.json` **不存在**（S7 未执行）。→ 记 1 分的口径：**S7 未执行、信息缺项属「待办」而非「提交了不合格包」**；**若 S7 出包后仍 4/8 ⇒ 按 §7「红果缺剧集信息 → high」直接升 high、G7 fail**。 |
| 标题/封面合规 | **2** | 0=标题党/夸大/敏感；1=平淡但合规；2=有钩子且不违规、≤20 字 | 主标题「夜班便利店的最后一单」**10 字** ≤20；剧名「夜班便利店」**5 字** ≤30；集标题「第一集：关东煮」**7 字** ≤20；无「最/第一/震惊」、不直陈死亡。封面规格 3:4 / 1080×1440 写进 `master.json` L34/L50 与 `platforms.json`（抖音大字上限 8 字 / 红果 10 字）；**封面产物未生成**（L4），故只管「标题+规格」两项合规。 |

**复算**：7 = 2 + 1 + 1 + 1 + 2。**publish_ready 6** = 硬规格 5 项达标 − 字幕安全区、BGM 授权、红果八件套三处未闭环；另 − S3-05 修复未闭环（跨维）导出的「不可 confidently 判 ready」。

---

## 三、证据

### A. 抖音 checklist（`platforms.json` → `platforms.douyin.checklist`，6 项逐条）

| # | checklist 项 | 本轮结论 | 依据 |
|---|---|---|---|
| 1 | 竖屏 9:16 | ✅ 可写 `ok=true` | `master.json` L6–7 `1080x1920 / 9:16`；`edl.json` L6–7；`master.platforms.douyin.spec`（L35）；15 镜 `prompt_en` **15/15** 带 `9:16 vertical`（本轮逐镜复核） |
| 2 | 开头 3 秒有钩子 | ⚠️ 可写 `ok=true`，须附证据句 | S1-01（0–4s）：锅盖掀缝白汽糊镜 + 锅内**唯一一串** + 手臂/工牌/烫疤入画 + 锅盖/咕嘟/灯管三声先入；首句台词 7.5s 才出（`subtitles.srt` 第 1 条）。信息是「最后一串」的**减法钩子**，但 0–3s 无正脸/字卡/反常预告 → L2 |
| 3 | 字幕安全区（底部/右侧 UI 留白） | ❌ 不可写 `ok=true` | `master.json` L68 自述「MarginV=96px（约 5% 高）」；L100 烧制命令 `subtitles=…srt:force_style='FontSize=18,…,MarginV=96,Alignment=2'` **未声明 PlayRes**，SRT 走 libass 默认 `PlayResY=288` ⇒ MarginV ≈ 96×6.67 = **640px（屏高 33%）**、FontSize ≈ **120px**（1080 宽约 9 字/行，与自述「单行 ≤18 字」矛盾）；`MarginL/R` 未设 → M1 |
| 4 | 无违规词 | ✅ 可写 `ok=true` | 12 条字幕 + 12 句台词逐条核；标题/话题尚未产出（L1），产出时按 `platforms.json` 口径（标题 ≤20、文案 ≤80、话题 3–5）写 |
| 5 | BGM 有授权口径 | ❌ 不可写 `ok=true` | 命令链无 BGM/amix（`commands.md` 命中 0）；`master.audio.bgm` 只有一句「已授权曲库」→ M2 |
| 6 | 封面可读不剧透 | ⏳ 待 S7 | 只有尺寸口径（`master.json` L34/L50），无封面 prompt / 大字 / 是否剧透的产物 → L4 |

### B. 红果分集 checklist（`platforms.hongguo.checklist` + `contract.md` §4.10，6 项逐条）

| # | checklist 项 | 本轮结论 | 依据 |
|---|---|---|---|
| 1 | 分集信息齐全（剧名/集数/本集序号/本集标题/简介/封面/演员/题材） | ❌ **4/8** | 有：`夜班便利店` / `total_planned=3` / `index=1` / `第一集：关东煮`（`00-brief.json` L13–18、`master.json` L51–56）；缺 `synopsis`/`cover`/`cast`/`genres`；且 `total_planned` **三处不一致**（brief 3 / master 3 / `99-summary.json` L18 = **1**）→ M8、L3 |
| 2 | 单集时长达标（60–180s） | ✅ 但 0 余量 | `master.json` L8/L44 `duration 60.0`；`edl.json` L56 `total_duration 60.0`；逐镜 4+3+5+4+6 / 3+4+4+4+5 / 4+3+4+4+3 = 22+20+18 = **60**，与 brief `duration_sec` 60 偏差 **0%** → L6 |
| 3 | 每集有钩子与下集引导 | ❌ 缺下集引导 | S3-05 是闭合落点（旧杯收走、新杯放地砖、他没回头），全片 60s 无预告/字卡；`episode.next_hint` 无落点 → M8 |
| 4 | 封面标题不剧透 | ⏳ 待 S7 | 无封面产物 → L4 |
| 5 | 字幕合规 | ⚠️ 不达标 | 12 条全单行、单行最长 **8 字**（「最后一单，我请。」）≤18 ✅；但末三条落在 **2.9s** 内：57.0–57.8（**0.8s**）/57.9–58.6（**0.7s**）/58.6–59.9（1.3s），**2 条低于「单条 ≥1.0s」可读下限**，第 11→12 条**零间隙**，末条收在 59.9s（距片尾 0.1s）→ M5 |
| 6 | 无版权风险音乐 | ⚠️ | 同 M2：只有口径、无凭证，命令链无 BGM |

### C. 关键数字（平台口径，逐个复算）

- **画幅/分辨率**：母版 1080×1920 / 9:16 ✅。**素材侧 15 镜 `resolution` 仍三种写法**：`720p` × 10（S1-01…S2-05）、`720P` × 1（**S3-02**）、`768P` × 4（S3-01/03/04/05）；`manifest.verification.resolution_field_note` 自述「同一草稿档的两种写法」（实际三种）→ 母版靠 `scale=1080:1920` 上采（M4）。`commands.md` 的写法表也自述「S3 记 768P」，与 S3-02 的 720P 不符。
- **时长**：60.0s（抖音 15–180 ✅ / 红果 60–180 ✅，余量 **0s**）；EDL 3 段 0→22→42→60 首尾相接、无空洞无重叠。
- **帧率/编码/码率**：30fps / h264 / 目标 8–12Mbps。红果命令有 `-maxrate 12M -bufsize 24M`（L102）；**抖音命令是 `-c:v copy`（L101）**，视频流继承 L99 的 `-crf 18`（preset medium、无 maxrate）→ 上限不可控（M3）。
- **响度**：`-14 LUFS / TP -1.5dB / LRA 11`（L20、L101–102）双平台同口径 ✅；`audio.channels=2` 只是声明，命令**未强制 `-ac 2`**（并入 M2）。
- **字幕**：12 条 / 覆盖 **7** 个有台词镜（S1-03/04/05、S2-04/05、S3-04/05），时间码逐条核过**全部落在所属镜窗内且互不重叠**；时长 2.0 / 2.0 / 1.3 / 1.3 / 1.2 / 1.3 / 2.0 / 2.0 / 2.0 / **0.8** / **0.7** / 1.3；`master.subtitles.entries=12`（L64）与文件一致，`preflight.srt_entries=12` 一致。
- **成本**：15 镜 `cost_cny` 合计 **¥0**（全 mock），`budget.est_cost_cny = ¥34` = cap ¥60 的 **56.7%** < 熔断线 `fuse_cny ¥48` ✅（dry_run 合规，无造假）。
- **结构对账（B5）**：manifest 15 镜 = `20-shots.json` 15 镜 ✅；manifest 3 片段 = `25-segments.json` 3 段 = `edl` 3 段（0→22→42→60）✅；`segments[].chain_ok` 全 `true` ✅；`20-shots.json` 与 `20-shots/scene-*.json` 逐镜逐字比对 **5/5 无差异**（S3 本轮实测）。
- **发布包**：`50-publish/` **目录存在、0 文件**（`douyin.json` / `hongguo.json` / `publish.md` 均不存在）→ 本轮**不把「红果缺剧集信息」判 high**，只判与 S7 的差距；同时**不得**对外称「发布包已就绪/待上传」，正确表述是「S7 未执行，无发布包」。

### D. 上一轮问题闭环对账（重点：区分「已关闭」「仍未修」「新引入」）

| 上一轮 | 内容 | 本轮实际状态（mtime / 证据） | 判定 |
|---|---|---|---|
| M1（旧） | 字幕安全区口径不成立（MarginV=96 / 无 PlayRes） | ❌ **未修**：`master.json`（17:32）L68/L100 与上一篇点名时**逐字相同** | 原样再报 M1 |
| M2（旧） | BGM 只有口径没有落点 | ❌ **未修**：命令链仍无 BGM/amix，授权四字段仍缺 | 原样再报 M2 |
| M3（旧） | 抖音母版码率没夹住 | ❌ **未修**：抖音分支仍 `-c:v copy`（L101） | 原样再报 M3 |
| M4（旧） | 1080 是上采 + resolution 写法不统一 | ❌ **未修且更花**：新增 `720P`（S3-02）→ 三种写法 | 原样再报 M4 |
| M5（旧） | 硬币未排除人民币图样 | ❌ **未修**：15 镜 negative 里 `国徽` / `中国人民银行` 命中 **0/15**（S1-04、S3-01 仍只有「新版硬币」） | 原样再报 M7 |
| M6（旧） | 落点三句 3s 读不完 | ❌ **未修**：`subtitles.srt`（17:32）仍是 12 条、0.8/0.7/1.3，未并成 11 条；`master.subtitles.entries` 仍 12 | 原样再报 M5 |
| M7（旧） | 红果八件套缺 4 + 无 next_hint | ❌ **未修**（S7 未执行，属预期，但 G7 前必须关） | 原样再报 M8 |
| L1（旧） | S1-01 前 3 秒钩子偏弱 | ❌ 仍在（S1-01 未改，mtime 17:12） | 原样再报 L2 |
| L2（旧） | 抖音包四要素未产出 | ❌ 仍在（`50-publish/` 空） | 原样再报 L1 |
| L3（旧） | 演绎声明无落点 | ❌ 仍在 | 原样再报 L7 |
| L4（旧） | 60.0s 贴死红果下限 | ❌ 仍在（0 余量） | 原样再报 L6 |
| L5（旧） | S1-05 四句台词挤 6s | ❌ 仍在（1.3/1.3/1.2/1.3，0.1s 间隙） | 原样再报 L5 |
| L6（旧） | 备案/版权声明占位 | ❌ 仍在（无发布包） | 并入 L7 |
| **新** | S3-05「捏扁旧杯」互斥、空凳面首帧、物证销毁、地砖/桌面 | 🆕 17:45 修复动作引入 | **H1（high）** |
| **新** | 10-script 未随分镜同步（仍写「第二只纸杯」） | 🆕 上一轮修法④未执行 | M6 |
| **新** | 台账失真：manifest/seg-S3/shot-S3-05/run.json/99-summary 仍称未修 | 🆕 修复只改了「事实」，没改「记账」 | M6 |
| **新** | `total_planned` 三处不一致（3 / 3 / 1） | 🆕 本轮首次发现 | L3（红果必填字段） |

> **判断**：本轮**没有一条是「把上一轮已关闭的问题再报一遍」** —— M1–M7/L1–L6（旧编号）是**三份材料（`35-edit`/`35-master`/`brief`）从上一篇点名到现在一字未动**导致的原样未修；H1 是 17:45 修复**新引入**的。S5 在 17:32 重装过一次（在上一篇 17:36 落盘**之前**），所以「重装没按清单执行」这件事本轮**不再作为新指控**，只按「未修」记。

### E. B1–B8 机械判定（`roles/qc-reviewer.md` §5）

| 规则 | 判定 | 说明 |
|---|---|---|
| B1 有 `severity: high` | ⚠️ **命中 1 条（跨维）** | H1 = S3-05 修复未闭环（捏扁 vs 纸杯变形 / 空凳面 vs 收走旧杯 / 物证销毁）。**归 visual/story**；platform 硬规格 0 条 high |
| B2 任一 `scores.* < 6` | ✅ 不触发 | platform 7；publish_ready 6 |
| B3 `status="ok"` 但文件缺失 | ✅ 不触发 | 15 镜全 `mock`（`ok=0`），无 `output_path` 可核 |
| B4 dry_run 却出现 ok / cost≠0 | ✅ 不触发 | `dry_run=true`、`mock=15`、逐镜 `cost_cny=0`、`total_cost_cny=0` |
| B5 镜数/片段数不匹配 | ✅ 不触发 | manifest 15 = `20-shots.json` 15；manifest 3 = `25-segments.json` 3 |
| B6 `chain_ok=false` | ✅ 不触发 | 3 片段全 `true`（12 对相邻镜 `last_frame_ref == first_frame_ref`） |
| B7 `anchor_check` mismatch | ⏭ **不代判**（归 qc-visual） | 本轮对 `bible.props[paper_cup]` 的比对是**派单指定的 S3-05 修复复核**，结论（H1）供 visual 复用；`anchor_check` 字段仍由 visual 填，platform 不自填 |
| B8 同一 shot_id ≥2 条 medium | ✅ 不触发 | S3-05：1 high + 1 medium + 1 low；S1-04：1 medium；S1-05：1 low；S1-01：1 low（`GLOBAL` 不映射单镜、不计入 B8） |

### F. 本轮专项：S3-05 内容缺陷「真的修好了吗」

**一句话结论：数量维度修好了（真修、不是话术），但内容闭环没修好 —— 修复动作把互斥从「数量」挪到了「形态 + 首帧 + 反转物证」，并留下 5 处台账没同步。** 因此「已修复」只对**上一轮那条 high 的字面要求**成立，对「S3-05 真实模式可直接出片」不成立（`30-assets/shot-S3-05.json` 的 notes 仍写「本镜真实模式仍不可直接出片」，这句在本轮**依然正确**，但理由已不是它写的那个）。

#### F.1 修复确实落地了（6 处文件逐字核对，不是只看一处）

| 文件 | 现状 | 判定 |
|---|---|---|
| `20-shots/scene-S3.json` L133 | prompt_zh 改为「…插进新的白色纸杯…**顺手把凳面上那只旧纸杯收走、捏扁塞进围裙口袋，桌面只剩这一只新杯**」；L138 首帧、L142 尾帧同步（尾帧写「旧纸杯已被收走」） | ✅ 已改（权威源） |
| `20-shots.json` L533/L538/L542 | 与 `scene-S3.json` **逐字一致**（diff 无差异，本轮实测 5 镜全等） | ✅ 已同步 |
| `30-assets/shot-S3-05.json` L27 | prompt_used 英文已改 `taking away the old paper cup from the stool seat and crumpling it into his apron pocket, only one cup remains on the floor` | ✅ 已同步 |
| `30-assets/manifest.json` L375 | prompt_used 同上，已含 `crumpling` | ✅ 已同步 |
| `30-assets/commands.md`（S3-05 段） | `--prompt` 内英文与 manifest 一致，`--negative-prompt` 同时下发 | ✅ 已同步 |
| `30-assets/segments/seg-S3.json` / `25-segments.json` | 时长/镜数/chain 未变（18s / 5 镜 / 4 对链） | ✅ 无需改 |

> 客观说明：`30-assets/commands.md` 里 **`捏扁` 命中 0、`crumpling` 命中 1** —— 中文叙述层没跟着改，但真正会下发的 `--prompt` 是英文串，所以**不影响出片**，只影响人读；归入台账问题（M6）。

#### F.2 逐项复核（10 条判据，别只看「数量」）

| # | 判据 | 上一轮/剧本/锚点要求 | 17:45 后实际 | 判定 |
|---|---|---|---|---|
| 1 | **萝卜/纸杯数量** | `anchors.props.radish` = 唯一一串；本镜 negative 禁「多串萝卜」 | 旧杯被收走，画面只留一只新杯；`negative` 的「多串萝卜」不再与提示词互斥 | ✅ **真修好**（上一篇 high 的根因已消除，**不再重报**） |
| 2 | 凳面旧杯去向 | 上一轮要求「旧杯去向必须交代」 | 交代了（收走、塞围裙） | ✅ 已交代 |
| 3 | **旧杯形态 vs 负向词** | `bible.props[paper_cup].negative` 含「**杯身变形**」；本镜 negative 含「**纸杯变形**」；道具契约「同一只纸杯全程不换、**不压扁**」 | prompt 明写「**捏扁**塞进围裙口袋」；同一条 command 里 `--prompt` 要捏扁、`--negative-prompt` 禁纸杯变形 | ❌ **新的自相矛盾**（B1 同类） |
| 4 | **反转物证** | `bible.props[paper_cup].desc`：「S3 杯内萝卜**一口没动**，反转靠『没动过』交出来」；S3-02 已用特写建立「一口没动、勺柄没拆」 | S3-05 在**揭示镜当场**把这只「没动过」的杯子捏扁收走 → 物证在观众看见的同时被销毁；且捏扁一只**满汤**的杯子塞围裙，物理不合理 | ❌ 证据被自己拆掉 |
| 5 | **首帧与动作** | 首帧要给 fl2v 起帧依据 | 首帧 L138 写「画面右侧是高脚凳与**空凳面**」，主 prompt 却要「顺手把**凳面上**那只旧纸杯收走」→ 起帧没有那只杯子，动作无对象 | ❌ 新的互斥 |
| 6 | 承托面口径 | 同一只杯的位置要唯一 | 同句里「放到…**地砖**上」＋「**桌面**只剩这一只新杯」两种承托面 | ❌ 措辞互斥（低） |
| 7 | 剧本同步（上一轮修法④） | 上一轮写「同步 `10-script.json` S3.beats[4] 与 `10-script.md`」 | `10-script.json` L78 / `10-script.md` L79 仍写「**重新煮一串**…把**第二只纸杯**又往前推了推」→ 剧本里仍有「第二只杯」，与已修分镜（只留一只）互斥 | ❌ **未做** |
| 8 | 台账同步 | 修完应把 `upstream_pending` 清掉 | `manifest.json` L676 仍把 S3-05 记为 high「两杯/两串…反转证据被稀释」、L696 known_limits 仍称「ABOVE 三条…**未修**」（**与 17:45 的事实相反**）；`seg-S3.json` L151/L153 仍要求「锁死两杯关系」；`shot-S3-05.json` L35 review_issues 仍 `status=blocking_upstream` | ❌ 台账失真 |
| 9 | 汇总同步 | 修完应更新 run 级结论 | `run.json` L57「regen_shots=[S3-05]…**尚未回灌**」、`99-summary.json` L180 同口径，均写于 17:42（**早于** 17:45 的修复） | ❌ 未更新 |
| 10 | 「重新煮一串」原料来源（旧 low） | 锅边料盒里的生萝卜 | 现改为「夹起锅里**那唯一一串**」，不再新煮，但「锅里为什么又有一串」仍未交代（S1 已把最后一串卖出） | ⚠️ 仍未闭合（不升不降） |

#### F.3 修复复核结论（给 aggregator 的去重口径）

- **已关闭（不许重报）**：S3-05「两杯/两串 vs 唯一一串」数量互斥。本轮 `20-shots` / `manifest` / `commands` 三处逐字核对通过，`negative` 与提示词在数量上**不再互相打架**。
- **新命中（本轮首次出现，不是重复）**：①「捏扁」vs 负向锚「纸杯变形 / 杯身变形」；②「空凳面」首帧 vs「收走凳面旧杯」动作；③反转物证「一口没动」在揭示镜被销毁；④「地砖 / 桌面」承托面互斥。四条同源、同一镜，**合并为 1 条 high**（见问题清单 H1），归 **visual/story** 计分，platform 仅因派单要求复核而登记，**合并时请与本报告其他条目去重、且不要与上一轮已关闭的数量条目混算**。
- **修复不完整但有明确落点**：剧本（判据 7）与台账（判据 8/9）同步 —— 若 CS3 人工只读 `manifest.upstream_pending`，会得出「还没修」的错误结论；反之只读 `20-shots`，会以为「全修完」。**两份都不完整，谁也别说自己清楚。**

---

## 四、问题清单（severity / shot_id / segment_id / issue / fix）

> `shot_id="GLOBAL"` = 母版/发布/台账层共性问题，不映射单镜、不计入 B8。**18 条：high 1 / medium 8 / low 9**。除 H1 需改提示词外，其余全部可在 S5 重装 / S7 出包 / 台账回填内修掉。

| # | severity | shot_id | segment_id | issue | fix |
|---|---|---|---|---|---|
| **H1** | **high**（跨维，归 visual/story） | S3-05 | seg-S3 | **S3-05 修复未闭环（上一轮数量 high 已关闭，本条为新引入，勿混算）**：① `20-shots/scene-S3.json` L133 要「把凳面上那只旧纸杯收走、**捏扁**塞进围裙口袋」，同镜 negative（`scene-S3.json` L135 / `shot-S3-05.json` L28）却禁「**纸杯变形**」、`bible.props[paper_cup].negative` 亦禁「**杯身变形**」，且 command 的 `--prompt` 与 `--negative-prompt` **同时下发**这两条相反指令；② 那只杯是 S3-02 特写建立的「**杯内萝卜一口没动、勺柄没拆**」反转物证（`bible.props[paper_cup].desc` 明写「反转靠那杯没动过交出来」），在揭示镜**当场被捏扁销毁**，等于自己拆掉反转；③ 首帧 L138 写「画面右侧是高脚凳与**空凳面**」，主 prompt 却要「收走**凳面上**那只旧纸杯」→ fl2v 起帧没有动作对象；④ 同句「放到…**地砖**上」＋「**桌面**只剩这一只新杯」承托面互斥；⑤ 捏扁一只**满汤**的杯子塞围裙，物理上不可能且 negative 禁「湿鞋印」类汤水污渍 | **首选（不改 bible、零素材）**：旧杯**不出画面** —— ① L133 删「捏扁塞进围裙口袋」与「桌面」，改「把凳面上那只旧纸杯**往地砖左侧挪半掌**（杯内仍是那串一口没动的萝卜、勺柄没拆），新煮的那只并排放右侧」；② 尾帧 L142 同步「两只纸杯并排放在地砖上：左边旧杯（一口没动）、右边新杯（插着刚夹起的那串）」，**保留「并排」这个静帧落点**；③ 首帧 L138 改「…画面右侧是高脚凳，**凳面上放着那只旧纸杯**（冒白汽、勺柄没拆）」，删「空凳面」；④ negative 不改「多串萝卜」（已与唯一一串兼容），**不要**改成「三串及以上」——本轮已是单串口径。**次选**：若坚持「收走」，则把动作改成「**完整端起**（杯内汤不洒）」并删「捏扁」，同时把 negative「纸杯变形」改为「纸杯被压瘪」。改完真实模式**从 S3-05 起按 seg-S3 断点整链重跑**（前 4 镜结果保留），再重跑 S5/S6。 |
| M1 | medium | GLOBAL | — | **字幕安全区口径仍不成立（第 3 次原样未修）**：`master.json` L68 自称「底部 MarginV=96px（≈5%）留白」，L100 却是 SRT + `force_style='FontSize=18,…,MarginV=96,Alignment=2'`、**未声明 PlayRes**；libass 对 SRT 默认 `PlayResY=288` ⇒ MarginV ≈ **640px（屏高 33%，字幕飘到中下区压主体）**、FontSize ≈ **120px**（1080 宽约 9 字/行，与「单行 ≤18 字」自述矛盾）；`MarginL/R` 未设，居中 8 字文本右缘≈1020px，会撞右侧图标列。结论：**既不是它声称的 5%，也不是抖音口碑的 ~13%（≈250px）** | 转 ASS 并显式声明：`[Script Info] PlayResX=1080 / PlayResY=1920 / WrapStyle=2`；Style `FontName=Source Han Sans SC, FontSize=60, PrimaryColour=&H00FFFFFF, OutlineColour=&H00000000, BorderStyle=1, Outline=2, Shadow=0, Alignment=2, MarginV=250, MarginL=130, MarginR=130`；烧制改 `-vf "ass=$R/35-edit/subtitles.ass"`（抖音/红果共用）；出片后抽 7.5s / 33.5s / 58.6s 三帧人眼复核，把截图路径写进 `50-publish/publish.md` 证据位，再把 `master.subtitles.safe_area` 改成可核验表述（如「ASS PlayRes 1080×1920, MarginV=250, MarginL/R=130」）。 |
| M2 | medium | GLOBAL | — | **BGM 仍只有口径、没有落点（第 3 次原样未修）**：`master.json` L19 一句「已授权曲库（低频悬疑氛围垫，无旋律）」，**曲库名/曲目 ID/授权编号/有效期四项全缺**；`commands` L98–105 无 BGM 输入、无 amix、无 volume；`30-assets/commands.md` 497 行 `bgm`/`amix` 命中 **0** ⇒ 按现命令跑出的母版**没有说话以外的音乐**，既证明不了授权，也拿不到抖音「BGM 有授权口径」与红果「无版权风险音乐」。`audio.channels=2` 亦只是声明，未 `-ac 2` | ① BGM 落 `30-assets/bgm/<track>.m4a`，`master.audio` 增 `bgm_source/曲库名/曲目ID/授权编号/有效期` 四字段；② loudnorm **之前**插混音：`ffmpeg -y -i master-subbed.mp4 -i 30-assets/bgm/<track>.m4a -filter_complex "[1:a]volume=0.18,afade=t=out:st=57:d=3[a1];[0:a][a1]amix=inputs=2:duration=first:dropout_transition=0,aformat=channel_layouts=stereo" -c:v copy -c:a aac -b:a 192k -ar 48000 -ac 2 master-mixed.mp4`；③ loudnorm 移到 amix 之后，两条平台命令都从 `master-mixed.mp4` 起，`-ac 2` 写死。 |
| M3 | medium | GLOBAL | — | **抖音母版码率仍没夹住（第 3 次原样未修）**：L101 抖音分支 `-af loudnorm … -c:v copy`，视频流继承 L99 concat 的 `-crf 18`（preset medium、无 `-maxrate/-bufsize`）；1080×1920@30 的 crf18 常在 8–14Mbps 波动，会飘出 `platforms.json` 的 8–12Mbps。红果分支（L102）反而有 `-maxrate 12M -bufsize 24M` —— **同一份母版两个包口径不一致**，`master.bitrate_kbps="8000-12000"` 对抖音是空头承诺 | 抖音分支改显式编码：`-c:v libx264 -preset slow -crf 20 -maxrate 12M -bufsize 24M -r 30 -pix_fmt yuv420p`（**不要 `-c:v copy`**）；出片后按 L103 ffprobe 读 `format=bit_rate`，>12Mbps 则重编，实测值回填 `master.platforms.douyin.measured_bitrate_mbps`。 |
| M4 | medium | GLOBAL | — | **1080×1920 仍是上采，且 resolution 三种写法（第 3 次未修 + 本轮更花）**：15 镜 = `720p`×10 + **`720P`×1（S3-02）** + `768P`×4；母版靠 L99 `scale=1080:1920:force_original_aspect_ratio=decrease` 拉上去，未按 `config/defaults.json` 的 `resolution.rule`「720p 草稿过自检 → 只对通过片段补 1080p」做这步；`manifest.verification.resolution_field_note` 自称「两种写法」实际三种；`commands.md` 的写法表也把 S3-02 漏成 768P | ① 按 defaults 对 6 镜补 1080p（S1-03/04/05 对白+硬币证据、S3-03/04/05 反转+落点），草稿 ¥2.5/5s → 成片 ¥4.0/5s，约 7 个 5s 单元 ≈ **+¥10.5**，总 est **¥44.5 < 熔断线 ¥48**；② 其余 9 镜保留上采，`publish.md` 明写「9 镜为 720p 上采」，**不得声称全片原生 1080p**；③ 15 镜 `resolution` 统一一种写法（建议全写 `768P` 或全写 `720p`，并把 `commands.md` 的写法表改成以 manifest 为准）。 |
| M5 | medium | S3-05 | seg-S3 | **落点字幕仍未重排（第 3 次原样未修，且 S3-05 改提示词后 S5 没有跟着重装）**：`subtitles.srt`（17:32）仍是 12 条，末三句 57.0–57.8（**0.8s**）/57.9–58.6（**0.7s**）/58.6–59.9（1.3s）：**2 条低于单条 ≥1.0s 可读下限**，第 11→12 条**零间隙**，末句说完距片尾 0.1s，「并排纸杯/白汽/锅盖留缝」没有一拍安静。`master.subtitles.entries=12` 亦未改 | 首选（不动素材）：并成 **2 条** —— 57.2–58.5「再坐会儿。趁热。」（单行 6 字）+ 58.5–60.0「最后一单，我请。」（1.5s），`subtitles.srt` 改 11 条、`master.subtitles.entries=11`、`preflight.srt_entries=11` 同步；备选：S3-05 由 3s→4s（总 61s，两平台区间内），三句各 1.3s 并留 0.3s 尾白。**两种都不需要重生成素材**；若采纳 H1 的「两只纸杯并排」静帧落点，正好与 M5 合并做一次 S5 重装。 |
| M6 | medium | GLOBAL | seg-S3 | **修复只改了「事实」，没改「记账」，跨文件口径互斥**：① `10-script.json` L78 / `10-script.md` L79 仍写「重新煮一串…把**第二只纸杯**又往前推了推」，与已修的「只留一只新杯」互斥（上一篇修法④未执行）；② `manifest.json` L676 `upstream_pending` 仍记 S3-05 high「两杯/两串…反转证据被稀释」、L696 known_limits 仍称「**ABOVE 三条…未修**」——**与 17:45 的事实相反**；③ `30-assets/segments/seg-S3.json` L151/L153 仍要求「**锁死两杯关系**后再整链重跑」，与现行「收走旧杯」方案不同；④ `30-assets/shot-S3-05.json` L35–37 `review_issues` 仍 `status=blocking_upstream`、L53 notes 仍称「本分片未擅改提示词」；⑤ `run.json` L57、`99-summary.json` L180 仍称「regen 尚未回灌」；⑥ `manifest.json.generated_at = 2026-12-16T09:30:19.875Z`（=17:30）**早于**自身 17:45 落盘 | ① 剧本按现行分镜改：`10-script.json` S3.beats[4] / `10-script.md` 第 5 拍改「他把那只没动过的旧杯往地砖左边挪了挪，又把新煮那杯并排放旁边」（与 H1 修法一致）；② manifest 的 `upstream_pending` 删掉 S3-05 high 一条、known_limits 第 2 条改「S3-02/S3-05 起帧与 S3-03 服装双写仍待 storyboard」（别再说「三条未修」）；③ `seg-S3.json` 的 action 改成与现行方案一致；④ `shot-S3-05.json` 的 `review_issues` 标 `closed_by_40-review`（附本报告 H1）；⑤ `run.json` / `99-summary.json` 由 producer 在 CS3 归档时按实况回填；⑥ `generated_at` 重写为真实汇总时刻。 |
| M7 | medium | S1-04 | seg-S1 | **硬币特写仍未排除人民币图样（第 3 次原样未修）**：S1-04 俯拍三枚旧版一元硬币叠放，`negative_prompt` 只有「新版硬币, 纸币, 硬币散落」；`20-shots/scene-S3.json` S3-01（抽屉硬币一摞）同样只有「新版硬币」；本轮逐镜复核：15 镜 negative 中 `国徽` / `中国人民银行` 命中 **0/15**。人民币图样是平台审核敏感项，写实向生成很容易画出可读国徽币 | S1-04 与 S3-01 的 `negative_prompt` 各追加「国徽, 中国人民银行字样, 可读面额数字, 清晰硬币背面图案」；`prompt_zh` 写死「旧版一元硬币，图案磨蚀、边缘发黑、**不出现任何可读文字与国徽**」；真实模式出片后各抽 1 帧复核币面（dry_run 只改提示词，不产生文件）。 |
| M8 | medium | GLOBAL | — | **红果分集仍差 4 件套 + 下集引导（第 3 次未修；S7 未执行属预期，但 G7 前必须关掉）**：`drama` 八件套 **4/8**（缺 `synopsis`/`cover`/`cast`/`genres`）；`episode` 无 `next_hint`，而母版结尾是闭合落点；`drama.total_episodes` 无单一真源（brief 3 / master 3 / 99-summary **1**）。**口径提醒**：按 `roles/qc-reviewer.md` §7「红果缺剧集信息 → high」，**S7 一出包若仍 4/8，本项直接升 high 且 G7 fail** —— 本轮不升是因为包还不存在 | S7 产 `50-publish/hongguo.json` 时补齐：`drama.synopsis` ≤120 字（建议「凌晨三点，他每天都来买同一串关东煮；追到门口，雨里只有一行进店的脚印。」38 字，末尾加演绎声明）；`cover` 3:4 1080×1440、大字 ≤10 字（建议「只剩一串」4 字）；`cast` 2 人（阿哲 / 客人，AI 生成）；`genres` 3 个（悬疑 / 都市怪谈 / 反转）；`episode` 段补 `hook` 与 `next_hint`「下一集：三年前的监控」（若要落画面，用母版末 2s 静帧字卡承载，总 62s，仍在两平台区间）；`total_episodes` 统一取 brief 的 3，并把 `99-summary.json` L18 的 1 改掉，或写「3 集系列第 1 集（连载中）」。 |
| L1 | low | GLOBAL | — | 抖音包 4 要素未产出：`50-publish/` 空目录，无 `title_options`（3–5 个 ≤20 字）/ `description`（≤80 字）/ `hashtags`（3–5 个）/ 封面大字（≤8 字） | S7 补齐并守口径：标题候选避开直陈死亡；`description` 首行放剧情演绎声明；话题 3–5 个（#悬疑短剧 #都市怪谈 #反转）；封面大字 ≤8 字不剧透（如「只剩一串」）。 |
| L2 | low | S1-01 | seg-S1 | 前 3 秒钩子仍偏弱：0–3s 只有白汽 + 手臂 + 唯一一串，无正脸/字卡/反常预告；首句台词 7.5s 才出；墙钟 2:58 到 S1-02（4–7s）才出现 | S7 写抖音 checklist 第 2 项时附证据句「0–3s 锅内仅剩唯一一串（减法钩子）」；若要加强，S1-01 前 3 秒叠 3–6 字悬念字卡（如「只剩一串」），距顶 ≥180px、避开底部 250px / 右侧 130px。 |
| L3 | low | GLOBAL | — | `total_planned` / `total_episodes` 三处不一致：`00-brief.json` L17 = 3、`master.json` L55 = 3、`99-summary.json` L18 = **1**（红果必填字段，后续会被 publisher 直接抄进包） | 以 brief 为唯一真源（3），`99-summary.json` 由 producer 重生成；`hongguo.json` 的 `drama.total_episodes` 写 3 或 1 必须与 `publish.md` 的「连载中/单集」表述一致。 |
| L4 | low | GLOBAL | — | 封面无产物：只有 3:4 / 1080×1440 规格与「大字上限 8/10」口径，无封面 prompt、无大字文本、无剧透判定 | S7 出 `cover.prompt`（沿用 `sf-02` 冷调霓虹 + 窗边空凳，不出现客人正脸/不出现两只杯），大字 ≤8 字（抖音）/≤10 字（红果），落到 `publish.md` 前先自查「不剧透反转」。 |
| L5 | low | S1-05 | seg-S1 | 6s 内 4 句台词（伞呢？/忘店里了。/外面下着呢。/不远。），字幕 1.3/1.3/1.2/1.3s，间隙仅 0.1s，贴着可读下限；干鞋揭示没有一拍留白 | 可与 M5 合并一次重排：把「伞呢？」并入 S1-04 尾（付钱推杯时问更顺），S1-05 只留后三句并放宽到 1.6s/句；总数仍 11–12 条，不动时间轴。 |
| L6 | low | GLOBAL | — | 单集 60.0s 贴死红果 60–180s 下限（余量 0s）；真实通道若只给 6s 原生档再裁到 3/4/5s，可能掉到 59.x 被判「单集时长不合规」 | 出片后 ffprobe 验 `format=duration`；<60.0 则按 M5 把末条字幕延到 60.0s 并给 S3-05 加 0.6s 尾帧定格（总 60.6s）；仍不足时 `publish.md` 写「首集特例提交」。 |
| L7 | low | GLOBAL | — | 剧情演绎声明与备案/版权声明仍无落点：`master.notes` 只说「由 publisher 放进发布包」，无位置；`50-publish/` 无对应字段 | `publish.md` 合规三件套第 1 条写死：抖音简介首行「本故事纯属虚构，剧情演绎」、红果 `drama.synopsis` 末尾同句；预留「备案号 / 版权声明 / 授权链」三行，无备案号时写明「仅抖音单条首发，红果待备案」，`hongguo.status` 保持 `draft`。 |
| L8 | low | GLOBAL | — | `master.platforms.douyin.ok=true` / `hongguo.ok=true`，但 `master-douyin.mp4` / `master-hongguo.mp4` 均不存在（notes L89 已说明 dry_run，但 `ok` 字段本身会被下游脚本误读为「文件就绪」） | 把两个 `ok` 改为 `false` 并加 `status: "pending"`（或改字段名 `spec_ok`），出片后由 editor 改为 `true` + `measured_bitrate_mbps` / `duration_measured`。 |
| L9 | low | S3-05 | seg-S3 | 「重新煮一串」的原料来源仍未交代：S1 已把锅里最后一串卖出，S3-05 现改成「夹起锅里**那唯一一串**」，但「锅里为什么又有一串」没给来源，稀缺感与「接下这个班」的仪式感被摊薄 | H1 修法落地时顺带补半句：他先从上柜不锈钢料盒里抽出一串生萝卜（`refs.props` 已含 radish，无需新增资产），再夹进锅；或剧本 S3.beats[4] 补「他从料盒里又抽出一串」。 |

---

## 五、给 qc-aggregator 的映射建议

- 本维度返回：`dimension=platform`、`score=7`、`publish_ready=6`、`blocking=[H1 一条，跨维]`、`regen_shots=[]`（platform 自身项全部可在提示词/命令/SRT/文案层修掉，不需要重生成素材）。
- `scores.compliance` 取 **7**（= 2 + 1 + 1 + 1 + 2），`scores.publish_ready` 取 **6**；两项都能在本文 §二 逐格复算到文件行号。
- **blocking 去重口径（重要）**：H1 与 visual 的 `anchor_check.props`（若本轮 visual 仍判 fail）**同源**，合并时**只保留 1 条**；同时**必须说明**它**不是**上一轮那条「两杯/两串」high 的重复 —— 那条在 17:45 的修复里**已经关闭**（数量口径核实通过），本条是修复动作新引入的「形态/首帧/物证」互斥。若 aggregator 把两条都留，会把「修好一半」误记成「没修」。
- M1/M2/M3/M4/M7 为 `GLOBAL` 或单人镜提示词层，按上一轮口径**不进** `regen_shots`；M5、M6 带 `S3-05` / `seg-S3` 字样但修法在**字幕、剧本、台账**层，**不需要重生成视频**；H1 改完提示词后真实模式需从 S3-05 起整链重跑 `seg-S3`（dry_run 无成本）。
- ⚠️ 合并提醒：`max_review_rounds=2` 已用尽（`99-summary.json` L133–134），本轮是**修复后的定向复审**，按 `roles/qc-reviewer.md` §9 应**直接进 CS3 人工终审**，不要再开自动化第 5 轮；CS3 需要看的三件：① H1 改完的 S3-05 提示词与两杯落点；② M1 的 ASS 字幕样式与三帧截图；③ M2 的 BGM 音轨（`ffprobe` 有 audio stream、-14 LUFS、双声道）。

## 六、下一步（只提示，不改上游）

1. **storyboard（优先级最高）**：按 H1 首选改 `20-shots/scene-S3.json` S3-05 四处（删「捏扁/围裙口袋/桌面」、旧杯留在画面、首帧写「凳面上放着旧杯」）；同时按 M6① 把 `10-script.json` / `10-script.md` 的「第二只纸杯」改掉。**只动提示词与剧本文字，dry_run 零成本。**
2. **editor（S5）**：按 M5 把末三条并成两条（12→11 条，`master.subtitles.entries` 同步）；按 M1 转 ASS 重烧字幕；按 M2 插 BGM 混音并把 loudnorm 移到 amix 之后；按 M3 给抖音分支补 `-maxrate 12M -bufsize 24M`。四项都只改 `35-edit/` 与 `35-master/` 的命令与 SRT。
3. **asset-sum**：按 M6②③④ 清 `upstream_pending`、改 `seg-S3.json` 的 action、把 `shot-S3-05.review_issues` 标关闭，并重写 `manifest.generated_at`；按 M4 统一 15 镜 `resolution` 写法。
4. **publisher（S7）**：产出 `50-publish/douyin.json` + `hongguo.json` + `publish.md`，补齐 M8 的四件套与 `next_hint`、L1 的文案四要素、L4 的封面、L7 的演绎声明与备案占位；`status` 先 `draft`，等 M1/M2/H1 复核通过再改 `ready`。
5. **producer**：`run.json` / `99-summary.json` 按实况回填（含 L3 的 `total_planned` 与 M6⑤ 的「尚未回灌」表述），`checkstops.CS3` 由 `pending` 转人工处理记录。
6. **复审（CS3 人工）只看五件事**：S3-05 两杯落点静帧 + 提示词；字幕 ASS 三帧截图；`ffprobe` 音轨/响度/双声道；红果八件套 + `next_hint`；标题/封面/演绎声明三处文案。
