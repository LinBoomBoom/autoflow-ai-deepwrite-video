# S6 内容自检 · 画面/视觉维度（visual）· S3-05 修复复核（第 4 轮）

- run：`20261216-1700-night-store-v2` ｜ pipeline：v2（`pipeline_version: "2.0"`）｜ 阶段：`S6_review`
- 维度：**visual**（qc-reviewer，只审不改）
- 本轮任务：核对 **17:45 的 S3-05 提示词改动**是否真的关闭上一轮唯一 high；同时把全片 15 镜的 `refs`、道具数量与状态重新对一遍 bible 锚点，**不重复已关闭项、不放水**
- 基准：`15-bible/bible.json`（`version: bible-v1`、`status: locked`、`locked_at 2026-12-16T09:01:06Z`）+ `15-bible/anchors.md` 五段锚点串
- 范围：`10-script.json/.md`、`20-shots.json` + `20-shots/scene-S{1,2,3}.json`、`25-segments.json`、`30-assets/manifest.json` + `30-assets/shot-*.json` + `30-assets/segments/*.json`、`35-edit/edl.json` + `subtitles.srt`、`35-master/master.json`、`40-review/review.json`
- **轮次口径（照实写）**：上一份 `40-review/visual.md` 标称「第 3 轮」；`40-review/review.json.review_round = 2`（17:39）；`run.json` / `99-summary.json` 收尾于 17:42；S3-05 的提示词改动发生在 **17:45:21**，晚于上述所有汇总件。因此本文件是 visual 维度在修复后的**复核（第 4 轮）**，只对 17:45 之后的实际落盘负责，不替 17:39 的 `review.json` 追认分数。

## 诚实性前置声明（必读）

> **未生成真实视频，本轮结论仍为提示词 + 锚点级审查，不以「没有真实画面」扣分。**
>
> - `00-brief.json.dry_run = true`；`manifest.shots[*].status` 全 15 镜 `mock`、`cost_cny = 0`、`dry_run = true`；`counts = {ok:0, mock:15, failed:0}`、`total_cost_cny = 0`。
> - 实测本 run 目录：`*.mp4 / *.png / *.jpg / *.jpeg / *.webp` 计数 **0**；54 个 JSON 全部可解析；`15-bible/` 21 张定版图 `generated_images = 0`、`est_cost_cny = 6.3` 仅为估算。**没有任何付费 API 调用，没有把 mock 写成已生成。**
> - 本轮只判断：① 15 镜提示词与 `bible.anchors`（角色/场景/道具/风格）是否同一人/同一地/同一物；② 12 条段内首尾帧链在提示词层是否接得上；③ 道具数量与状态（尤其 S3-05「唯一一串」与旧纸杯去向）；④ mock/命令/元数据是否自洽。**不评价构图美丑。**
> - 只写本文件；未改动 `15-bible/`、`20-shots/`、`25-segments/`、`30-assets/`、`35-*`、`40-review/review.json` 中任何内容。

## 结论

- **维度**：visual
- **分数**：**6 / 10**（角色锚点 1 / 场景道具 1 / 链完整性 1 / 景别与节奏 2 / 真实性文件 1）
- **是否 blocking**：**是** —— 命中 **B1**（存在 `severity: high`）+ **B7**（`anchor_check` 有 mismatch）→ `verdict = revise`
- **一句话结论**：**S3-05 只修好了「可见杯数」这一半**（终帧从 2–3 杯降到 1 杯，旧纸杯也给了去向）；**「唯一一串」这一半没修好**，并新引入 3 处硬矛盾——锅里的「唯一一串」与 S1 已卖出的唯一一串、旧杯内那串没动过的萝卜并存（同片两个「唯一」）；「捏扁塞进围裙口袋」与本镜 negative「纸杯变形」、`anchors.props.paper_cup`「勺柄始终没拆」直接冲突，且「围裙」不在 `anchors.characters.azhe` 服装内。其余上一轮 16 条（S3-03 服装双写、S3-01 烫疤、S3-04 背包、4 条首尾帧接缝、S2 resolution/input_refs 等）**未闭环**；S4/S5 记录也没随 17:45 的提示词同步（`manifest.upstream_pending` 仍把 S3-05 记成未修 high，`seg-S3` 记录停在 17:27）。**因此不能按「已修复」放行。**

## 评分表（5 项 × 0/1/2 分，可复算）

| 项 | 分 | 判据与证据锚点 |
|---|---|---|
| 角色锚点一致性 | **1** | 15 镜中 11 镜带人物；S1-01/03/04/05、S2-02/04/05、S3-01/03/04 的 azhe/guest 主体串与锚点吻合。**扣分**：S3-03 同句并存「同款深蓝长袖工装」与「深灰旧夹克右肩磨白」，且 `prompt_used` 人物锚前缀与 `refs.characters.guest` 都按「深灰旧夹克」注入（B7）；S3-05 新增「围裙」（`bible.characters.azhe.wardrobe` 无此件，且本镜 negative 有「服装变化」）；S3-01 右手为画面主体却无「右手虎口旧烫疤」；S3-04 倒影客人漏「右肩旧背包」 |
| 场景 / 道具锚点 | **1** | 三个场景布局逐镜对得上（S1 锅右/收银机左/倒扣手机/墙钟；S2 一行进店脚印/白花锈铁牌/钉上干伞；S3 空凳/凳面纸杯/抽屉旧硬币/客人只在倒影），纸杯白汽梯度与湿/干规则落实；**但 S3-05 的 `radish`+`paper_cup` 状态链仍崩**（详见 §1、§5）→ 7 件道具中 2 件 fail |
| 链完整性 | **1** | 3 片段 `chain_ok = true`，12 条 `fl2v` 的 `first_frame_ref` 逐字等于上一镜 `last_frame_ref`（结构链成立，B6 不命中）；**4/12 条语义不承接**：S2-03→S2-04、S2-04→S2-05、S3-01→S3-02、S3-04→S3-05 |
| 景别与节奏 | **2** | 15 镜景别为特写 5 / 全景 2 / 中景 4（含 1 空镜中景）/ 中近景 2 / 近景 2，无连续同景别；单镜 3–6s（≤8 ✓）；片段 22/20/18s（8–25s ✓）；EDL 0→22→42→60、总 60s、与 brief 偏差 0%。（S3-05 的 3s 动作过载并入问题 #1 的 fix，不在此重复扣分） |
| 真实性 / 文件 | **1** | 诚实项通过：0 个媒体文件、全 mock、`cost = 0`、15 条命令均带密钥占位与失败即 throw。**扣分**：S2-02/04/05 `resolution` 仍 `720p` vs 命令 `768P`；S2 五镜 `input_refs` 仍 `[]`；`manifest` 丢了 S3-05 的 `last_frame_ref_optional`；S3-01 negative 在「分镜/合并件」与「30-assets/命令」之间不一致；17:45 的提示词改动未同步到 `manifest.upstream_pending`、`30-assets/segments/seg-S3.json`、`shot-S3-05.review_issues/notes` 与 `run.json/99-summary/review.json` |

