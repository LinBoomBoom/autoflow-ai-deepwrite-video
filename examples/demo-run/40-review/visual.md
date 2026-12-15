# S4 · 内容自检 / 画面维度（qc-visual）· repair2 复审验证轮

- run：`20261215-1540-night-store`｜维度：**visual**｜本轮性质：**复审验证**（逐条核销上一轮 visual blocking，再按评分表重打）
- 审查对象（只读）：`10-script.json` / `10-script.md`、`20-shots.json`、`20-shots/scene-S1~S3.json`、`30-assets/manifest.json`、`30-assets/commands.md`、`30-assets/shot-*.json`、`00-brief.json`、`40-review/review.json`（上一轮 blocking 全量）
- 唯一写入：本文件。未改动 `20-shots*`、`30-assets/*`、`40-review/` 其它文件，未碰 `team/`、`docs/`、`config/`、`briefs/`。
- **dry_run 诚实性声明**：`manifest.json` L3 `dry_run:true`、14/14 `status:"mock"`（L7 起逐镜）、`cost_cny:0`、`total_cost_cny:0`；`30-assets/` 目录实测**0 个 `.mp4`、0 个 `.png`**（只有 14 个 `shot-*.json` + `manifest.json` + `commands.md`）。本轮未调用任何付费 API、未生成也未观看任何画面，以下全部是**提示词 / 参数 / 命令 / 交叉引用级**核对。凡必须看帧才能定的项一律 `low` 并标「待真实生成复核」。

---

## 结论

| 项 | 值 |
|---|---|
| 维度 | **visual** |
| 分数 | **5 / 10**（人物一致性 1 ／ 景别与节奏 1 ／ 光线与风格 1 ／ 可生成性 1 ／ 真实性与文件 1） |
| 是否 blocking | **是**。B2：`scores.visual=5 < 6`；B6：`S2-01` 同镜两条 `medium`（见问题清单 M-c、M-d） |
| 维度结论 | **`revise`** |
| 上一轮 2 条 visual blocking | **2 条全部已关闭**（年龄锚四层同源、道具「萝卜」连续性已闭合）；但上轮 visual 的 10 条 `medium`（M1–M10）只关闭 2 条（M1、M9），其余 8 条原样未修，另 1 条（S3-03「三年前」）跨轮仍未修，且新增 1 条实质矛盾（N-1） |

**一句话**：这轮上游把「人物锚 + 镜头表 + 出片层 + 命令层」真正打通了——`38 岁短寸短袖` 在画面字段里已被清除（四层画面/提示词字段 grep 0 命中，仅 `manifest` L146 注释留一句历史说明，见 L-j），S1-01 的空纸杯与「萝卜 S1-04 才进杯」也落地，上一轮两条 visual blocking 可以销账；但**分数没有到 6**：客人锚的「右肩背包」在三个实拍镜里一次都没写、S2-05 暖白光、四镜动作超载、S2-01 的 6s 无裁剪与 S2-03 的静默兜底全部原样未动，且 `10-script` 的「他又煮一串」与镜头层「第二只杯只有汤、没有萝卜串」正面对撞。按档位如实打 5 分。

---

## 一、上一轮 visual blocking 逐条核销（已关闭 / 未关闭）

