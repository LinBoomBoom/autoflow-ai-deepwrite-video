# S4 · 平台 / 合规维度复审（platform）· 第 4 轮（repair2 复审验证轮）

| 项 | 值 |
|---|---|
| run | `20261215-1540-night-store` |
| 审查维度 | platform（竖屏 9:16 / 时长 / 前 3 秒钩子 / 标题文案合规 / 字幕配音可行性 / 合规护栏 / 发布就绪） |
| 轮次 | **第 4 轮**（上一轮 verdict=revise，compliance 6 / publish_ready 5） |
| 复审时间 | 2026-12-15 17:00（+08:00） |
| 审查员 | qc-platform（repair2 复审） |
| 唯一契约 | `docs/00-contract.md` §4.4（manifest 三值）、§4.5（review 冻结 / `scores.*<6` 必须 revise）、§5（门禁顺序）、§6（单价） |
| 平台基准 | `00-brief.json`：douyin、9:16、duration_sec=54、audience=18-30、budget_cny=60、dry_run=true |
| 本轮实测输入 | `10-script.json`（16:32）、`20-shots/scene-S1.json`（16:52:35）、`scene-S3.json`（16:52:16）、`20-shots.json`（16:52:40，`merged_at=2026-12-15T08:52:40.261Z`）、`30-assets/shot-S1-01.json`/`shot-S3-03.json`（16:56:03）、`manifest.json`（16:57:21）、`commands.md`（16:59:54）、`50-publish/`（空，0 文件） |

## 0. 诚实性声明（先读这段）

- `dry_run=true`：`manifest.json` 14/14 镜 `status="mock"`、`cost_cny=0`、`total_cost_cny=0`；全 run 目录媒体文件（`.mp4/.png/.jpg/.webm/.mov`）实测 **0 个**。本轮未执行任何命令，未调用付费接口，未把 mock 写成已生成 mp4。
- 本报告全部为**工件级 / 文本级 / 命令级**审查。凡只能靠成片的（口型对齐、封面好看、合影两张脸可辨）一律 `low` 并标「待真实生成后复核」。
- **按 dry_run 口径不因「没有真实 mp4」扣分**：publish_ready 的扣分点全部是「工件看得见地缺 / 命令与声明对不上」，不是「没视频」。
- 只写本文件；`team/`、`docs/`、`config/`、`briefs/`、`50-publish/` 与任何上游镜头文件均未改动。

## 1. 结论

| 项 | 值 |
|---|---|
| 维度 | platform |
| compliance | **6 / 10**（2+1+1+1+1，逐项证据见 §3） |
| publish_ready | **5 / 10**（2+2+1+0+0，逐项证据见 §4） |
| 结构化返回 score | **5**（取 publish_ready，见 §9；compliance 实为 6，不虚报为 5） |
| 是否 blocking | **是**：`publish_ready=5 < 6`（契约 §4.5「`scores.* < 6` 必须 revise」）。**无 high issue** |
| 本维度 verdict | **revise** |

**一句话结论：上一轮 3 条 platform high 全部真修复了，而且是「按层修到底」修的——`S3-03` 五层同源改成 25 岁长袖工牌、`S3-02/04/05` 的分镜层与首帧来源回写完成、`S1-01` 收敛成单一版本（4s/中景/空纸杯/门外干衣人/首帧必需），`20-shots.json` 的 `merged_at`（16:52:40）已晚于三份场景分片，三层文字与首帧串本轮实测**逐字段一致**（脚本核对 0 处差异）；任务给的道具硬约束（全片唯一一串白萝卜：开场在锅里、S1-01 纸杯为空、S1-04 才插进杯）在五层工件里全部成立。剩下没关的是另外两团：`S2-01` 命令仍 6s 直落不裁剪（注释承诺「6s→4s」但代码里 `ffmpeg` 命中 0 次）、`S2-03` 仍是 `Copy-Item` 静默兜底；以及**字幕/配音方案与合规护栏两块整块为 0**（「剧情演绎 纯属虚构」在非评审文件里 grep 0、品牌/商标负向 1/14、无曲源授权口径、`50-publish/` 仍空）。这三团都属「不重出画面也能修」的工件缺口，但它们没修，所以 publish_ready 不能给过。**

## 2. 上一轮 platform blocking 逐条核对（本轮核心任务）

依据：`40-review/review.json` L15–L19 的 5 条 platform blocking；同文件 L229–L321 的 16 条 platform issues（3 high / 8 medium / 5 low）一并核对。