> 复算：6 = 1 + 1 + 1 + 2 + 1。每一项都能在下方证据里定位到 shot_id / segment_id / 锚点条目。
> 与上一轮 visual（6 分）同分：S3-05 可见杯数改善，但同时新增「围裙/捏扁/唯一重复」三处扣分点，**净持平**；没有为了「看起来修了」而抬分。

## 证据

### 0. 机械对账（排除 B2–B6、B8）

| 检查 | 结果 |
|---|---|
| manifest 镜数 vs `20-shots.json` 镜数 | 15 = 15 ✅（B5 未命中） |
| manifest 片段数 vs `25-segments.json` 片段数 | 3 = 3 ✅（B5 未命中） |
| `status="ok"` 但 `output_path` 不存在 | 0 镜 `ok`，全 `mock` → B3 未命中 ✅ |
| dry_run 却出现 ok / cost≠0 | `cost_cny` 全 0、`spent_cny = 0` → B4 未命中 ✅ |
| 3 片段 `chain_ok` | seg-S1 / seg-S2 / seg-S3 全 `true` → B6 未命中 ✅ |
| 首镜 mode / 末镜尾帧 | 3 片段首镜均 `ref2v`；S1-05/S2-05/S3-05 `last_frame.required=false`，片段间 cut ✅（标记缺失见 #13） |
| 每镜 `refs` 的 id 是否都在 bible 里 | 角色 `azhe/guest`、场景 `S1/S2/S3`、道具 7 件、风格帧 `sf-01/02/03` 全部可查 ✅ |
| 媒体真实性 | mp4/png/jpg/webp = 0；54 个 JSON 全部可解析 ✅ |
| B8（同一 shot ≥2 条 medium） | 逐镜清点：S3-05 = 1 high + 1 medium；S2-04 = 1 medium + 1 low；S3-03/S3-02/S2-05/S2-02 各 1 medium → **未命中 B8** ✅ |

### 1. S3-05 修复验收（逐项查，不结论性放过）

> 判定依据：`20-shots/scene-S3.json`、`20-shots.json`、`30-assets/shot-S3-05.json`、`manifest.json`、`30-assets/commands.md` 的 mtime 均为 **17:45:21**，且 `prompt_used` 已含新英文句；`10-script.json`（16:52:45）/`10-script.md`（16:53:11）**未动**；`30-assets/segments/seg-S3.json`（17:27:54）**未动**。

改后 S3-05 关键句（`prompt_zh`）：
> 「…在关东煮锅前夹起**锅里那唯一一串**竹签白萝卜…他把这串萝卜插进**新的白色纸杯**（勺柄没拆），放到窗边高脚凳前的地砖上，**顺手把凳面上那只旧纸杯收走、捏扁塞进围裙口袋**，桌面只剩这一只新杯；…」
> `negative` 仍含：`纸杯变形, 杯内萝卜被咬过, 勺柄被拆开, 湿鞋印, 多串萝卜`
> `last_frame`：「一只新纸杯（**插着全片唯一一串白萝卜**）放在空高脚凳前的地砖上，旧纸杯已被收走…」

| 上一轮 high 的构成 | 本轮实际 | 判定 |
|---|---|---|
| ① 凳面旧纸杯去向未交代 → 随机化 | 明写「收走、捏扁塞进围裙口袋」「旧纸杯已被收走」 | **去向已给**（这一半算修好）；但方式引出新矛盾，见 ②③ |
| ② 画面出现 2–3 只纸杯 | 终帧只剩 1 只新杯；旧杯离场 | **可见杯数已修**；但动作中段旧杯仍占凳面、新杯已落地，3s 内是「2 杯同框 → 1 杯」，且没有任何先收旧杯的铺垫 |
| ③ 两串萝卜 vs `anchors.props.radish`「唯一一串」 | 锅里「那唯一一串」+ 旧杯内「一口没动的那串」（S3-02/S3-04 明写）**同时存在**；新杯又被 `last_frame` 称作「全片唯一一串」 | **未修**：全片出现两个「唯一一串」；且 S1-01「锅里只剩唯一一串」/S1-04「插进纸杯」已把唯一一串卖出，S3-05 锅里不应再有一串，来源仍无交代（剧本写的是「重新煮一串」，不是「锅里还剩一串」） |
| ④ negative 与本镜动作互斥 | 「捏扁」= 纸杯变形，本镜 negative 明禁「纸杯变形」；杯内有竹签萝卜、勺柄没拆，物理上也无法捏扁塞口袋（`anchors.props.paper_cup`「勺柄始终没拆，杯内一串白萝卜」） | **未修且加重**：正/负向词直接对撞，生成端必二选一（要么杯子不变形、动作失效；要么变形、违反 negative 与道具锚点） |
| ⑤ 与剧本 S3.beats[4] 同步 | 剧本仍是「重新煮一串…把**第二只纸杯**又往前推了推」；分镜已改成「收走旧杯、只剩一只」 | **未同步**：剧本↔分镜对「第二只纸杯」的存在与去向互斥 |
| ⑥ 与人物锚点兼容 | 「围裙口袋」——`anchors.characters.azhe`/`bible.characters.azhe.wardrobe` 只有深蓝长袖工装外套、深色长裤、深色运动鞋，**没有围裙**；本镜 negative 又禁「服装变化」 | **新增 fail**：为放旧杯凭空加了一件 bible 没有的服装，人物锚点漂移 |
| ⑦ 3s 可拍性 | 3s 内要完成：夹起→插杯→放地砖→收旧杯→捏扁→塞口袋→门铃响不回头→锅盖留缝，另叠 3 句台词（57.0–59.9s，platform 侧） | **高风险**：动作密度超过 3s 可读上限，真实生成大概率糊成一个「手在台面乱动」的中景 |

**验收结论：不能判 closed。** 上一轮 high 的「数量/去向」只解决了「终帧可见杯数」；「唯一一串」的语义与旧杯内那串的处理反而更乱，并新增围裙、捏扁自相矛盾、剧本不同步三处问题。合并 `review.json` 时请与 story 侧 S3-05 同根因**去重计一条**，不要因为 17:45 改过字就当作已关闭。

