# S6 汇总 · review summary（round 3）

> run：`20261216-1700-night-store-v2` ｜ 汇总角色：`resume-review` 汇总员（只做机械合并，未改 verdict）
> 结构化工件：`40-review/review.json`（本文件内容与之一一对应）
> 输入：`reviewer_reports = ["40-review/story.md","40-review/visual.md","40-review/platform.md"]`

## 一、结论（原样写入，未改写）

| 项 | 值 |
|---|---|
| **verdict** | **`revise`** |
| **scores** | story **7** ／ visual **6** ／ compliance **7** ／ publish_ready **7** |
| blocking | **8 条**（story 4 + visual 3 + platform 1；其中 high 3 条） |
| issues | **49 条**（high 3 ／ medium 22 ／ low 24） |
| round | **3** |
| regen_shots | **`[]`**（空数组，原样写入） |

> 口径说明：verdict、四个分数、regen_shots、round 均按 review 对象原样落盘，汇总员未做任何判定或改分。
> 跨维去重：platform 的「S3-05 修复未闭环（high）」标注为「跨维·归 visual/story，合并请去重」，与 story/visual 的 S3-05 两条 high 同源，读摘要时按 2 个根因计，不重复计 3 次。

## 二、仍存在的 blocking（摘要）

**High（3 条，2 个根因）**

1. `story` × `visual` ｜ **S3-05 落点「唯一一串」未锁死**（命中 B1/B7）：「夹起锅里那唯一一串」与凳面旧杯内那串同镜并存（2 串同框），negative 三处仍写「多串萝卜」；`last_frame` 又写「全片唯一一串」，与刚收走的那串互斥；且 S1 已把锅中唯一一串卖出，本镜「再从锅里夹出唯一一串」来源断。上一轮只修好「旧杯去向」一半，根因未除。
2. `visual` ｜ **S3-05 修复不彻底（动作级矛盾）**：旧杯「捏扁塞进围裙口袋」与 `anchors.props.paper_cup`「勺柄始终没拆」、本镜 negative「纸杯变形」、`bible.props[paper_cup].negative`「杯身变形」三处互斥；「围裙」不在 `anchors.characters.azhe` 服装内；首帧「空凳面」与「收走凳面旧杯」互斥；「地砖 vs 桌面」承托面互斥。→ `anchor_check.props = fail`（radish@S3-05、paper_cup@S3-05）。
3. `platform`（跨维，归 visual/story，已去重）｜ **S3-05 修复未闭环**：`--prompt` 与 `--negative-prompt` 同时下发相反指令；该杯是 S3-02/S3-04 建立的反转物证，却在揭示镜当场被「捏扁」销毁。注：上一轮「两杯/两串 vs 唯一一串」数量 high 已核实关闭，本条为修复动作新引入。

**Medium（5 条）**

- `story`｜S3-05 剧本↔分镜**反向未同步**（上一轮 fix ④ 欠账）：`10-script.json:78` / `10-script.md:79` 仍为「把第二只纸杯又往前推了推」（递），分镜改为「收走旧杯、捏扁塞口袋、只留新杯」（收）。
- `story`｜**B8 命中**：S3-05 同镜 medium ≥2（3s 内新增收杯/捏扁/塞口袋三动作且起帧换区未修；落点零留白，SRT 仍 12 条、「趁热。」0.7s）→ 与 B1 合并仍判 revise；story score 7 ≥ 6，未命中 B2。
- `story`｜上一轮 **S1-01 / S1-02 / S1-05 / S2-04 / S2-05 五条 medium 仍未修**（`scene-S1.json` 17:04:50、`scene-S2.json` 17:05:08 早于审查，文件未动），blocking 延续，非本轮新增。
- `visual`｜**anchor_check.props = fail**（B7）：radish@S3-05（两个「唯一一串」）、paper_cup@S3-05（捏扁 vs 勺柄没拆/纸杯变形）。
- `visual`｜**S3-03 合影服装双写未修**（B7）：prompt_used 人物锚与 `refs.characters.guest` 都是深灰旧夹克，正文却要求同款深蓝工装；同期 S3-01 右手烫疤、S3-04 客人旧背包仍漏项。

## 三、下一步（按可执行顺序）

1. **一次改完 S3-05（方案 A′，不动 bible）**：`prompt_zh` / `prompt_en` / `first_frame` / `last_frame` / `negative` 五处同步 —— ①旧杯「连杯带那串一口没动的萝卜端到凳前地砖左侧」（不捏扁、不塞围裙口袋），新煮那杯放右侧；②「夹起锅里那唯一一串」→「从锅边不锈钢料盒又抽出一串生萝卜，放进锅里烫开，再夹起」；③negative「多串萝卜」→「三串及以上萝卜」；④`last_frame` 删「全片唯一」，改「地砖上两只纸杯并排：左旧杯一口没动、白汽冷；右新杯插着刚煮的那串、白汽热」；⑤首帧删「空凳面」、补「凳面上一只旧纸杯、杯内一串没动过的萝卜」。
2. **同步剧本** `10-script.json` `S3.beats[4]` 与 `10-script.md` 第 5 拍，与分镜逐字对齐（保留旧杯、保留「推杯」语义）。
3. **S5 字幕重排**：删「趁热。」→ 11 条；`master.subtitles.entries` 12→11；末句说完距片尾留 ≥0.5s；重跑 S5（总时长仍 60.0s）。
4. **补上一轮欠账**：S1-01 前 7 秒钩子、S1-02 墙钟「停在 / stopped」、S1-05 四句台词挤压（可与第 3 步合并一次重排）、S2-04 监控回放证据、S2-05「为什么是今晚」触发点。
5. **锚点补齐**：S3-03 服装双写统一为「同款深蓝工装」（删「深灰旧夹克」、negative 追加「灰夹克」）；S3-01/S3-04/S3-05 补「右手虎口旧烫疤」；S3-04 补「右肩挎旧背包」。
6. **回灌记账**：`manifest.upstream_pending` 该条置 resolved、`known_limits` 更新；`shot-S3-05.review_issues[].status` 与新文本对齐、notes 删「未擅改提示词」；`merged_at` / `generated_at` 刷为实际写入时间；`seg-S3.review_round` 与 `review_regen` 同步。
7. **重跑链**：`seg-S3` 整链重跑 → S4 汇总 → S5 组装 → S6 复审并写回 `review.json`。
8. **若必须动 bible**（方案 B / 乙案：为「重煮」加例外或加「三年前制服」变体）：须 `bible.version + 1` → 重过 **G2** → **CS2**，否则不采用。

## 四、诚实性声明

本文件只做机械合并：verdict 与四个分数原样取自 review 对象，未改判、未改分、未增删 blocking 原文；平台维度的跨维条目按对象自带标注注明「归 visual/story，去重」。本轮为提示词/剧本/字幕/命令级汇总，不含帧级结论。