| # | 上一轮 blocking（`review.json` 行） | 本轮实测证据 | 判定 |
|---|---|---|---|
| 1 | `platform:S1-01` 开场两版并存（分镜层 5s 大远景空店无首帧 / 资产层中景含门外干衣人），前 3 秒与封面来源不可锁定（L15） | 分镜层已收敛到资产层：`20-shots.json` L36–L44 为 `duration_sec:4`、`shot_size:"中景"`、`prompt_zh`「阿哲右手把一只空纸杯放到冷白台面上，杯口空着、杯里什么也没有…门外雨棚下站着一个衣料全干的人…他没有推门」、`first_frame.required:true`；`scene-S1.json` L7/L8/L10/L15 与之一致；`manifest.json` L13–L14 同画面 + i2v 6s→`ffmpeg -t 4` 硬裁；`commands.md` §4.1（L99–L120）已改成 `i2v · MiniMax-H3 · 4s`、首帧读 `20-shots.json`、验收点①明写「纸杯必须是空的」；脚本核对 `scene-S1 与 20-shots` 的 `duration_sec/shot_size/prompt_zh/prompt_en/negative_prompt/model_hint/est_cost_cny/first_frame/last_frame` **0 处不一致**；`merged_at` 16:52:40 > `scene-S1.json` mtime 16:52:35 | ✅ **已关闭** |
| 2 | `platform:S3-03` 资产层与命令层仍「38 岁短寸短袖无工牌」，根因镜未修；分镜层 S3 四镜 12 处 38 岁（L16） | `shot-S3-03.json` L9 已改为「【人物锚…】阿哲：25 岁，黑色短发，深蓝色长袖工装，袖口挽起，左胸工牌」+ 英文 `a 25-year-old male clerk with short black hair, wearing a dark navy long-sleeve work uniform with the cuffs rolled up and a name badge on his left chest`；`manifest.json` L134 `prompt_used`、L135 `command` 内 `$ip` 首帧串同一套 25 岁长袖工牌；`20-shots.json` L303/L304/L308、`scene-S3.json` L56–L61 同锚；`commands.md` §4.12（L355–L376）画面行与验收点①「25 岁长袖工装锚点不变」；脚本实测「38 岁/38-year-old」在 `20-shots.json`、`scene-S3.json`、`manifest.prompt_used`、`commands.md` 命中 **0**（`manifest.command` 唯一命中是 S3-04 注释里的历史说明「前两版（38 岁/约 60 岁锚）作废」，不是生成文本）；四镜 `negative_prompt` 均含「换脸, 年龄不符, 服装变化, 短袖, 无工牌」；本镜裁剪已改硬失败（L135：`throw 'ffmpeg not found: refuse to ship 6s as 3s'`，`Copy-Item` 0 命中） | ✅ **已关闭** |
| 3 | `platform:S3-04` 分镜层屏保合影仍「38 岁阿哲 + 约 60 岁」，与资产层 25/47–50 互斥，反转镜两版并存（L17） | `20-shots.json` L327（`prompt_zh`）、L328（`prompt_en`）、L336（`last_frame.prompt`）全部为「阿哲 25 岁…左胸工牌 / 右边那位客人约 47–50 岁，灰白短发，穿与本店同款的深蓝色长袖工装、左胸同款工牌，两张脸都看得清」；`scene-S3.json` L79–L90 逐字同源；`manifest.json` L145–L146（`prompt_used` + `command` 的 `$lp` 末帧串）同锚；`commands.md` §4.13（L378–L402）画面行已删 60 岁、首尾帧统一读 `20-shots.json`；脚本实测 `old_anchor`（38 岁/短寸/short cropped/around 60/约 60）在 14 镜 **0 命中** | ✅ **已关闭** |
| 4 | `scores.compliance=5 < 6`（L18） | 该条是上一轮把 platform 单值 `min(compliance, publish_ready)` 写回四分数后产生的**幽灵项**，不是新的合规事实。本轮按证据重打：合规 5 项 = 2+1+1+1+1 = **6**（§3 逐项可复算），2 分档的「违规内容」项本就成立 | ✅ **已关闭**（compliance 记 6，不再是 blocking） |
| 5 | `scores.publish_ready=5 < 6`（L19） | 本轮重打仍 **5**：字幕/配音方案 0 分、合规护栏 0 分、母版与时长口径只回收到 1 分（`S2-01`/`S2-03` 未修）。证据见 §4、§5 | ❌ **未关闭** |

### 2.1 同批 16 条 platform issues 的关闭状态（供 aggregator 对账，不重复计分）