### 2. 全片 15 镜 `refs` 与锚点逐镜核对

> `refs` 均为 bible 内 id（无悬空 id）；`ref2v` 首镜（S1-01/S2-01/S3-01）的参考图路径可查；`fl2v` 镜的 `refs` 只作登记，命令实际只传 `--first-frame` + 文本。

| # | 镜 | `refs`（char/scene/props/sf） | 角色锚 | 场景/道具锚 | 判定 |
|---|---|---|---|---|---|
| 1 | S1-01 | azhe / S1 / radish / sf-02 | azhe 四要素 + 烫疤齐全 | 锅、唯一一串、白汽、工牌顶光 | ✅ |
| 2 | S1-02 | — / S1 / radish,phone / sf-01 | 空镜无人 ✅ | 墙钟写成「指针**停在** 2:58」/“stopped” | ⚠ low（#12） |
| 3 | S1-03 | azhe,guest / S1 / phone / sf-03 | guest 灰白短发/深灰旧夹克/右肩磨白/**旧背包**/全干齐全 | 手机倒扣、墙钟 2:58 | ✅ |
| 4 | S1-04 | azhe,guest / S1 / radish,paper_cup,coins / sf-02 | azhe 烫疤 + guest 指尖干燥 | 三枚硬币叠放/最上枚发黑；杯内一串、勺柄没拆 | ✅（硬币图样 negative 仍缺，见 §5 备注） |
| 5 | S1-05 | azhe,guest / S1 / paper_cup / sf-01 | azhe 鞋边水印、guest 脚下干、背包 | 纸杯冒汽、台面三枚硬币、抽屉找零 | ✅（`coins` 可见但未挂 refs，fl2v 无实害） |
| 6 | S2-01 | — / S2 / — / sf-01 | 空镜无人 ✅ | 一行进店脚印、白花锈铁牌、钉上干伞、雨帘 | ✅ |
| 7 | S2-02 | azhe / S2 / — / sf-01 | azhe 全要素（含烫疤） | 雨、门铃、垃圾袋 | ✅ |
| 8 | S2-03 | — / S2 / — / sf-01 | 空镜无人 ✅ | 唯一一行进店脚印；negative 禁第二行 ✅ | ✅ |
| 9 | S2-04 | azhe / S2 / paper_cup,phone / sf-02 | azhe 侧脸/湿鞋，手部 | 凳面纸杯、手机背面朝镜头 | ⚠ 链断（#3） |
| 10 | S2-05 | azhe / S2 / rust_plaque,dry_umbrella,old_badge / sf-03 | azhe 后肩/上臂 | 白花、锈铁牌浅浮雕、干伞、伞柄旧工牌 | ⚠ 链断（#4） |
| 11 | S3-01 | azhe / S3 / dry_umbrella,old_badge,coins / sf-02 | azhe 缺「右手虎口烫疤」（本镜右手是主体） | 干伞/旧工牌/抽屉旧硬币 | ⚠ low（#8） |
| 12 | S3-02 | — / S3 / paper_cup,radish / sf-01 | 空镜无人 ✅ | 凳面纸杯、杯内一串没动、地砖干 | ⚠ 链断（#5） |
| 13 | S3-03 | azhe,guest / S3 / phone,old_badge / sf-03 | **同句双服装**；guest 锚/refs 都是深灰旧夹克 | 手机屏内合影、屏保非现场人物 | ❌ medium（#2） |
| 14 | S3-04 | azhe,guest / S3 / old_badge,paper_cup,radish / sf-03 | guest 漏「右肩旧背包」；工牌只写「位置相同」 | 倒影里客人推杯、凳面实拍仍空 | ⚠ low（#9/#10） |
| 15 | S3-05 | azhe / S3 / paper_cup,radish / sf-02 | 缺烫疤；新增「围裙」 | 锅里「唯一一串」+旧杯内一串并存；旧杯「捏扁」 | ❌ high（#1） |

> 空镜计数：S1-02 / S2-01 / S2-03 / S3-02 四镜 `refs.characters = []`，与场布板「空场、人物由 refs 注入」一致；四个空镜的 negative 均带「多余人物/人物入画/凳面有人」类词，未破「S3 凳面实拍始终无人、客人只在倒影」的不可破规则。

### 3. 角色锚点（逐项比对 `bible.anchors.characters` + `anchors.md` 一段）

- `azhe`（25 岁 / 黑色短发 / 深蓝长袖工装 + 袖口挽到小臂 / 左胸工牌 / 右手虎口旧烫疤）在 S1-01、S1-03、S1-04、S1-05、S2-02、S2-04、S2-05、S3-01、S3-03、S3-04、S3-05 逐字复用（S2-05 只拍后肩/上臂、脸不入画，属合理）。
  - **漏项 1**：S3-01 画面主体是右手（拉抽屉），却没写「右手虎口一道旧烫疤」；S3-04（双手拿工牌）/S3-05（双手处理纸杯）同样缺席，而 S1-01/S1-04 写了 → 段内不齐（low，上一轮 #8 原样未修）。
  - **新增 drift**：S3-05「捏扁塞进**围裙**口袋」——bible 的阿哲 wardrobe 没有围裙，negative 又禁「服装变化」；这是为「旧杯消失」临时加的服装（medium，并入 #1）。
- `guest`（约 50 岁 / 灰白短发 / 深灰旧夹克右肩磨白 / 右肩旧背包 / 肩头袖口鞋面永远全干）在 S1-03、S1-04、S1-05、S3-04 成立；S3-03 是**三年前合影**，与其他镜的「当场服装」不是同一状态。
  - **fail 点**：S3-03 同一 `prompt_zh` 既写「两个穿**同款深蓝长袖工装**、左胸同款工牌的人」，又写「右边那人约 50 岁、灰白短发、**深灰旧夹克**右肩磨白」；`prompt_en` 同样并存（“the same navy long-sleeve work jacket” / “a grey worn-shoulder old jacket”）。更麻烦的是：`prompt_used` 的「人物锚：客人…深灰旧夹克…」前缀会把「深灰旧夹克」注入，`refs.characters=["azhe","guest"]` 也是同一口径（登记层），而正文要求「同款深蓝工装」——**文本与参考口径两侧对撞**，全片唯一的「同款工装 = 同一个人」证据会被随机化。bible 没有「三年前同款制服」变体锚点，这是根因（medium，B7）。
  - **漏项**：S3-04 倒影客人只写「灰白短发、深灰旧夹克右肩磨白、肩头袖口全干」，漏 `bible.characters.guest.wardrobe[1]`「右肩挎一只旧背包」（low）。