| # | 上一轮 blocking（原样摘录） | 判定 | 证据（本轮复核位置） |
|---|---|---|---|
| V1 | `visual:S3-03` 阿哲仍为「38岁·短寸·深蓝短袖·无工牌」：`20-shots.json`/`scene-S3.json`、`shot-S3-03.json`、`manifest` L134-135、`commands.md` §4.12 五处全错，且该镜未注入任何人物锚点串（high） | **已关闭** | 五处全部改成 25 岁长袖工牌并注入逐字锚串：`20-shots.json` L303 `prompt_zh` / L304 `prompt_en` / L308 首帧；`20-shots/scene-S3.json` L56-61；`30-assets/shot-S3-03.json`（16:56:03 已重写）；`manifest.json` L134 `prompt_used` / L135 `command` 内 `$ip`；`commands.md` §4.12 L362 画面行 + L376 验收点。**画面/提示词字段** grep `/38\s*岁|38-year|短寸|short cropped|around 60|约 60/` **0 命中**；全文唯一残留是 `manifest.json` L146（S3-04 `command` 注释）「属前两版（38 岁/约 60 岁锚）作废后的人工返工轮」这一句**历史说明**，不进入任何 `prompt_used` / 首帧串（见 L-j）。 |
| V2 | `visual:S3-02/S3-04/S3-05` 只在出片层修好，`20-shots.json`(16:01) 与 `commands.md` 画面行(16:39) 仍写 38 岁短袖·约 60 岁；按镜头表回灌会集体回退（同根因 high） | **已关闭** | 分镜层已重合并：`20-shots.json` L279-285（S3-02）、L327-337（S3-04，合影「约 47–50 岁」）、L351-357（S3-05）全为 25 岁长袖工牌；`20-shots/scene-S3.json` L33-38 / L79-88 / L102-107 同源；`20-shots.json` L7 `merged_at 2026-12-15T08:52:40Z` **晚于** `scene-S3.json`(16:52:16) 与 `scene-S1.json`(16:52:35) 的落盘时间 → 合并顺序正确；`commands.md`(16:59:54) §4.11-4.14 L339/L362/L385/L411 画面行、L13 已同步 25 岁长袖；L73/L93 声明帧图统一取 `20-shots.json` 的 `first_frame/last_frame`，而该表本轮已改对 → 「出片 25 岁、出首帧 38 岁」的错位消除。 |
| X1 | `story:S1-01` 开场把全片唯一一串萝卜提前装进纸杯，与 S1-02「锅里只剩一串」、S1-04「把萝卜插进纸杯」自相矛盾（high） | **已关闭** | `20-shots.json` L39「右手把一只空纸杯放到冷白台面上，杯口空着、杯里什么也没有」+「锅里只剩一串插在竹签上的白萝卜」；`manifest.json` L13 同文并附「道具硬约束：本镜纸杯必须是空的……萝卜插进纸杯只发生在 S1-04」；`commands.md` L106 画面、L120 验收点①同口径；萝卜只在 S1-04 进杯（`20-shots.json` L111、`manifest.json` L46），S2-02 客人杯里仍是同一串（L159），S3-02 杯里仍是一串（L279）。**任务给的三条道具约束逐条成立。** |
| X2 | `platform:S3-03` 资产层与命令层仍「38岁短寸短袖无工牌」 | **已关闭** | 同 V1；`manifest.json` L134-135、`commands.md` L362 均已换锚。 |
| X3 | `platform:S3-04` 分镜层屏保合影仍「38岁阿哲+约60岁」 | **已关闭** | `20-shots.json` L327「左边是阿哲，25 岁……右边是那位客人，约 47–50 岁……同款深蓝色长袖工装、左胸同款工牌」；`scene-S3.json` L79/L88 同文；`commands.md` L385 画面行同文。 |
| X4 | `platform:S1-01` 开场两版并存（分镜层 5s 大远景空店无首帧 / 资产层中景含门外干衣人） | **已关闭** | 现在只有一版：`20-shots.json` L36-56（4s·中景·三脚架固定+极缓慢推近·`first_frame.required:true`·首帧含门外干衣人·`model_hint:primary`·`est_cost_cny:3.0`）= `manifest.json` L13-14（i2v、6s 出片 `ffmpeg -t 4`、首帧串同源）= `commands.md` §4.1 L99-120（同模式同时长同首帧来源）。 |
| — | `scores.compliance=5<6`、`scores.publish_ready=5<6` | **不在本维度** | 这两项由 qc-platform 打分，本报告不代填、不代判。 |

**核销结论**：上一轮 visual 维度的 **2 条 blocking 全部关闭，0 条未关闭**；连带 4 条跨维度 blocking（story/platform 名下、但根因在画面）也已关闭。**但 blocking 关闭 ≠ 可 pass**：上轮挂着的 10 条 visual `medium`（M1–M10）只关了 2 条（M1 三套画面＋萝卜、M9 S3-04 分镜回写＋裁剪），**M2 / M3（背包部分）/ M4 / M5 / M6 / M7 / M8 / M10 全部原样未修**，另 S3-03「三年前」信息缺失仍未修，并新增 1 条实质矛盾（N-1）。见第四、五节。

---

## 二、评分表（5 项 × 0–2 分，合计 10）