| 上轮 issue（`review.json` 行） | severity | 本轮状态 | 证据 |
|---|---|---|---|
| S1-01 开场两版并存（L229） | high | ✅ 已关闭 | 见 §2 #1 |
| S3-03 锚点未修（L233） | high | ✅ 已关闭 | 见 §2 #2 |
| S3-04 反转镜两版（L239） | high | ✅ 已关闭 | 见 §2 #3 |
| S3-03 裁剪静默兜底（L245） | medium | ✅ 已关闭 | `manifest.json` L135 改 `throw`，`Copy-Item` 0 命中，补 `ffmpeg -t 3` + 字节校验 |
| S2-01 声明 4s、命令 6s 无裁剪（L251） | medium | ❌ **未关闭** | `manifest.json` L58：`duration=6`，全文 `ffmpeg` 命中 **0**，`curl ... -o $out $dl` 直接落盘；同期注释写「按 6s 出片后裁到 4s」→ 注释与命令自相矛盾；`commands.md` §4.5（L193–L214）却写 `--duration 4` |
| S2-03 `Copy-Item` 兜底（L257） | medium | ❌ **未关闭** | `manifest.json` L80：`if(Get-Command ffmpeg …){ ffmpeg -t 3 } else { Copy-Item $raw $out -Force }`，无 ffmpeg 时仍把 6s 当 3s 交付 |
| S3-02 / S3-05 分镜层未回写（L263） | medium | ✅ 已关闭 | `20-shots.json` L279–L285 / L351–L357、`scene-S3.json` L33–L44 / L102–L113 均含逐字 25 岁长袖工牌锚；`negative_prompt` 四镜统一加「短袖, 无工牌」 |
| commands.md 与 manifest 两套命令/旧人物（L269） | medium | ⚠️ **部分关闭** | 画面行与索引已对（`commands.md` L13、§4.1 L99–L120、§4.11–§4.14 全 25 岁、`38 岁`命中 0，合计改 54s / ¥25.56）；但 `S2-01` 时长口径仍两套（manifest 6s→需裁 / commands.md 直接 `--duration 4`），且 `S1-01` 预估 ¥2.00 与 `manifest` 注释「约 ¥3.00（6s）」不一致 |
| 合规护栏四件缺（L275） | medium | ❌ **未关闭** | ①「剧情演绎 纯属虚构」：全 run 非评审文件 grep **0**；②品牌/商标/店招负向：`20-shots` 14 条中仅 `S1-01` 命中（**1/14**）；③14 条 `bgm_mood` 无曲源、`50-publish/` 无 `music_source` 落点；④`50-publish/` 仍 **0 文件** |
| S1-03 5s 排 3 条字幕（L281） | medium | ❌ **未关闭** | `20-shots.json` L98 仍「客人：老样子。／阿哲：三块了。／客人：嗯。」；同镜画面只有「阿哲深蓝色工装的手臂」（L87），「三块了」仍无口型载体 |
| S3-04「坐会儿。」未标画外（L287） | medium | ❌ **未关闭** | `20-shots.json` L338 仍为裸文本 `"坐会儿。"`；`scene-S3.json` L90 同；画面是俯拍手与前臂（L327），无嘴 |
| S1-04 证据位偏低（L293） | low | ❌ 未关闭 | `20-shots.json` L111 仍写「画面左下…画面右侧…」，未改「中部偏左/中部偏右」 |
| 47.3% 时长无对白、无字卡（L299） | low | ❌ 未关闭（现 **46.3%**） | 无台词 7 镜 25s / 54s；全 run 无字卡/图文层规划 |
| 母版规格缺位（L305） | low | ❌ 未关闭 | 14/14 仍 `720p`（命令 768P），无 1080×1920 成片计划；无 `publish.json.duration_sec` 实测口径 |
| 封面无独立设计（L311） | low | ⚠️ **部分关闭** | 封面**来源**已唯一可锁（`S1-01` 只剩一版，见 §2 #1）；但 `50-publish/` 仍 0 文件，无封面 prompt/大字/安全区 |
| 账实不同步（L317） | low | ❌ 未关闭 | `run.json` L41 仍「S4_review failed / compliance=5」、L27 仍「合计 55s / 预估 ¥27.1」；`99-summary.json` L96 仍写「S3-03 仍是 38 岁·短寸·短袖·无工牌…分镜未回写」；`40-review/summary.md` L3 同 —— 三处均与本轮 16:52–16:59 的实际工件相矛盾 |

**对账小结：上一轮 3 条 high 全部关闭；12 条 medium 里 3 条关闭、1 条部分关闭、4 条未关闭（S2-01 / S2-03 / 合规护栏 / 字幕密度 / S3-04 画外，按条目计 5 条）；5 条 low 里 0 条完全关闭、1 条部分关闭。**

## 3. compliance 评分表（5 项 × 0/1/2 = 10）