- 「湿只出现在阿哲身上」执行到位：S1-05「深色运动鞋鞋边一圈水印」、S2-02「肩头工装沾了雨点」、S2-03「湿鞋水印」；guest 的 negative 均带「肩头湿透/鞋面水渍/雨伞」；S1-03「肩头、袖口、鞋面全干」、S1-04「指尖干燥、没有水汽」、S1-05「客人脚下一片地砖干燥无水」、S3-04「肩头袖口全干」✅。

### 4. 场景锚点（`anchors.scenes` + 场布板口径）

- **S1**：锅在画面右侧、收银机/抽屉在左、柜台角倒扣手机、背景墙钟 2:58 —— S1-02 全景逐项对上；S1-03 抬头看 2:58；S1-05 拉开抽屉下摇地砖。**唯一偏移**：S1-02 写「指针停在 2:58」/“a wall clock stopped at 2:58”，锚点是走着的「墙钟 2:58」，同场 S1-03 还要靠这口钟读数 → 引入「钟停摆」误读（low，上一轮 #16 原样未修）。
- **S2**：雨帘、积水反光、**只有一行进店脚印**、立柱白花+锈铁牌、钉上干透旧伞 —— S2-01/02/03/04/05 全有；S2-02/03 negative 分别禁「第二行出店脚印/脚印朝外」「干净无水地面」，守住不可破规则 ✅。
- **S3**：窗边高脚凳+凳面纸杯+收银抽屉旧硬币+客人只在玻璃倒影 —— S3-01/02/03/04 一致；S3-02/S3-04 negative 有「凳面有人/实拍凳面出现客人」，S3-05 写「凳面始终没有人」✅。
- 纸杯白汽梯度：S1-04「杯口冒白汽」→ S2-04「还在往上冒白汽」→ S3-02「白汽已经变淡」✅；纸杯动线：柜台（S1-04/05）→ 窗边凳面（S2-04/S3-02）→ 倒影里被推（S3-04）→ S3-05 一只新杯落地 + 旧杯被收走（**动线成立，但新旧杯同框的那半秒没有交代**）。
- **场景判定：pass**（仅 S1-02 措辞 low）。

### 5. 道具锚点（7 件，含数量与状态链）

| 道具 | 锚点要求 | 全片执行 | 判定 |
|---|---|---|---|
| `radish` | **唯一一串**白萝卜，竹签串起，浮汤面，表皮微透 | S1-01「锅里只剩唯一一串」→ S1-04「插进纸杯」→ S2-04/S3-02/S3-04「杯内一串、一口没动」→ **S3-05「锅里那唯一一串」又出现，且旧杯内那串仍在（被塞口袋），`last_frame` 把新杯那串称「全片唯一一串」** | **fail**（S3-05；#1） |
| `paper_cup` | 白色纸杯，勺柄始终没拆，杯口冒白汽，杯内一串白萝卜 | S1-04/05、S2-04、S3-02、S3-04 均「勺柄没拆」✅；**S3-05 要把装了萝卜、没拆勺的旧杯「捏扁」塞口袋**，正/负向词互斥 | **fail**（S3-05；#1） |
| `coins` | 三枚旧版一元叠放，最上枚边缘发黑 | S1-04「三枚…最上面一枚边缘发黑」；S1-05「三枚叠放台面」；S3-01「抽屉一摞 + 刚收的三枚并排」 | pass（图样 negative 见备注） |
| `phone` | 黑色旧手机屏幕朝下倒扣柜台角，S3 翻面亮合影 | S1-02/03 倒扣；S2-04 背面朝镜头；S3-03 翻面亮屏保且明写「屏幕内的照片，不是现场人物」 | pass（位置连续性 low，#11） |
| `dry_umbrella` | 深色旧伞干透无水滴，伞柄系旧工牌 | S2-01/05、S3-01 三处一致；negative 有「湿伞滴水/伞面张开」 | pass（路径两套口径 low，#16） |
| `old_badge` | 塑料壳发黄、字迹磨白，编号与阿哲工牌**完全相同** | S2-05、S3-01、S3-04 均入画；S3-04 只写「两块工牌编号**位置**完全相同」，把「同号」弱化成「同版式」 | pass（low，#10） |
| `rust_plaque` | 白花+锈铁牌，三年前日期（浅浮雕、不可读） | S2-01、S2-05「浅浮雕年月刻字，只依稀可辨」+ negative「可读长段文字/中文标牌」 | pass |

> 备注（不重复计分）：`coins` 的「排除人民币图样」只在 **30-assets/shot-S3-01.json 与命令**里加了「国徽/中国人民银行字样/可读面额数字/清晰硬币背面图案」，`20-shots/scene-S3.json` 与 `20-shots.json` 的 S3-01 negative **没有这 4 项**；S1-04 两处都没有。该条在 `review.json` 的 compliance 侧已有记录，本维度只在 #14 记「四处不一致」，不另开合规分。

### 6. 链完整性（12 条 link 逐条看「本镜首帧 ← 上一镜尾帧」）

**结构层**：3 片段 `chain_ok=true`，12 对 `first_frame_ref` 与上一镜 `last_frame_ref` 逐字相等（manifest `verification.chains_verified_per_link` 可复算）→ B6 不命中。

**画面层：8 条接得上**
S1-01→02（尾帧锅面 → 首帧「机位后拉成全景」）、S1-02→03（尾帧门开缝+门铃歪 → 首帧带玻璃门与门铃挂件）、S1-03→04（尾帧「手停在纸杯旁」→ 首帧「把竹签往杯口送」）、S1-04→05（尾帧杯推到右侧+三枚硬币+手退回 → 首帧同构图低头拉抽屉）、S2-01→02（尾帧门缝/门铃歪/雨帘弧 → 首帧同位置+阿哲右缘入画）、S2-02→03（尾帧压低只剩垃圾袋/湿鞋边/一行脚印 → 首帧俯拍同三要素）、S3-02→03（尾帧右下角露柜台边角 → 首帧俯拍屏幕朝上的手机）、S3-03→04（尾帧下缘露阿哲袖口 → 首帧工牌对拼近景）。

**画面层：4 条接不上（均 medium，本轮逐条复核仍存在）**