| 项 | 上轮 | 本轮 | 判据（角色 §4.2 档位，可复算） |
|---|---|---|---|
| 人物一致性 | 1 | **1** | **进步**：阿哲锚「25 岁·黑色短发·深蓝色长袖工装·袖口挽起·左胸工牌」已逐字注入 14/14 镜，四层（`20-shots` / `scene-*` / `shot-*.json` / `manifest`）同源，画面字段 `38 岁/短寸/短袖/无工牌` 全清（grep 0）。**不能给 2**：① 客人锚的「右肩背包」在客人实拍三镜 `S1-03`(L87)/`S2-02`(L159)/`S2-04`(L207) **一次都没写**，只有 S1-01 门口与 S3 锚串里有 → 观众在近景里看到的是「没有背包的客人」；② 客人年龄串不统一：锚是「约 47–50 岁」，而 `manifest.json` L123/L145 的中文锚串写成「约 50 岁」、L156/L35/L68/L90 英文写 `about 50 years old` / `a man around 50`，同一份交付里三种字面 → 命中 1 档「有 1 处漂移」。补完背包 + 统一年龄串即可上 2。 |
| 景别与节奏 | 1 | **1** | 景别梯次本身合格：中景/中景/近景/特写｜全景/中景/特写/近景/中景｜特写/中近景/全景/特写/中近景，14 镜无三连重复。**不能给 2**：① `S1-01` 与 `S1-02` 相邻**同为中景、同为推近**（`20-shots.json` L37/L38 vs L61/L62），开场两镜剪起来是「同一个机位往前推两次」；② 三处剪接断链一条未修：S1-02 揭锅盖 → S1-03 客人已站柜台前（**缺「推门进店」**，全片第一处反常无画面承载）、S2-02 纸杯「端端正正」→ S2-04 要扶正「歪倒」的杯（**缺被碰歪的一帧**）、S3-03 在门外 → S3-04 已在柜台内（**缺回店**）。按「大体有变化」= 1。 |
| 光线与风格 | 1 | **1** | 13/14 镜统一冷白灯管顶光 + 红绿霓虹 + 冷蓝／冷青，与 `00-brief.json` L10 `style`「写实电影感，冷色调，手持微晃，霓虹反射」吻合；S1-01 新版把「冷白灯管从头顶打下硬光」写进正向串（`20-shots.json` L39）。**扣分项原样未修**：`S2-05` 仍是「门内**暖白**灯光 / **warm white** interior light」（`20-shots.json` L231/L232），同段又写 `cool teal grade`，`manifest.json` L101、`commands.md` L294 三处照抄 → 全片唯一强恐怖点（门自己合上）冷暖自打脸，按「单镜行、组接突兀」= 1。 |
| 可生成性 | 1 | **1** | 加分项：S1-01 的「干」写成可校验事实（夹克、背包无雨痕），S1-03 把「右肩、袖口没有一滴水痕」写进正向并在负向反写「肩上有雨滴」，S3-03 白花／锈牌写了颜色与材质。**四镜超载未修**：S1-04（5s 一台面特写＋下摇地面＋纸杯/3 枚硬币/运动鞋水圈/皮鞋干地 4 类主体，`20-shots.json` L111）、S2-04（`whip pan` 回正＋隔玻璃双人＋扶正歪倒纸杯＋唇动，L206-208）、S1-02（首帧「右手抓锅盖提手、锅盖尚未揭开」L68 与正文「双手揭开」L63 互斥，5s 内再叠「蒸汽糊镜」＋「推手机」）、S3-01（t2v 3s 无首帧、`prompt_zh` 写「画面无人物」而收银机自己弹开，L255/L259）。S3-04 已减负（删「屏幕亮起」过程、首尾帧双锁），但屏里两张脸仍是最难的一帧 → 按「部分镜难生成」= 1。 |
| 真实性与文件 | 2 | **1** | **诚实性满分**：14/14 `mock`、`cost_cny:0`、`total_cost_cny:0`、目录 0 个 `.mp4/`.png`，与 `dry_run:true` 自洽，无「`ok` 但文件缺失」（B3/B4 不命中）；`output_path` 在 `manifest.json` L12 等 14 条已改契约口径的相对路径（上轮 L5 ③ 已修；分片 `shot-*.json` 仍是绝对路径，`commands.md` L461 已披露指向同一文件）；S1-01 / S3-03 / S3-04 的裁剪已加 `Get-Command ffmpeg` 显式硬 `throw`（L14/L135/L146），S3-02 用无条件 `ffmpeg`（缺失时会命令报错、非静默，但未与其他三镜统一成显式 guard，L124）。**不能给 2——2 档要求「三值一致、文件可查、命令可复现」，本轮有一项确证不成立**：`S2-01` 镜表 `duration_sec:4`（L132）、`manifest.command` 却 `duration=6` 且下载后**无 `ffmpeg -t 4`**（L58）、`commands.md` §4.5 又写 `--duration 4` → 三处口径不一，按 manifest 执行会交付 6s 却仍记 4s；`S2-03` 仍是 `if(Get-Command ffmpeg){…} else { Copy-Item $raw $out -Force }` 静默兜底（L80），无 ffmpeg 时把 6s 当 3s 落盘；`manifest` 14 条**无 `trim` 记录**；`prompt_used` 有 13/14 条把负向词/元信息/中文核对段拼进正向串（7 处 `negative prompt:`、3 处 `Avoid:`、4 处 `draft`/其中 2 处 `no first frame required`、3 处整段中文画面与首帧说明，见 M-j），与 `20-shots` 无法逐字回指。**为什么不是 0**：`mock` 标注清楚、无伪造 `ok`、命令齐备有溯源注释，落不到 0 档。 |

**合计 = 1+1+1+1+1 = 5 / 10。**

**与上轮 6 分的差异，逐条交代（避免被读成无证据降分）**：
1. 人物一致性仍是 1，但内容变了——上轮扣 S3-03 断链，本轮 S3-03 已修，扣分点换成「客人背包三镜缺席 + 年龄串三种字面」；这是同一档位，不是新加码。
2. 景别/光线/可生成性三项与上轮同档，理由逐条列在表内（全部指向未修的具体行号）。
3. **真实性 2→1 是本轮唯一降档**，依据是上表那条硬证据：`S2-01` 的「镜表 4s / 命令 6s / 另一份命令 4s」与 `S2-03` 的静默兜底，正好命中 2 档「命令可复现」的反面；上轮把同类瑕疵记作 L5「不降档」，本轮按 §4.2 档位字面重算，不沿用宽松口径。**若 Lead 决定沿用上轮宽松口径（真实性记 2），则 visual=6，仍因 B6 判 `revise`，结论不变。**

---

## 三、证据（分数对应哪个文件 / shot_id）

### 1. 人物一致性 1 分的正反证据

- 正面（14/14 同源，可复算）：`20-shots.json` L39（S1-01）、L63（S1-02）、L88（S1-03，写明「25-year-old black-haired clerk」）、L135（S2-01）、L183（S2-03）、L207（S2-04）、L255（S3-01，无人物）、L279（S3-02）、L303（S3-03）、L327（S3-04）、L351（S3-05）——阿哲一律「25 岁 / 黑色短发 / 深蓝色长袖工装 / 袖口挽起 / 左胸工牌」。
- 负面①（背包缺席）：`20-shots.json` L87（S1-03「灰白短发，深灰色旧夹克，两手空着，右肩和袖口干净」）、L159（S2-02「背对门口……肩背一动不动」，无背包）、L207（S2-04「灰白短发，深灰色旧夹克」，无背包）；`manifest.json` L35/L68/L90 三条英文 `prompt_used` 同样无 `backpack`。
- 负面②（年龄串三种字面）：锚「约 47–50 岁」（`20-shots.json` L39/L279/L303/L327/L351）vs `manifest.json` L123/L145/L156 中文锚串「约 50 岁」vs L35/L68/L90 `a man around 50` vs `10-script.json` L32/L86「约 50 岁」。

### 2. 景别与节奏 1 分

- 相邻同景别：`20-shots.json` L37-38（S1-01 中景·三脚架固定+极缓慢推近）与 L61-62（S1-02 中景·固定机位缓慢推近）。
- 断链①：`20-shots.json` L63（S1-02 揭锅盖）→ L87（S1-03 客人已站柜台前），中间无「推门进店」；`10-script.md` L37 第 3 拍「门铃响，老客人站到柜台前」同样没有进门动作。
- 断链②：`20-shots.json` L159（S2-02 纸杯「端端正正立着」）→ L207（S2-04「把歪倒的纸杯扶正」）。
- 断链③：`20-shots.json` L303（S3-03 门外雨棚）→ L327（S3-04 柜台内翻手机）。

### 3. 光线与风格 1 分

- `20-shots.json` L231「门内暖白灯光」/ L232 `warm white interior light` + `cool teal grade`；`manifest.json` L101 原样；`commands.md` L294「一条竖着的暖白光」。
- 对照：其余 13 镜「冷白灯管」「冷蓝色调 / cold blue」（L39/L63/L87/L111/L135/L159/L183/L207/L255/L279/L303/L327/L351）。

### 4. 可生成性 1 分

- S1-04：`20-shots.json` L111（一台面特写＋下摇地面＋4 类主体）；`commands.md` L177 画面行同样一镜到底。
- S2-04：`20-shots.json` L206 `camera`「手持急甩回正后轻微拖影」、L208 `handheld whip pan settling with slight motion blur` + `straightens the tilted paper cup` + `his lips parting as if speaking`。
- S1-02：`20-shots.json` L63「双手揭开」vs L68 首帧「右手抓着锅盖提手、锅盖尚未揭开」。
- S3-01：`20-shots.json` L255「画面无人物」、L259 `first_frame.required:false`、`manifest.json` L113 command 为 t2v 3s 无帧。

### 5. 真实性与文件 1 分

- 诚实性（支持 2 档的部分）：`manifest.json` L3 `dry_run:true`、14 条 `status:"mock"`（L7/L18/L29/L40/L51/L62/L73/L84/L95/L106/L117/L128/L139/L150）、`cost_cny:0`（L11 等）；`30-assets/` 实测 `.mp4`/`.png` 各 0 个；14 条 `output_path` 均为 `runs/20261215-1540-night-store/30-assets/<id>.mp4`（L12 等）。
- 反证（2 档不成立）：`manifest.json` L58（S2-01）`duration=6`、下载直接落 `S2-01.mp4`、全串 `ffmpeg` 命中 0 次，而 `20-shots.json` L132 是 4s、`commands.md` L197/L207 是 `--duration 4`；`manifest.json` L80（S2-03）`if(Get-Command ffmpeg -ErrorAction SilentlyContinue){ ffmpeg -t 3 … } else { Copy-Item $raw $out -Force }`；14 条 `shots[]` 均无 `trim` 字段；`prompt_used` 污染清单见 M-j。

### 6. 交叉对账（B5 不命中）

`20-shots.json` L4 `shot_count:14` = `manifest.shots` 14 条 = `scene-S1(4)+S2(5)+S3(5)` = `30-assets/shot-*.json` 14 个 → **B5 不命中**。总时长 `20-shots.json` L5 `54s` = `00-brief.json` L6 `54s`（偏差 0%，远优于 ≤15% 门限）= 10-script 三场 20+18+16=54（场级 19/18/17 与剧本 20/18/16 互补，总和一致）。

---

## 四、问题清单（severity / shot_id / issue / fix）

> 标【遗留未修】= 上轮已提出、本轮复查仍在；标【新】= 本轮新增的实质问题（同根因的重复表述不计）。

| # | severity | shot_id | issue | fix（可执行） |
|---|---|---|---|---|
| **M-a** | medium | S1-02 | 【遗留未修】首帧与正文互斥：`20-shots.json` L68「**右手**抓着锅盖提手、锅盖尚未揭开」vs L63「**双手**揭开不锈钢锅盖」；5s 内还要接「白汽糊满前景」＋「把倒扣手机往前推两指」两件事。`manifest.json` L24、`shot-S1-02.json` L9 同文。 | 三处同改：首帧改「双手各抓一侧锅耳、锅盖边缘刚离锅沿、一缕白汽已冒出」；正文压成「揭盖→白汽糊镜」一个动作，「推手机」整句挪进 S1-03 首帧或删。改完重出 S1-02。 |
| **M-b** | medium | S1-04 | 【遗留未修】5s 一镜两个景别＋4 类主体（台面特写→下摇地面：纸杯、3 枚硬币、运动鞋水圈、皮鞋干地砖），全片最硬证据「一种地面有水、一种全干」只分到约 2s（`20-shots.json` L111、`commands.md` L177）。 | 回 S2 拆两镜：S1-04a（3s 俯拍台面：纸杯在右、3 枚硬币居中、最上一枚边缘发黑）＋S1-04b（2s 俯拍地面：「画面中部偏左深色运动鞋鞋边一圈水渍，中部偏右黑色皮鞋周围地砖干燥无水」），合计 5s，`order` 与合并表同步。 |
| **M-c** | medium | S2-01 | 【遗留未修①】门区美术两套布景：`20-shots.json` L135「塑料门帘在雨里轻晃」、L136 `plastic strip curtain swaying`、L140 首帧「塑料门帘溢出」、`manifest.json` L57 三处同文、`commands.md` L200 同文；而 S1-03/S2-05/S3-03/S3-05 的门口只有玻璃门＋门铃绳，同一扇门剪起来必穿帮。 | 删净三处「塑料门帘 / plastic strip curtain」，统一为「双层玻璃门、门内侧门框挂门铃绳」，`negative_prompt` 加「塑料门帘」；同步 `manifest.prompt_used` 后重出 S2-01。 |
| **M-d** | medium | S2-01 | 【遗留未修②】时长三值不一致：镜表 `20-shots.json` L132 `duration_sec:4`；`manifest.json` L58 `duration=6`、下完直接落 `S2-01.mp4`、**无 `ffmpeg -t 4`**（该串 `ffmpeg` 命中 0 次）；`commands.md` §4.5 又用 `--duration 4`。按 manifest 执行会交付 6s 却仍称 4s，全片最坏 56s。 | `manifest.command` 末尾补：`if(-not (Get-Command ffmpeg -ErrorAction SilentlyContinue)){throw 'ffmpeg not found: refuse to ship 6s as 4s'}; ffmpeg -y -loglevel error -i $raw -t 4 -c copy $out` 并校验字节；`manifest` 该条补 `trim:{from:6,to:4,ok:true}`；`est_cost_cny` 按 6s 实算回填 ¥3.00。 |
| **M-e** | medium | S2-03 | 【遗留未修】静默兜底仍在：`manifest.json` L80 `if(Get-Command ffmpeg …){ ffmpeg -t 3 } else { Copy-Item $raw $out -Force }`——无 ffmpeg 时把 6s 原件当 3s 交付且仍记 `mock/ok`。S3-03/S3-04 本轮已改硬 `throw`，只漏这镜。 | 删兜底改 `throw`（照抄 S3-03 L135 的 `if(-not (Get-Command ffmpeg -ErrorAction SilentlyContinue)){throw 'ffmpeg not found: refuse to ship 6s as 3s'}`），补 `trim` 字段。 |
| **M-f** | medium | S2-04 | 【遗留未修】4s 一镜四重负载：`whip pan` 回正＋隔玻璃双人同框＋抬右手扶正「歪倒」纸杯（前置状态从未出现）＋唇动；且用 `his lips parting as if speaking`（像在说话）承载实台词「明天还来。」（`20-shots.json` L206-208、`manifest.json` L90）。 | ① `camera` 改「固定机位，极轻微推近一档，末尾停住」，删 `whip pan` / `motion blur`；② 改「右手食指抵住纸杯沿，把杯子往里侧推正半寸」，`last_frame` 改「纸杯位于窗内窄台面中线」；③ 口型改 `his lips clearly forming the words as he speaks`，或「明天还来。」改画外音；④ 4s→5s（从 S2-05 匀 1s，S2 仍 18s）。 |
| **M-g** | medium | S2-05 | 【遗留未修】① 冷暖自打脸：`20-shots.json` L231「门内暖白灯光」/ L232 `warm white interior light` 与同段 `cool teal grade` 互斥；② 唯一强恐怖点（门自己合上）却 `first_frame.required:false`（L235），门缝幅度不可控（`manifest.json` L101 同文）。 | ① 改「门内冷白灯管光 / cold white fluorescent interior light」，删 `warm white`，负向加「暖黄光, 暖白光」；② `first_frame.required` 改 `true`，prompt 写「玻璃门开到最大，门缝占画面中轴，门内冷白灯线竖着压到地面」；③ 同步 manifest 后重出 S2-05（cheap 档）。 |
| **M-h** | medium | S3-01 | 【遗留未修】证据镜无动因且无首帧：t2v 3s（`20-shots.json` L259 `first_frame.required:false`）却要同镜完成「抽屉弹开＋硬币在金属格＋最上一枚挂水气＋抽屉下沿水渍＋背景锅冒白汽」，`prompt_zh` 写「画面无人物」而收银机自己弹开，会被读成闹鬼。 | `first_frame.required` 改 `true`，prompt 写「俯拍收银台，画面下缘一只湿袖口的手正按在抽屉弹键上，抽屉已弹开……最上一枚挂着一层细密水气」；抽屉弹开交给 `sfx`，镜头只做「极缓下压」；重出 S3-01（cheap 档）。 |
| **M-i** | medium | S3-03 | 【遗留未修】「三年前」在画面里仍拍不到：剧本 `10-script.json` L75 铁牌「刻着三年前的日期」，而 `20-shots.json` L303 只有「锈迹斑斑、表面磨损不平……一圈浅色擦痕」，`negative_prompt` 又含「乱码文字」，`commands.md` L376 验收点⑤ 明写「牌面不得出现可读文字」→ 全片没有任何一镜交出时间信息，S3-04 的旧合影失去时间参照。 | 二选一写进 S3-03：① 加「金属小牌下沿卡着被雨泡烂的悼念卡片、字迹晕开不可读，牌面有一圈未锈浅色擦痕」，并在 S5 用 3 字字卡补「三年前」；② 删负向「乱码文字」，改「牌面凹刻四位数字、只有中间两位清晰」。随 S3-03 同批重出。 |
| **M-j** | medium | global | 【遗留未修，计数修正】正向 `prompt_used` 污染**13/14 镜**（上轮按关键字只数到 7，且漏了 `Avoid:` 变体；只有 S3-05 干净）。两类：① 负向词/元信息进正向串 **10 镜** —— `manifest.json` L24(S1-02)/L57(S2-01)/L68(S2-02)/L79(S2-03)/L90(S2-04)/L101(S2-05)/L112(S3-01) 含 `negative prompt: 文字水印,…`，L35(S1-03)/L46(S1-04)/L123(S3-02) 含 `Avoid: on-screen text, watermark, …`，其中 L68/L90/L101/L112 还带 `720p draft, N seconds`、L101/L112 带 `no first frame required (t2v)`；② 整段中文核对文字进正向串 **3 镜** —— L13(S1-01，3241 字符：人物锚＋中文画面＋道具硬约束＋首帧中文＋两段英文首帧)、L134(S3-03)、L145(S3-04)。中文「negative prompt」「文字水印」「道具硬约束」有被当画面文字/水印生成的风险，同一镜里中英双写又互相稀释，且与 `20-shots` 不逐字同源。 | 出片前统一清洗 13 镜：`prompt_used` 只留「人物锚点串 + `prompt_en` 正文 + 画质/画幅词」；负向词只进负向字段；元信息与中文核对段移到 `command` 注释。加机械校验：**只扫 `prompt_used` / `first_frame.prompt` / `last_frame.prompt` 三个字段**（不扫 `command` 注释，否则会被 L-j 那句历史说明误报），命中 `/negative\s*prompt|Avoid:|draft,|no first frame|中文画面|道具硬约束/i` 即报错，跑不过不许进 S3。 |
| **M-k** | medium | global | 【遗留未修】客人锚的「右肩背包」在客人实拍三镜全部缺席：`20-shots.json` L87（S1-03）、L159（S2-02）、L207（S2-04）、`manifest.json` L35/L68/L90 同样无 `backpack`；只有 S1-01 门口（L39）与 S3 锚串写了。锚要求「右肩背包」，观众在近景里看到的却是一个没有包的人。 | 三镜 `prompt_zh`/`prompt_en`/`first_frame` 各补「右肩斜挎一只深色旧背包，肩带与包面干燥无雨痕」/ `with a dark worn backpack strap over his right shoulder, the pack completely dry`；S2-02 背影镜补「背包鼓在右肩后侧」。随批改，不单独加拍。 |
| **N-1** | medium | global | 【新·实质】道具约束在剧本层被破坏：`10-script.json` L76 / `10-script.md` L71「回到柜台，他**又煮一串**放到对面」，连梗概也写着（`10-script.json` L3 / `10-script.md` L11「回柜台再煮一串」）；而镜头层第二只杯明写「只有汤、**没有萝卜串**」（`20-shots.json` L327、L351；`scene-S3.json` L79、L102；`commands.md` L385、L411）。按剧本重出会凭空多出第二串萝卜，与「全片只有一串白萝卜」的硬约束、以及五个镜头的负向词「两串白萝卜」直接对撞；按镜头表出片又与剧本不符。三层目前靠「表赢了本」勉强自洽，下一轮谁读剧本谁翻车。 | 二选一并三处同改：①（推荐）剧本与梗概改「把锅里剩下的汤盛进第二只纸杯，推到对面」——不新增串，与 S3-04/S3-05 提示词一致；②或保留「又煮一串」，则允许第二串出现，同时删掉 S3-04/S3-05 的「没有萝卜串」与全片负向「两串白萝卜」，并把道具约束改成「两串」。改完在 `20-shots` 与 `10-script` 之间做一次 grep 对账。 |
| **M-l** | medium | S1-03 | 【遗留未修（上轮 M3 ①）】缺「客人推门进店」的过渡：S1-02 阿哲还在揭锅盖（`20-shots.json` L63），S1-03 一开场客人已站在柜台前（L87），全片第一处反常「从雨里来却全干」没有「跨进门」这一画面承载；`10-script.md` L37 第 3 拍同样只有「门铃响」没有进门。 | 新增 S1-02b（3s 中全景）：「玻璃门被推开一半，门铃绳晃了两下，约 47–50 岁、灰白短发、深灰色旧夹克的男人跨进门内侧半步，右肩背包肩带干燥无雨痕，门外雨幕成竖线」；时长从 S1-01（4s→3s）或 S1-04 拆分中匀出，S1 仍 20s 内、`order` 与合并表重算。须回 S2 定，不是就地重出能修。 |
| **L-a** | low | global | 【新·本轮修复引入的字面漂移】客人年龄串三种字面：锚「约 47–50 岁」，`manifest.json` L123/L145 中文锚串「约 50 岁」、L156/L35/L68/L90 英文 `about 50 years old` / `a man around 50`、`10-script.json` L32/L86「约 50 岁」。负向只有笼统的「年龄不符」，没有数值护栏。 | 全片统一为「约 47–50 岁 / about 47-50 years old」，负向加「年龄显老, 六十岁, 55 岁以上」。属文字修正，可与 M-k 同批。**年龄感是否真的偏老：待真实生成复核。** |
| **L-b** | low | S1-03 | 【遗留未修】`last_frame.prompt` 动作主语写错：「画面右缘的深蓝色工装**袖子**往前移了半步」（`20-shots.json` L96）——袖子不会移半步。 | 改「画面右缘的深蓝色工装袖子后面，阿哲的上半身往前倾半步，袖口随之入画一半」。 |
| **L-c** | low | S2-01 | 【遗留未修】`camera` 写「从店内向外跟移半步」（`20-shots.json` L134），但机位实际在门外雨棚下（首帧「雨棚正下方的湿水泥地占画面下半」L140）。 | 改「机位在门外雨棚下，手持轻晃，跟随阿哲出门半步，末尾停住」。 |
| **L-d** | low | global | 【遗留未修】色温口径混用：S2-01/02/04/05 写 `cold teal grade`（L136/L160/L208/L232），其余写 `cold blue color grading`/「冷蓝色调」。 | 全片统一「冷蓝色调 / cold blue-teal grade」，一次替换。 |
| **L-e** | low | global | 【部分修】manifest 口径残留：① `resolution` 14 条全写 `720p`，命令实为 768P（`commands.md` L26 已写映射说明，可接受）；② 14 条无 `trim` 字段；③ `manifest.json` L25（S1-02）`--mode first_last_frame` 但该镜 `last_frame.required:false`、命令无尾帧参数（`commands.md` L15/L128 已改按 i2v 出，属两套口径并存）；④ `shot-*.json` 分片 `output_path` 仍是绝对路径（如 `shot-S1-02.json` L8），与 manifest 的相对路径两套写法。 | 以 `commands.md` 为唯一执行口径，并把 manifest 这几处同步：补 `trim`、S1-02 改 `--mode i2v`、`resolution` 加 `resolution_note`；分片 `output_path` 同批改相对路径，或统一声明「分片只读、以 manifest 为准」。 |
| **L-f** | low | S3-05 | 【遗留未修】「玻璃门开着半扇」缺动因：S2-05 是「门自己缓缓合上」，S3-05 直接「开着半扇」，中间没有门被推开的画面；`sfx` 写「门铃单响」但画面里没有响的瞬间（`20-shots.json` L351）。 | 首帧 prompt 补「玻璃门被从外面推开半扇，门铃绳还在晃，门口雨丝里没有人影」；或把 S2-05 末帧改成「门缝停在一指宽」。 |
| **L-g** | low | S1-04 | 【遗留未修】台词「伞呢？／忘了。」落在无人入画的台面/地面特写上（`20-shots.json` L122），画面里没有嘴也没有上半身，口型无从对齐。 | 按 M-b 拆镜后：「伞呢？」作 S1-04b 画外音，客人「忘了」挪进 S1-03 的 `dialogue`；不拆则删这两句只留 `sfx`。 |
| **L-h** | low | S3-04 | 屏里「两张可辨的脸＋同款工装＋同款工牌＋发黄划痕」在 4s 内是否读得清，只有看帧才知道；本轮仅核了提示词布局（主体压中左 60%、首尾帧双锁、负向「短袖/无工牌」）。 | **待真实生成复核**：先单独出 S3-04 首/尾帧 PNG，逐张确认两张脸与两枚工牌可辨、合影年龄不显老；不可辨则 `duration_sec` 4→5，或合影区 60%→70% 并删「屏幕玻璃映出灯管高光」。 |
| **L-i** | low | S1-01 | 【新·待复核】4s 中景内并列三主体：空纸杯 / 锅里最后一串 / 门外雨棚下的干衣人，还要「抬眼看向玻璃门」。竖屏中景里「衣料全干」这一钩子（全片第一处反常）是否一眼可辨，只有看帧才知道（`20-shots.json` L39/L44、`manifest.json` L13/L14）。 | **待真实生成复核**：首帧出图后确认门外那人「干」是画内可读信息（夹克/背包无雨痕、无雨滴），不成立则把首帧改为「雨幕前景+前景干衣人特写」或给 S1-01 加 1s、把锅/杯挪出首帧。 |
| **L-j** | low | global | 【新】上轮建议的机械校验会误报：`manifest.json` L146（S3-04 `command` 注释）有一句「属前两版（38 岁/约 60 岁锚）作废后的人工返工轮」，若按 `/38\s*岁|38-year|around 60/` 全文件扫描会把这句历史说明判成违规，从而挡住合法交付。本轮 grep 复核即命中这一处（正文/提示词字段 0 命中）。 | 校验脚本只扫 `prompt_used` / `first_frame.prompt` / `last_frame.prompt` / `prompt_zh` / `prompt_en` 这些**画面字段**，或把 `command` 注释里的历史说明改写为「前两版旧锚作废」。属脚本口径，不影响出片。 |

**问题计数**：medium 12 条（M-a～M-l）＋ 新 medium 1 条（N-1）= **13 条 medium**；low 10 条（L-a～L-j，其中 L-h/L-i 标「待真实生成复核」）。无 high（无造假、无缺文件、无违规、人物不再崩）。

---

## 五、新问题（本轮新增，实质性）

| # | severity | 依据 | 为什么算新问题（不与旧问题同根） | 处理 |
|---|---|---|---|---|
| **N-1** | medium | `10-script.json` L76 / `10-script.md` L71「他又煮一串」＋梗概 `10-script.json` L3 / `10-script.md` L11「回柜台再煮一串」 vs `20-shots.json` L327/L351、`scene-S3.json` L79/L102「杯里只有汤、没有萝卜串」 | 前几轮所有「两串萝卜」问题都在**镜头/提示词层**（负向词、杯里多一串），根因是提示词写错；这一条是**剧本层主动要求煮第二串**，与「全片只有一串」的硬约束正面对撞，属于新出现的层间矛盾，且前三轮报告均未提及。 | 改剧本梗概 + S3 beat，见第四节 N-1 的 fix（推荐①：改成「把锅里剩下的汤盛进第二只纸杯」）。 |

**同根不单列**：本轮另有两处「看着像新问题、其实与已登记项同根」，按要求并入问题清单，不重复计数——① 客人年龄串漂移（`manifest.json` L123/L145 的锚串写成「约 50 岁」）并入 **L-a**；② S1-01 改中景后「三主体＋干衣人可辨度」并入 **L-i**（均标 `low` / 待真实生成复核）。

---

## 六、待真实生成复核（无 mp4，全部 low，不得据此加分或扣分）

1. S1-01 前 4 秒「门外衣料全干的人」在竖屏中景里是否可辨（L-i）。
2. S3-04 4s 内屏保合影两张脸＋两枚工牌是否读得清（L-h）。
3. 阿哲跨镜是否真一致（发型、袖长、工牌位置、年龄感）：出片后按 S1-02 / S2-01 / S3-02 / S3-05 四镜抽帧比对。
4. S2-05 改后门内是否还有暖光残留；S3-03 锈牌擦痕在 3s 全景里是否可辨。
5. 客人「约 47–50 岁」的年龄感是否偏老（L-a）。
6. 真跑 ffmpeg 裁剪链（S1-01/S2-03/S3-02/S3-03/S3-04）在有/无 ffmpeg 两种环境下是否都能硬失败而非静默降级。

---

## 七、B1–B6 机械自查（角色 §5）

| 规则 | 是否命中 | 依据 |
|---|---|---|
| B1 有 `high` | **不命中** | 本轮没有任何 `high`：造假/缺文件/违规/人物崩四类均无。上一轮的高项（S3-03 年龄锚、S1-01 萝卜、两版并存）均已关闭。 |
| B2 `scores.visual < 6` | **命中** | 5 分。 |
| B3 `ok` 但文件缺失 | **不命中** | 14/14 `mock`，无 `ok`。 |
| B4 `dry_run` 却出现 `ok` 或 `cost≠0` | **不命中** | `cost_cny` 全 0、`total_cost_cny` 0。 |
| B5 manifest 镜数 ≠ 镜表镜数 | **不命中** | 14 = 14 = 4+5+5。 |
| B6 同一 `shot_id` ≥2 条 `medium` | **命中** | `S2-01` 有 M-c（门区美术两套布景）与 M-d（镜表 4s / 命令 6s 无裁剪）两条独立根因的 `medium`。 |

`verdict` 依赖：B2 + B6 同时成立 → **`revise`**。

**blocking 建议（给 qc-aggregator，按最高 severity 各计一次）**：
```
["visual:scores.visual=5<6（B2）：人物一致性/景别/光线/可生成性/真实性五项均只到 1 档",
 "visual:S2-01 同镜两条 medium（B6）：塑料门帘与玻璃门＋门铃绳三重门具；manifest 命令声明 4s 实跑 6s 且无 ffmpeg -t 4",
 "visual:global 剧本 S3「又煮一串」与镜头第二只杯「只有汤、没有萝卜串」正面矛盾，全片唯一一串道具约束在剧本层失效（N-1）"]