| # | 项 | 分 | 判定依据 |
|---|---|---|---|
| 1 | 违规内容 | **2 / 2** | 全片虚构悬疑反转；死亡只用「褪色白花 + 锈铁牌（擦痕）」暗示，无尸体/血腥/自伤/涉政/低俗/引战；10 句台词全是买卖与天气；`10-script.json` L2 的 logline 含「死在店门口」，但 logline 不进画面、不进发布文案 |
| 2 | 版权风险 | **1 / 2** | 无知名 IP、无影视片段、无真人真事影射 ✅。但：①品牌/商标/店招负向仍只覆盖 `S1-01`（1/14），`S2-01`（门头+雨棚+货架全景）、`S3-03`（店门口全景）这类大景仍裸奔，而 `20-shots` 14 条 `negative_prompt` 实测 14/14 含「文字水印」、仅 1/14 含品牌约束；②14 条 `bgm_mood` 全是情绪词，无一字曲源/授权口径；③`50-publish/` 空，无 `music_source` 落点 |
| 3 | 画幅 / 时长 | **1 / 2** | 声明层完全合规：`prompt_en` **14/14** 含 9:16；`20-shots.json` 合计 **54s** = brief 54s（偏差 0%），单镜 3–5s 全 ≤8s；`scene_count=3`/`shot_count=14` 与分片一致。扣分在命令层仍有一处漏口：`S2-01` 声明 4s，`manifest` 命令 `duration=6` 后直接下载、全文无 `ffmpeg` → 实跑该镜 6s，成片 56s（+2s，超「≤2s」容差）；`S2-03` 无 ffmpeg 时仍兜底 6s 当 3s（条件性 +3s），最坏 59s（**+9.3%**，已回到 15% 门限内 —— 上一轮「最坏 63s / +16.7% 破门限」因 S3-03 改硬失败而不再成立，这条改善应当记入） |
| 4 | 标题 / 封面 | **1 / 2** | `brief.title`「夜班便利店的最后一单」11 字（≤20）、无绝对化/医疗金融暗示/敏感词，合规；封面来源本轮**首次可锁定**（S1-01 只剩一版，见 §2 #1），这是实质进步。但 `50-publish/` 仍 0 文件：无标题三选、无 80 字文案、无话题、无封面 prompt/大字/安全区、无 checklist；本项给 1 不给 2 是因为「发布包」整块仍缺，不是标题有问题 |
| 5 | 字幕 / 配音 | **1 / 2** | 10 句台词全落在有画面的镜（平均 5.4s/句）、单句最长 6 字，适合竖屏硬字幕；14/14 负向含「文字水印」防烧屏 ✅。扣分：无断句表、无安全区约定、无配音方案（音色/语速/是否同期声）；`S1-03` 5s 仍排 3 条（1.7s/条，且「三块了」无口型载体）；`S3-04` 的「坐会儿。」仍落俯拍手部特写且未标画外 |
| | **合计** | **6 / 10** | 2+1+1+1+1。**未上调**：画幅/时长项虽最坏时长回到门限内，但 `S2-01` 的「声明 4s / 命令 6s」是硬对不上，仍按 1 分档；版权与字幕两项无任何新增证据。 |

## 4. publish_ready 评分表（5 项 × 0/1/2 = 10，不因 dry_run 扣分）

| # | 发布就绪要素 | 分 | 现状证据 |
|---|---|---|---|
| P1 | 平台基础参数（9:16 / 总时长 / 单镜上限） | **2 / 2** | `prompt_en` 14/14 含 `9:16`；`20-shots.json` `total_duration_sec=54`（脚本重算 = 54，`scenes[]` 逐场 19+18+17 与 shots 重算一致）；单镜最大 5s ≤8s；`aspect` 与 `00-brief.json` 一致 |
| P2 | 命令可复现与真实性（mock 标注 / cost=0 / 零媒体 / 溯源） | **2 / 2** | 14/14 `status="mock"`、`cost_cny=0`、`total_cost_cny=0`；媒体文件实测 0；`output_path` 已是契约口径 `runs/<runId>/30-assets/<id>.mp4`；每镜命令有 registry 溯源注释、密钥只读 `$env:MINIMAX_API_KEY`、`dry_run=true 现状：以下命令一条未执行` 逐镜声明 |
| P3 | 母版规格与时长口径 | **1 / 2** | 已修好的：`S1-01`（6s→`-t 4`、无 ffmpeg 即 `throw`）、`S3-04`（6s→`-t 4`）、`S3-03`（6s→`-t 3` + `throw 'refuse to ship 6s as 3s'`）、`S3-02`/`S2-04`（`-t 4` 无兜底）。仍未修：`S2-01` 命令 `duration=6` 直落、`ffmpeg` 0 命中；`S2-03` 仍 `else { Copy-Item }` 静默兜底。另：14 镜全 720p/768P，无 1080×1920 母版计划（契约 §6 第二阶段） |
| P4 | 字幕 / 配音方案 | **0 / 2** | 无字幕断句表、无安全区（抖音底部文案条/右侧互动栏）约定、无配音方案；`S1-03` 3 条/5s 超密度；`S3-04` 画外未标。脚本实测：14 镜 `dialogue` 均为裸文本，无「（画外）」标注 |
| P5 | 合规护栏 | **0 / 2** | ①「剧情演绎 纯属虚构」：全 run 非评审文件 grep **0**；②品牌/商标/店招负向 **1/14**；③无曲源授权口径；④`50-publish/` 0 文件。三项全缺 → 0 分，不给「有 1 处就算有」的人情分 |
| | **合计** | **5 / 10** | 2+2+1+0+0。**没有把「无 mp4 / 720p 草稿」计作扣分**（dry_run 设计如此）；P5 与 P4 是「看得见的方案缺位」，与是否 dry_run 无关 |