| link | 上一镜尾帧 | 本镜首帧 | 为什么接不上 |
|---|---|---|---|
| S2-03→S2-04 | 俯拍水泥地→门垫水印特写，画面无人 | 近景，阿哲蹲下贴玻璃（只有「水印与湿鞋边对齐」） | 缺机位抬起+人物入画；fl2v 会从地面帧硬生出一个人 |
| S2-04→S2-05 | 阿哲侧脸贴玻璃（面向店内） | 后背撞立柱（背对店内），深蓝后肩占左半 | 同段内约 180° 反打，起帧无过渡 |
| S3-01→S3-02 | 抽屉拉开一半，硬币+手停在把手上（柜台） | 窗边高脚凳空镜（窗边） | 跨空间硬切；首帧只加「（承接 S3-01 尾帧）」标注，画面内容未变 |
| S3-04→S3-05 | 阿哲半侧身面向玻璃窗（窗边） | 阿哲站在关东煮锅前（锅前），手里已挑着一串 | 换区无过渡；末镜 `required=false`，起帧无画面依据 |

> `chain_ok=true` 只证明路径逐字相等；`manifest.known_limits` 与 `seg-S3` 记录也如实写了「链通不代表画面可接」——这点 S4 没粉饰，本维度照实扣链分。

### 7. 景别 / 运镜 / 时长 / 字幕落点

- 15 镜 `duration_sec` ∈ {3,4,5,6}（≤8 ✓）；3 场各 5 镜（2–5 上限，顶格）；片段 22/20/18s（8–25s ✓）；EDL `0→22→42→60` 首尾相接、无空洞/重叠，总 60.0s 与 brief 60s 偏差 0%。
- 景别序列：特写(4s)→全景(3s)→中景(5s)→特写(4s)→中近景(6s)→全景(3s)→中景(4s)→特写(4s)→近景(4s)→特写(5s)→中近景(4s)→空镜中景(3s)→特写(4s)→近景(4s)→中景(3s)，无连续同景别；运镜全部落在 `style.lens`「35mm 环境 / 50mm 中近景 / 85mm 证据特写 + 手持微晃 + 浅景深」内。
- 字幕 12 条覆盖 7 个有台词镜头，`preflight.srt_entries_in_shot_window = 12`；**S3-05 的 3 句仍在 57.0–59.9s 首尾相接**（「再坐会儿。」0.8s /「趁热。」0.7s /「最后一单，我请。」1.3s，末句距片尾 0.1s），落点无留白。该条已在 story/platform 侧记录，本维度不重复计分，但会在 #1 的 fix 里提示「若 3s→5s，需 editor 重排 SRT 与母版」。

### 8. 风格 / 色调

- 3 张风格帧 `sf-01 tone / sf-02 lens / sf-03 light` 均被 15 镜逐镜引用，三个 id 存在且 `25-segments` 每段覆盖 sf-01/02/03 ✅。
- 冷白灯管顶光 + 雨夜青蓝/暗红霓虹 + 冷调低饱和 + 轻颗粒 + 无暖色滤镜，15 镜描述一致；S1/S3 用中文锚点前缀，S2 五镜仍是英文 `realistic cinematic film look…anchor scene S2` 前置（low，#15，不影响风格判定）。
- **风格判定：pass。**

### 9. mock 真实性 / 命令 / 记录同步

- 15 镜 `status=mock`、`cost_cny=0`、`dry_run=true`；`30-assets/` 下无 mp4、`frames/` 无 png；`commands.md` 存在且 S3-05 段已含 17:45 新句（实测 `containsNewPrompt=true`）。命令均带 `$env:*_API_KEY` 占位与「缺首帧/缺输出即 throw」硬校验，未发现 t2v 降级。**未调用付费 API。**
- **记录不一致（本轮新查，影响可复现/G4–G6 取证）**：
  1. `manifest.upstream_pending` 仍把 S3-05 列为 `severity: high`「道具数量与唯一一串互斥（两杯/两串）」，`known_limits` 仍写「ABOVE 三条 upstream_pending 仍…未修」——但 17:45 已改过提示词；**汇总件与提示词实际状态相反**。
  2. `30-assets/segments/seg-S3.json` mtime **17:27:54**、`generated_at 2026-12-16T17:26:00`，`review_issues/notes/upstream_pending` 仍写「本分片未擅改提示词」「S3-05 high 未修」。
  3. `30-assets/shot-S3-05.json` 的 `review_issues[0].status = "blocking_upstream"`、`notes` 仍写「本分片未擅改提示词」。
  4. `20-shots.json.merged_at = 2026-12-16T09:07:52.631Z`、`25-segments.json.merged_at = 09:07:55.060Z`，但两文件 mtime 均 **17:45**——合并时间戳未更新，内容却已变。
  5. `run.json` / `99-summary.json` 收尾 17:42、`review.json` 17:39，均早于 17:45，仍按「S3-05 未修、regen 未回灌」记录。
- **结论**：修复动作只落在「提示词 + 部分汇总」层，没有形成一条可复算的 S4→S5→S6 重跑链；本轮复审只能确认「提示词确已改」，不能确认「记录一致」。

### 10. 上一轮 visual 17 条问题验收

| 上一轮 # | severity | 镜头 | 本轮状态 | 依据 |
|---|---|---|---|---|
| 1 | high | S3-05 | **部分修 / 仍 blocking** | 可见杯数已降；「唯一一串」重复、捏扁 vs negative、围裙、剧本未同步 → §1 |
| 2 | medium | S3-03 | **未修** | 双服装原样，`prompt_used` 人物锚仍是深灰旧夹克 |
| 3 | medium | S2-04 | **未修** | 首帧仍无「机位抬起/人物入画」 |
| 4 | medium | S2-05 | **未修** | 首帧仍是后背撞柱，约 180° 反打 |
| 5 | medium | S3-02 | **未修** | 首帧仍是窗边空凳，跨空间 |
| 6 | medium | S3-05 | **未修** | 首帧仍「站在关东煮锅前」，S3-04 仍在窗边 |
| 7 | medium | S2-02 | **未修** | S2-02/04/05 `resolution=720p` vs 命令 `768P` |
| 8 | low | S3-01 | **未修** | 右手主体仍无「右手虎口烫疤」 |
| 9 | low | S3-04 | **未修** | 仍写「编号位置完全相同」，非「编号相同」 |
| 10 | low | S2-04 | **未修** | 手机仍无「刚从柜台角拿起/放回」交代 |
| 11 | low | S1-05 | **未修（manifest 未写）** | S1-05/S2-05 仍无 `last_frame_ref_optional`；S3-05 在 shot 文件有、**manifest 里没有** |
| 12 | low | S2-02 | **未修** | S2 五镜 `input_refs` 仍 `[]` |
| 13 | low | S3-04 | **未修** | 倒影客人仍漏「右肩旧背包」 |
| 14 | low | S3-01 | **未修** | `dry_umbrella.json` 仍 `ref-01.png`，bible/anchors 是 `ref.png` |
| 15 | low | S2-01 | **未修** | S2 五镜 `prompt_used` 仍英文前置，无中文锚点前缀 |
| 16 | low | S1-02 | **未修** | 仍「指针停在 2:58」/“stopped” |
| 17 | low | GLOBAL | **未修** | bible 仍 v1 locked：`radish` 锚「唯一一串」与 desc「S3 重煮一串」矛盾；`azhe` 锚仍无长裤/湿运动鞋 |