```

## 八、重出 / 回 S2 清单（给 producer，仅建议，不代替 aggregator）

- **改文字或命令后重出即可（`regen_shots`，按 order）**：`S1-01`（M-j 清洗）、`S1-02`（M-a）、`S2-01`（M-c+M-d）、`S2-03`（M-e）、`S2-04`（M-f）、`S2-05`（M-g）、`S3-01`（M-h）、`S3-03`（M-i），共 8 镜。
- **须回 S2 改镜头表结构、不适合就地重出**：`S1-04`（M-b 拆 04a/04b）、`S1-03`（补背包后与 S1-02 之间是否加「推门进店」过渡，需 S2 定）、`S3-04`（取决于 N-1 选哪种口径，可能要改「第二只杯」）。
- **只改文字、不必重出**：`10-script.*` 的 N-1 与 L-a 统一串、`manifest` 的 `trim` 字段、L-b/L-c/L-d/L-e/L-f。
- 成本粗算（按 `commands.md` §1：H3 768P ¥0.50/s、H3-Lite ¥0.26/s，8 镜中 6 镜按 6s 原生档出再裁）：≈ **¥20**，低于熔断线（0.8×¥60=¥48）；**本轮实付仍 ¥0.00，一条命令都没跑。**

## 九、移交

- 与 qc-story 重叠：N-1（剧本「又煮一串」）、L-a（年龄串）、S1-01 剧本第 1 拍（「0–3 秒锅盖刚掀开一条缝」）现在由 S1-02 承担，S1-01 改成了「放空纸杯→抬眼」，剧本第 1 拍与生效提示词仍未对齐——**该条属 story 维度，本报告不重复计分**，只提醒合并时按最高 severity 各计一次。
- 与 qc-platform 重叠：S2-01 的 6s/4s 与 M-c 属同一镜，`regen_shots` 去重；合规护栏（虚构声明、品牌负向）不在本维度评分。
- 按 `team/roles/qc-reviewer.md` §9：本轮仍 `revise`，且已是第 3 轮之后的复审轮（review.json `round:3`）→ **建议直接进 CS2 人工终审，不再自动提下一轮**；若 Lead 只做「低成本文字修复 + 一次性重出 8 镜」，可把本次 M-a～M-l 与 N-1 打包成一张单，避免第四轮再拆。
- 再次声明：**本轮未生成任何视频、未观看任何画面，未调用付费 API；以上全部为提示词 / 参数 / 命令 / 交叉引用级审查，`dry_run=true`。**