**给 5 不是重复上一轮，而是本轮三项实测重算的结果**：P1/P2 满分（这两项确实没退化），P3 回收到 1（4 镜裁剪修好、2 镜未修），P4/P5 仍 0。

## 5. 证据

### 5.1 三层合并一致性（脚本实测，非目测）

| 核对项 | 结果 |
|---|---|
| `20-shots.json.merged_at` | `2026-12-15T08:52:40.261Z`（16:52:40）> `scene-S1.json` 16:52:35 > `scene-S3.json` 16:52:16 → **合并链闭合**，三份分片全部早于合并产物 |
| `scene-S1/S2/S3` ↔ `20-shots.shots` 逐字段比对（`duration_sec/shot_size/prompt_zh/prompt_en/negative_prompt/model_hint/est_cost_cny/first_frame/last_frame`） | **0 处不一致**（14 镜 × 9 字段） |
| `shot_count` / `total_duration_sec` | 14 / 54，与 shots 重算一致；分场 19+18+17=54 |
| 人物锚旧值（`38 岁 / 38-year-old / 短寸 / short cropped / around 60 / 约 60`） | 14 镜 **0 命中**；`scene-S3.json` 0 命中；`manifest.prompt_used` 0 命中；`commands.md` 0 命中 |
| 阿哲锚「25 岁 + 深蓝色长袖工装 + 袖口挽起 + 左胸工牌」 | 14/14 镜涉及阿哲处均带锚串（`S2-02`/`S2-05`/`S3-01` 为客人或无人物镜，不涉及） |
| `manifest.prompt_used` ↔ `20-shots.prompt_en` | **非逐字同源**（同一画面的中英文措辞/断句不同，锚点关键词一致）→ 记为 low（§6 L2），不构成两版 |

### 5.2 道具连续性（本轮任务给的硬约束，逐层核）

| 约束 | 实测 | 判定 |
|---|---|---|
| 全片只有一串白萝卜 | `S1-01`「锅里只剩一串插在竹签上的白萝卜」；`S1-02`「蒸汽后面锅里只剩一串」；`S3-04`/`S3-05` 第二只杯「只有汤、没有萝卜串」；`negative_prompt` 多镜含「两串白萝卜/杯中有萝卜/多余食物/两份关东煮」 | ✅ |
| 开场（S1-01）它必须还在锅里 | `20-shots.json` L39（中文）/L40（英文 `holds only the last radish skewer`）、L44（首帧）、`scene-S1.json` L10/L11/L15、`manifest.json` L13（`道具硬约束：本镜纸杯必须是空的…全片唯一一串白萝卜仍插在竹签上留在锅里`）、`commands.md` §4.1 验收点② | ✅ |
| S1-04 才被插进纸杯 | `20-shots.json` L111「一只冒白汽的纸杯…杯里插着一串白萝卜」；`scene-S1.json` L79；`commands.md` §4.4 验收点②「本镜开始萝卜才在杯里」 | ✅ |
| S1-01 纸杯必须是空的 | 脚本实测 `S1-01` `prompt_zh` 含「空纸杯」与「杯里什么也没有」；英文 `the cup is empty` / `EMPTY paper cup`；负向含「杯中有萝卜」 | ✅ |

### 5.3 时长与命令层

- 声明：`20-shots` 54s（4+5+5+5 / 4+4+3+4+3 / 3+4+3+4+3）、`10-script` 54s（20+18+16）、brief 54s → 偏差 **0%** ✅（注：S1 场 19s vs 剧本 20s、S3 场 17s vs 剧本 16s，分场有 ±1s 漂移，总分对齐）。
- 命令层实测（逐镜 `ffmpeg` / `Copy-Item` 计数）：
  - `S1-01` 4 次 `ffmpeg`、`-t 4`、`Copy-Item` 0 → 硬裁 ✅
  - `S2-01` **0 次 `ffmpeg`**、`duration=6` → 声明 4s 实跑 6s ❌
  - `S2-03` 2 次 `ffmpeg`、`-t 3`、**`Copy-Item` 1 次（else 分支）** ❌
  - `S3-03` 4 次 `ffmpeg`、`-t 3`、`throw` 硬失败、`Copy-Item` 0 → ✅（上一轮遗留已关）
  - `S3-04`/`S3-02`/`S2-04` `-t 4` 无兜底 ✅
- 最坏成片时长：54 + 2（S2-01）+ 3（S2-03 仅在无 ffmpeg 时）= **59s**，对 54s **+9.3%**，在 15% 门限内（上一轮的 63s/+16.7% 已不成立）。

### 5.4 前 3 秒与封面来源（上一轮的 high 本源）