> 统计：**已闭环 0 条；部分修 1 条（#1）；未闭环 16 条。** 本轮新增 5 个事实点（S3-05「围裙」并入 #1、剧本未同步并入 #1、S3-01 negative 不一致独立为 #14、S3-05 manifest 缺 optional 标记并入 #13、记录未同步独立为 #18）。

## anchor_check（qc-visual 必填）

| 类别 | 结果 | 说明 |
|---|---|---|
| characters | **fail** | S3-03 同句双服装 + `refs/prompt_used` 以深灰旧夹克注入 vs 正文「同款深蓝工装」；S3-05 新增「围裙」；S3-01 右手烫疤漏项；S3-04 客人旧背包漏项 |
| scenes | **pass** | S1 锅右/收银机左/倒扣手机/墙钟；S2 一行进店脚印+白花锈铁牌+钉上干伞（negative 双重设防）；S3 空凳+凳面纸杯+抽屉硬币+客人只在倒影；纸杯白汽梯度成立（S1-02「停在」记 low） |
| props | **fail** | `radish` 在 S3-05 出现两个「唯一一串」（锅里 + 旧杯内）；`paper_cup` 被要求「捏扁」与「勺柄始终没拆」+ negative「纸杯变形」冲突；其余 5 件通过 |
| style | **pass** | 冷白灯管顶光 + 雨夜青蓝/暗红霓虹 + 冷调低饱和 + 轻颗粒 + 手持微晃，15 镜一致，3 张风格帧逐镜引用（跨段前缀写法 low） |

`mismatch`：

1. `{ id: "radish", shot_id: "S3-05", 期望: "全片唯一一串白萝卜（anchors.props.radish）：同一时刻只能有一串；如按剧本「多煮一串」，必须交代原料来源（料盒/生串下锅），不能用「锅里还剩唯一一串」", 实际: "S3-05「夹起锅里那唯一一串」与 S3-02/S3-04「旧杯内一口没动的那串」同时存在，新杯又被 last_frame 称「全片唯一一串」；S1-01 已写明唯一一串被卖出，剧本写的是「重新煮一串」，来源未交代" }`
2. `{ id: "paper_cup", shot_id: "S3-05", 期望: "白色纸杯、勺柄始终没拆、杯内一串白萝卜（anchors.props.paper_cup）", 实际: "旧杯（含竹签萝卜、勺柄没拆）被要求「捏扁塞进围裙口袋」；本镜 negative 明禁「纸杯变形」，正/负向直接对撞" }`
3. `{ id: "guest_wardrobe", shot_id: "S3-03", 期望: "合影按剧本 S3.beats[2] 两人同款深蓝工装 + 同款工牌；bible 另需「三年前制服」变体锚点", 实际: "同句并存「两个穿同款深蓝长袖工装…」与「右边那人…深灰旧夹克右肩磨白」，prompt_en 同样；prompt_used 人物锚按深灰旧夹克注入，refs.characters.guest 同一口径（登记层）" }`
4. `{ id: "azhe_wardrobe", shot_id: "S3-05", 期望: "深蓝长袖工装外套 / 深色长裤 / 深色运动鞋（bible.characters.azhe.wardrobe），无围裙", 实际: "新增「围裙口袋」，且本镜 negative 禁「服装变化」" }`
5. `{ id: "azhe_scar", shot_id: "S3-01", 期望: "右手虎口一道旧烫疤（anchors.characters.azhe）", 实际: "S3-01（右手拉抽屉）/S3-04（双手拿工牌）/S3-05 三镜均未写烫疤" }`
6. `{ id: "guest_backpack", shot_id: "S3-04", 期望: "右肩挎一只旧背包（bible.characters.guest.wardrobe[1]）", 实际: "倒影中的客人只写灰白短发 + 深灰旧夹克右肩磨白 + 全干，漏背包" }`

## 问题清单

> severity：high = 不修不能发；medium = 影响观感/可复现但可发；low = 可留到下版。fix 均可直接执行。

| # | severity | shot_id | segment_id | 问题 | fix |
|---|---|---|---|---|---|
| 1 | **high** | S3-05 | seg-S3 | **修复不彻底（上一轮 high 未关闭）**：可见杯数从 2–3 降到终帧 1，但①「锅里那唯一一串」与 S1 已卖出的唯一一串、旧杯内那串并存，全片两个「唯一一串」；②旧杯「捏扁」与 `anchors.props.paper_cup`「勺柄始终没拆」+ 本镜 negative「纸杯变形/勺柄被拆开」互斥，物理上也捏不扁装了竹签萝卜的杯；③「围裙」不在 `anchors.characters.azhe` 服装内；④3s 塞 7 个动作；⑤剧本 S3.beats[4]「第二只纸杯」未同步。命中 B1/B7 | 回 `20-shots/scene-S3.json` 重写 S3-05（一次改完）：**甲案（锁一杯一串，推荐）**——「他把凳面那只旧杯连同没拆的勺子一起端走、放进柜台下的回收桶（不捏扁），再从料盒里抽一串生萝卜下锅煮起，夹出插进另一只新纸杯，放到凳前地砖上」；`last_frame` 的「全片唯一一串」改「今晚新煮的一串」；`negative` 删「多串萝卜」或改「三串及以上萝卜」；同句补一句「旧杯端走时杯内那串仍一口没动」保住反转物证。**乙案（保两杯）**——按上一轮方案 A：旧杯端到凳前地砖左边（杯内原串不动），新煮一串插第二只杯放右边并排，`negative`「多串萝卜」→「三串及以上萝卜」。两案都须：把「围裙」改「工装口袋」；同步 `10-script.json/.md` S3.beats[4]（删「第二只纸杯」或改成新杯关系）；若甲案动作仍过密，`duration 3s→5s`（总 62s，仍在 brief ±5%，editor 重排 SRT/母版）。改后从 S3-05 起整链重跑 seg-S3，并重跑 S4 汇总（清掉 `upstream_pending` 的 high） |
| 2 | medium | S3-03 | seg-S3 | **合影服装双写（上一轮 medium 原样未修）**：同句并存「同款深蓝长袖工装」与「深灰旧夹克右肩磨白」；`prompt_used` 人物锚按深灰旧夹克注入，`refs.characters.guest` 同一口径（登记层）→ 全片唯一「同款工装 = 同一个人」证据被随机化（B7） | 统一为「两人均穿同款深蓝长袖工装、左胸同款工牌；右侧约 50 岁、灰白短发那人的同款工装右肩磨白」，删「深灰旧夹克」；`negative` 追加「灰夹克」；`refs.characters` 保留 azhe，另请 art-director 在 `anchors.characters.guest` 增「三年前制服」变体锚点（bible `version+1` → G2 → CS2），否则参考图永远指向灰夹克 |
| 3 | medium | S2-04 | seg-S2 | 段内链断（上一轮原样未修）：S2-03 尾帧是俯拍地面/门垫水印空镜，S2-04 首帧直接切人物近景，缺机位抬起与人物入画 | 改 S2-04 `first_frame.prompt`：「承接 S2-03 尾帧：门垫水印特写 → 机位顺脚印抬起拉开成近景，阿哲蹲下右手掌贴玻璃、湿鞋边从画面下缘入画」；或改 S2-03 `last_frame.prompt` 末句「…水印亮起后机位抬起，阿哲侧身与湿鞋边从画面下缘进入」——只改一处 |
| 4 | medium | S2-05 | seg-S2 | 段内约 180° 反打（上一轮原样未修）：S2-04 尾帧阿哲正脸贴玻璃（面向店内），S2-05 首帧后背撞立柱（背对店内） | 改 S2-05 `first_frame.prompt`：「承接 S2-04 尾帧：阿哲从玻璃前向后撤半步、后肩正撞向立柱，画面仍带玻璃与店内空凳」；若坚持反打，拆为独立片段并重写 `25-segments/seg-S2.json` |
| 5 | medium | S3-02 | seg-S3 | 段内跨空间（上一轮原样未修）：S3-01 尾帧抽屉硬币特写 → S3-02 首帧窗边空凳，只加「（承接 S3-01 尾帧）」标注，画面未变 | 改 S3-02 `first_frame.prompt`：「承接 S3-01 尾帧：抽屉硬币特写 → 机位抬起并向右侧横移，落到窗边空凳与凳面纸杯」；或改 S3-01 `last_frame.prompt`「手停在抽屉把手上，画面右侧带进窗边空凳与纸杯」——只改一处 |
| 6 | medium | S3-05 | seg-S3 | 段内换区（上一轮原样未修）：S3-04 尾帧在窗边面向玻璃，S3-05 首帧已站在锅前，且末镜 `required=false`，起帧无画面依据 | 改 S3-05 `first_frame.prompt`：「承接 S3-04 尾帧：阿哲从窗边转身走回关东煮锅前，竹签已举在手里」；或 S3-04 `last_frame.prompt` 补「阿哲转身离开窗边，走向侧后方关东煮锅」 |
| 7 | medium | S2-02 | seg-S2 | 逐镜元数据不自洽（上一轮原样未修）：S2-02/S2-04/S2-05 `resolution="720p"`，命令 `--resolution 768P`；影响成本口径（768P ¥2.5/5s vs 720P ¥1.0/5s）与三值一致 | 三镜 `resolution` 统一 `"768P"`（`30-assets/shot-S2-{02,04,05}.json` 同步），重跑 S4 汇总，并核对 `seg-S2.mode_chain` |
| 8 | low | S3-01 | seg-S3 | 角色特征漏项（上一轮原样未修）：本镜右手是画面主体，却无「右手虎口一道旧烫疤」；S3-04/S3-05 同样缺席，S1-01/S1-04 有 | 三镜人物串末尾补「右手虎口一道旧烫疤」，`prompt_en` 补 “an old scald scar on the back of his right hand” |
| 9 | low | S3-04 | seg-S3 | 客人锚点漏项（上一轮原样未修）：倒影客人漏「右肩挎一只旧背包」 | `prompt_zh` 补「右肩挎旧背包」、`prompt_en` 补 “an old backpack on his right shoulder”（倒影可虚化但需可辨） |
| 10 | low | S3-04 | seg-S3 | 「同号」被弱化成「同位置」（上一轮原样未修）：只写「两块工牌编号位置完全相同」，锚点要求「编号与阿哲左胸工牌完全相同」 | 在 S3-04 `last_frame` 或 S3-05 首帧补短促工牌同框特写，写死「两块工牌编号的数字排布与字形轮廓一致（不要求长段可读）」；negative「可读长段文字」保留 |
| 11 | low | S2-04 | seg-S2 | 手机位置连续性（上一轮原样未修）：S2-04 已在店外左手握手机，S1 倒扣柜台、S3-03 又回柜台翻面，中间无拿起/带回交代 | 二选一：S2-04 首帧补「手机刚从柜台角拿起」，或 S3-01 首帧补「阿哲把手机放回柜台角」 |
| 12 | low | S1-02 | seg-S1 | 场景锚措辞偏移（上一轮原样未修）：`prompt_zh`「指针停在 2:58」/`prompt_en` “stopped at 2:58”，锚点是走着的「墙钟 2:58」 | 改「指针指向 2:58 / a wall clock reading 2:58」；改完从 S1-02 起按 seg-S1 整链重跑 |
| 13 | low | S1-05 | seg-S1 | 末镜依据不一致（上一轮只部分修）：S1-05/S2-05 仍无 `last_frame_ref_optional`；S3-05 只在 shot 文件有，`manifest` 未写 | 三镜在 `30-assets/shot-*.json` 与 `manifest.shots[*]` 同时写 `last_frame_ref_optional: true`，并在 `segments/seg-S1.json`、`seg-S2.json` 注明「仅落点抽检、不参与跨段链」 |
| 14 | low | S3-01 | seg-S3 | 负向词四处不一致（本轮新查）：`30-assets/shot-S3-01.json` 与命令有「国徽/中国人民银行字样/可读面额数字/清晰硬币背面图案」4 项，`20-shots/scene-S3.json`、`20-shots.json` 没有（S1-04 两处都没有） | 以 30-assets 版本为准回填 `20-shots/scene-S3.json` 的 S3-01 negative，并重合并 `20-shots.json`；S1-04 同步补 4 项（若走合规向，由 storyboard 一次改完） |
| 15 | low | S2-01 | seg-S2 | 提示词前缀跨段不统一（上一轮原样未修）：S1/S3 用中文四段锚点前缀，S2 五镜仍是英文 `realistic cinematic film look…` 前置 | S2-01~05 复用 S1/S3 同一前缀模板，只替换场景锚（S2）/道具锚/人物锚；改后重跑 S4 汇总 |
| 16 | low | S3-01 | seg-S3 | 道具图路径两套口径（上一轮原样未修）：`15-bible/props/dry_umbrella.json` 的 `refs`/`--out` 仍 `ref-01.png`，bible/anchors/S3-01 链是 `ref.png` | 统一 `15-bible/props/<propId>/ref.png`；bible locked 下只改这一处文件名，由 art-director 定向改并记 `version+1` 备注 |
| 17 | low | S2-02 | seg-S2 | 链证据不完整（上一轮原样未修）：S2 五镜 `input_refs` 仍 `[]`，且 S2 的 shot 文件缺 `negative_prompt/dry_run` 字段 | 用 `first_frame_ref` 回填 S2 五镜 `input_refs`；给 `30-assets/shot-S2-*.json` 补 `negative_prompt`（与命令一致）与 `dry_run: true` |
| 18 | low | GLOBAL | — | **修复记录未同步（本轮新查）**：`manifest.upstream_pending` 仍列 S3-05 high「未修」；`30-assets/segments/seg-S3.json` 停在 17:27 且 notes 写「本分片未擅改提示词」；`shot-S3-05.review_issues/notes` 仍 `blocking_upstream`；`20-shots.json/25-segments.json.merged_at` 仍是 17:07；`run.json/99-summary/review.json` 停在 17:39–17:42 | 由 asset-sum/editor/producer 在 17:45 变更后重跑 S4 汇总（更新 `prompt_used`、清 `upstream_pending`、刷新 `merged_at`）→ S5 复核（本镜时长未变，SRT/EDL 可不动）→ S6 复审写回 `review.json`；本轮只读，不越权改这些文件 |