- 0–4s（`S1-01`，本轮 4s）内可读到：雨夜店外雨幕 + 锅内最后一串萝卜的白汽 + 阿哲抬眼 + **雨棚下衣料全干、不推门的访客**（反常）。这是「前 3s 有反常/疑问」的 2 分档信息量，且分镜层、资产层、命令层给的是**同一画面**（§2 #1）。
- 封面：默认取首帧时不再有两版可选；`commands.md` 已把首帧来源统一写成 `20-shots.json` 的 `first_frame.prompt`（§3 公共前置 `New-Frame`，L73–L83）。

### 5.5 静音可读性与字幕

- 有台词 7 镜 10 句；无台词 7 镜合计 **25s / 54s = 46.3%**；四条硬证据（干鞋 `S1-04`、空凳 `S2-03`、白花铁牌 `S3-03`、屏保合影 `S3-04`）全部落在无台词镜；全 run 仍无字卡/图文层规划。
- `S1-03`（5s）3 条字幕、`S3-04` 画外未标（§3 第 5 项、P4）。

### 5.6 合规护栏（逐项实测）

| 项 | 实测 | 判定 |
|---|---|---|
| 虚构声明「剧情演绎 纯属虚构」 | 全 run 非 `40-review/` 文件 grep **0 命中**（评审文件里的命中是我自己引用的要求原文，不算交付物） | ❌ |
| 品牌 / 商标 / 店招负向 | `20-shots` 14 条 `negative_prompt` 仅 `S1-01` 命中（含「真实品牌logo, 店招文字」）→ **1/14** | ❌ |
| 音乐曲源授权 | 14 条 `bgm_mood` 无曲源；`50-publish/` 空，无 `music_source` | ❌ |
| 违禁词（发布文案层） | 无发布文案；标题合规；`title_options` 未生成 | — |
| 9:16 | `prompt_en` 14/14、命令层 `--aspect 9:16`/`aspect_ratio '9:16'` 均在 | ✅ |

## 6. 问题清单（5 medium / 5 low；无 high）

| # | severity | shot_id | issue | fix |
|---|---|---|---|---|
| M1 | medium | `S2-01` | 【未关闭·命令层时长】声明 4s（`20-shots.json` L132），`manifest.json` L58 命令 `duration=6` 后 `curl ... -o $out $dl` 直接落盘，全文 `ffmpeg` 命中 **0**；同段注释却写「按 6s 出片后裁到 4s」→ 注释与代码互斥。实跑该镜 6s，全片 56s。 | 二选一并落到同一层：①（推荐）命令尾补 `if(-not (Get-Command ffmpeg -ErrorAction SilentlyContinue)){throw 'ffmpeg not found'}; ffmpeg -y -loglevel error -i $out -t 4 -c copy $out.trim.mp4; if(-not ((Get-Item $out.trim.mp4).Length -gt 0)){throw 'trim failed'}; Move-Item $out.trim.mp4 $out -Force`，并把注释改成实际命令说明；②若确认通道支持 4s 原生档，则把 `duration=6` 改 `duration=4` 并删掉注释里的裁剪承诺，同时与 `commands.md` §4.5 统一。两者择一后 `manifest.command` 与 `commands.md` §4.5 必须写同一套。 |
| M2 | medium | `S2-03` | 【未关闭·静默兜底】`manifest.json` L80 仍是 `if(Get-Command ffmpeg …){ ffmpeg -t 3 } else { Copy-Item $raw $out -Force }`：本机无 ffmpeg 时把 6s 原件当 3s 交付，且 `status` 仍会记成功。`S3-03` 本轮已改硬失败，本镜成了唯一残留。 | 照抄 `S3-03` L135 的写法：`if(-not (Get-Command ffmpeg -ErrorAction SilentlyContinue)){throw 'ffmpeg not found: refuse to ship 6s as 3s'}` + `ffmpeg -y -loglevel error -i $raw -t 3 -c copy $out` + 字节校验；并在 manifest 该镜补 `trim:{from:6,to:3,ok:true}`，缺字段即判 `failed`。 |
| M3 | medium | `global` | 【未关闭·合规护栏】①「剧情演绎 纯属虚构」在非评审文件 grep **0**；②品牌/商标/店招负向仅 **1/14**（`S2-01` 含门头雨棚的广角、`S3-03` 店门口全景均裸奔）；③无曲源授权口径，`50-publish/` 仍空。 | ①`20-shots` 的 `S2-01`/`S3-03`/`S3-05` 三条 `negative_prompt` 追加「品牌 logo, 商标, 店招文字, 商品包装品牌名, 真实连锁便利店招牌」，`prompt_zh` 同步写「无名小店、招牌无字」；②在 `00-brief.json` 之外的发布模板（S5 的 `publish.json` 字段规划）固定 `description` 结尾「剧情演绎 纯属虚构」、`title_options` 禁用「真实事件/真人真事/根据真实」，并加 `music_source: "平台曲库/已授权原创"`；③三项均为文本改动，不需要重出任何画面。 |
| M4 | medium | `S1-03` | 【未关闭·字幕密度】5s 排 3 条（「老样子／三块了／嗯」≈1.7s/条），竖屏小字读不完即被覆盖；且本镜只露阿哲一只袖子，「三块了」无口型载体。 | 拆句：`S1-03` 只留「老样子。」「嗯。」；「三块了。」移到 `S1-04`（阿哲手/身体在画内、可给画外音）或在 S5 字幕表里标 `（画外）`。同时把「单镜字幕 ≤2 条 / 5s」写成 S5 字幕规范。 |
| M5 | medium | `S3-04` | 【未关闭·台词落点】`20-shots.json` L338 `dialogue:"坐会儿。"` 仍是裸文本，画面是俯拍手与前臂（L327），末帧才抬到下巴 → 台词无口型可按、也未标画外。 | 该镜 `dialogue` 改「（画外）坐会儿。」；`S3-02`/`S3-05` 已写「嘴唇开合」，保持；S5 字幕定位避开右侧互动栏与底部文案条。改字段即可，不必重出画面。 |
| L1 | low | `global` | 客人年龄口径两套：分镜层锚串是「约 47–50 岁」（`S1-01`/`S3-04` 等 5 镜），但 `S1-03`、`S2-02`、`S2-04` 写「50 岁上下 / around 50」，`manifest` 的 `S3-02`/`S3-05` 英文写 `about 50 years old`。与任务锚点「约 47–50 岁」不完全同一串。 | 全片统一为「约 47–50 岁」/ `about 47-50 years old`，一次替换；属措辞修正，不重出。 |
| L2 | low | `global` | 同源与成本口径三处不等：①`manifest` 的 `S1-01` 走「6s 出片→`ffmpeg -t 4`」，`commands.md` §4.1 却直接 `--duration 4`（两套时长请求）；②`S1-01` 预估 ¥2.00（`commands.md` L45/§4.1）vs 分镜 `est_cost_cny 3.0`（`20-shots.json` L54）vs `manifest` 注释「约 ¥3.00」；③合计 ¥29.1（`20-shots`）/ ¥25.56（`commands.md` L60）/ ¥27.1（`run.json` L54）。另 `manifest.prompt_used` 与 `20-shots.prompt_en` 非逐字同源（锚点一致、措辞不同）。 | 以 `manifest.command` 为唯一执行口径回写 `commands.md` §4.x 的模式/时长；成本按「真实档位 × 秒数」统一一张表（含 6s 原生档的情况）并在 `run.json` 记 `est_cny` 口径；`prompt_used` 建议直接由 `20-shots` 的 `prompt_en` + 锚串拼装，禁止手抄。 |
| L3 | low | `global` | 账实不同步：`run.json` L27「14 镜 / 合计 55s / 预估 ¥27.1」、L41「S4_review failed / compliance=5 / regen_shots=[S1-01,S3-02,S3-04,S3-05]」；`99-summary.json` L96 仍断言「S3-03 仍是 38 岁·短寸·短袖·无工牌、S3-02/04/05 未回写」；`40-review/summary.md` L3 同 —— 三处都与 16:52–16:59 的实际工件相反。 | 由 producer 在本轮 S4 定稿后重写 `run.json`/`99-summary.json` 的 `review` 段与 `finished_at`（54s、14 镜、S3-03 已改、blocking 只留 publish_ready/字幕/护栏），不要手改 S4 报告；`summary.md` 随 aggregator 一并更新。 |
| L4 | low | `global` | 发布包仍未落盘：`50-publish/` 0 文件（无 `publish.json`、无标题三选、无 80 字文案、无话题、无封面 prompt/大字/安全区、无 checklist）。封面来源虽已唯一（§2 #1），但没有可交付的封面设计。 | 按契约 §5 的 S5 门禁执行（S4 通过后由 publisher 产出）；封面建议单独出 `S1-04` 干湿鞋并置（不剧透反转），大字 ≤10 字，预留顶部/底部压字区，出图后人工确认。**属 S5 产物，不在 S4 计缺件分**（见 §9 口径说明）。 |
| L5 | low | `global` | 待真实生成后复核（本维度承诺不靠观感，但下列三项只能看出片帧）：①`S1-01` 4s 内「雨中衣料全干、不推门的访客」是否一眼可辨（前 3s 钩子成立的前提）；②`S3-04` 屏保合影两张脸 + 两枚工牌 + 同款长袖工装是否可读；③`S2-05` 门内灯色是否仍残留暖白（提示词层仍是 `warm white interior light`）。 | 出片后抽 `S1-01` 首帧、`S3-04` 首/尾帧、`S2-05` 中间帧各 1 张人工确认；`S2-05` 的暖白光属视觉维度（qc-visual 已提），本维度只记「待复核」不重复计分。 |

**分级统计：high 0 · medium 5 · low 5。B6 自检：同一 `shot_id` 无 ≥2 条 medium（`S2-01`/`S2-03`/`S1-03`/`S3-04` 各 1 条，其余为 global），未触发 B6。**