### 问题分布

- high × 1（S3-05）｜ medium × 6（S3-03、S2-04、S2-05、S3-02、S3-05、S2-02）｜ low × 11
- B1（有 high）+ B7（`anchor_check` characters/props fail）→ **verdict = revise**
- B8 复核：每镜 medium ≤1（S3-05 = 1 high + 1 medium；S2-04 = 1 medium + 1 low）→ **未命中 B8**
- 与上一轮 visual（6 分、1 high、6 medium、10 low）相比：high 1→1（未关闭）、medium 6→6（S3-05 新增 1 条、上一轮 #1 仍计 1 条）、low 10→11（新增 #14/#18，S3-05 manifest 缺标记并入 #13）

## 回灌与升级建议（交给 qc-aggregator / producer / CS3）

1. **S3-05 high 仍未关闭，合并时与 story 侧同根因去重计一条**，不要把「17:45 改过字」当作已修。
2. **派单对象是 `storyboard`**（改 `20-shots/scene-S{2,3}.json` + 同步 `10-script.json/.md`），改完 `scripts/merge-shots.mjs` 重合并 → `asset-director` 按片段整链重出 → `editor` 重装 S5 → 复审。不要再只派给 asset-director（S4 无权改提示词，上一轮已证明会空转）。
3. `regen_shots`（≤6 并发）：`["S2-04","S2-05","S3-02","S3-03","S3-05"]`；`regen_segments`：`["seg-S2","seg-S3"]`。seg-S1 的 4 条 link 与角色/道具锚点全通过，**不动**（除 #12 墙钟措辞、#13 optional 标记两处零成本项）。
4. **bible 决策（#17）需在 CS3 一次签掉**：`radish` 是否写「S3 重煮一串」例外、`azhe` 是否补「围裙」或长裤/湿鞋、`guest` 是否补「三年前制服」变体——三者都会 `version+1` 并重过 G2 + CS2。**不要在分镜里用临时词绕过**（本轮「围裙」「捏扁」就是绕出来的新坑）。
5. **记录同步是硬要求**：S3-05 提示词改了而 `manifest.upstream_pending`、`seg-S3.json`、`shot-S3-05.json`、`run.json/99-summary/review.json` 没同步，会让 G4/G6 的取证自相矛盾；重跑 S4 时必须一并刷新。
6. **本轮未产生任何费用**：`total_cost_cny = 0`、`spent_cny = 0`、`est_cost_cny = 34`（未发生）；若补 1080p 或延长 S3-05 到 5s，须先按 `config/skills-registry.json` 实时牌价复算，守住熔断线 ¥48。

## Handoff（维度交付）

```
[S6 维度交付] run=20261216-1700-night-store-v2 维度=visual（S3-05 修复复核 / 第 4 轮）
产物：runs/20261216-1700-night-store-v2/40-review/visual.md
分数：visual=6（角色锚点 1 / 场景道具 1 / 链完整性 1 / 景别节奏 2 / 真实性文件 1）
blocking：["visual:S3-05 修复不彻底 —— 锅内『唯一一串』与 S1 已卖出唯一一串+旧杯内那串并存；旧杯『捏扁』与 anchors.paper_cup『勺柄没拆』+ negative『纸杯变形』冲突；『围裙』不在 azhe 服装锚点（high，B1/B7）","visual:S3-03 合影服装双写 + prompt_used 人物锚按深灰旧夹克注入 vs 正文同款工装（medium→B7，characters=fail）","visual:anchor_check.props=fail（radish/paper_cup @S3-05）"]
regen_shots：["S2-04","S2-05","S3-02","S3-03","S3-05"] ｜ regen_segments：["seg-S2","seg-S3"]
anchor_check：{characters:"fail(S3-03 双服装 / S3-05 围裙 / S3-01 烫疤 / S3-04 背包)", scenes:"pass", props:"fail(radish 两个唯一 / paper_cup 捏扁 vs 勺柄没拆)", style:"pass", mismatch:[radish@S3-05, paper_cup@S3-05, guest_wardrobe@S3-03, azhe_wardrobe@S3-05, azhe_scar@S3-01, guest_backpack@S3-04]}
诚实性：dry_run=true，mp4=0 / png=0 / cost=¥0；未生成真实视频，不以「没有真实画面」扣分
对账：manifest 15 镜 = 20-shots 15 镜 ✅；3 片段 = 25-segments 3 段 ✅；3 段 chain_ok=true ✅；无 ok 镜、无 failed 镜、成本 0 ✅；B8 未命中
上一轮验收：已闭环 0 / 部分修 1（S3-05 可见杯数）/ 未修 16；本轮新增 #14（S3-01 negative 不一致）、#18（记录未同步）
升级：S3-05 high 未关闭；根因仍在 20-shots/scene-S3.json + bible 无「三年前制服/围裙」变体 → 派 storyboard，bible 变更走 CS3
下一步：qc-aggregator 合并（visual 6、revise）→ producer 转 CS3 / 回灌 storyboard → 整链重出 seg-S2/seg-S3 → editor 重装 → 复审
```