## 7. 边界与去重（给 qc-aggregator）

- **blocking（本轮 platform 只留 1 条，来自契约 §4.5 的分数规则，不是 high）**：
  1. `platform:publish_ready=5 < 6` —— 两项 0 分：字幕/配音方案整块缺（P4）、合规护栏整块缺（P5：虚构声明 0 命中 / 品牌负向 1/14 / 无曲源）；P3 母版口径扣至 1 的直接原因是 `S2-01` 6s 无裁剪与 `S2-03` `Copy-Item` 兜底。
- **必须删掉的幽灵 blocking**：`scores.compliance=5 < 6`（上一轮 `review.json` L18）。本轮 compliance 实测 **6**，该条是上一轮 platform 单值折算产生的，不是合规事实。若 aggregator 继续把 platform 单值 5 同时写进 `compliance` 与 `publish_ready`，请**只取 publish_ready=5**，compliance 写 6。
- **跨维度同源（只计一次）**：`S2-01` 无裁剪 / `S2-03` 兜底属命令层，qc-visual 若也有同类条目请合并；`S3-04` 画外标注与 qc-story「台词落点」同根因；`S1-03` 字幕密度与 qc-story「台词可拍」同根因；`S2-05` 暖白光属 qc-visual 光线项，本维度不重复计分。
- **不需要重出画面就能关的项**：M1/M2（命令）、M3（负向词/文案模板）、M4/M5（dialogue 字段 + 字幕规范）、L1（措辞）、L2（成本口径）、L3（账）。**本轮没有任何一条 platform 问题需要重生成镜头** —— 这是与上一轮最大的区别。
- **本维度未审**：故事因果/价值转变/台词潜台词（qc-story）；人物肉眼看是否一致、光线质感、可生成性（qc-visual）。`dry_run` 下这些只能按提示词判，本报告未越界。
- **不可用「dry_run 所以不算」**：上面 5 条 medium 全部是工件层可验事实（命令文本、字段值、grep 命中数），与有没有 mp4 无关。

## 8. 复核方式（下一轮照此逐条验，不靠观感）

1. `S2-01`：`manifest.json` 该镜 `command` 的 `ffmpeg` 计数是否 ≥1 且含 `-t 4`，`Copy-Item` 是否为 0；`--duration`/`duration=` 是否与 `20-shots.json` 的 `duration_sec:4` 一致。
2. `S2-03`：`Copy-Item` 是否 0 命中，是否改 `throw`；是否补 `trim` 字段。
3. 合规护栏：非 `40-review/` 文件 grep「纯属虚构」是否 ≥1；14 条 `negative_prompt` 含品牌/商标约束的是否 ≥14（或明确写出「哪些镜不需要」）；`music_source` 是否有落点。
4. 字幕：是否有断句表 + 单镜 ≤2 条 + `S3-04` 是否标「（画外）」。
5. 罚分项是否消失：`20-shots` 四镜是否全「约 47–50 岁」；`commands.md` 与 `manifest` 的时长/成本是否同一套；`run.json`/`99-summary.json` 的 `review` 是否与本轮结论一致。
6. 回归确认（不许回退）：`old_anchor`（38 岁/短寸/around 60）在 `20-shots`/`scene-*`/`manifest.prompt_used`/`commands.md` 仍须 0 命中；`S1-01` 纸杯仍须为空、萝卜仍须在锅里。

## 9. 结构化返回说明

- `dimension = "platform"`，`score = 5`。**该值等于 `publish_ready`（5）**，不是 `compliance`。`compliance` 实测 **6**，在 §3 逐项可复算；若下游需要分列，请用 **compliance 6 / publish_ready 5**，不要用单值 5 去覆盖 `compliance`（上一轮就是这么产生 `compliance 5<6` 这条幽灵 blocking 的）。
- `blocking`：1 条（`publish_ready=5<6`，契约 §4.5）。
- `issues`：10 条（medium 5 / low 5），字段 `shot_id / severity / issue / fix`；无 high。
- `verdict`（若由我出）：**revise** —— 不是因为有 high（本轮 platform high = 0），而是 `scores.*` 里 `publish_ready=5 < 6`。
- **口径说明（防门禁环）**：`50-publish/publish.json` 是契约 §5 里 S5 的产物、在 S4 通过后由 publisher 产出，因此本报告**没有**把「publish.json 不存在」单独计为 S4 缺件分（上一轮把它算 0 分会把 S4 锁进「revise → 无 S5 → 无 publish.json → revise」的死循环）。但「字幕/配音方案」与「合规护栏」是 S2/S4 就能写出来的方案性工件，仍按 0 分计，不放水。若 Lead 认为虚构声明/曲源只能由 S5 落盘，请在 `run.json.known_limits` 里记为 S5 carry-over，而不是在 S4 反复 blocking 同一条。
