# S4 汇总 · 第 4 轮 · verdict = revise
四分数：8/5/6/5（story·visual·compliance·publish；compliance 按 platform.md 实测 6，原 5 为单值折算幽灵项已撤销）

## blocking（7 条，含 2 条分数闸门表述）
- story：S1-03 同镜 2 条 medium 均未关闭（①客人入店过渡缺失：S1-01 四处明写「他没有推门」，S1-03 已在收银台前且切镜有门铃 sfx；②「右肩背包」锚点在 S1-03/S2-02/S2-04 三镜缺席）→ 命中角色 §5 B6，story 维度不得 pass。
- story/剧本：N-1（新）——10-script 两处「他又煮一串」与 S3-04/S3-05「第二只杯只有汤、没有萝卜串」正面矛盾，「全片只有一串白萝卜」的道具约束在剧本层失效。
- visual：5<6（B2）——人物一致性、景别与节奏、光线与风格、可生成性、真实性与文件五项均只到 1 档。
- visual：S2-01 同镜两条 medium（B6）——①塑料门帘 vs 其余镜头玻璃门+门铃绳，门区两套布景；②manifest.command 声明 4s 却 duration=6 且无 ffmpeg -t 4，时长不可复现。
- platform：publish_ready=5<6（契约 §4.5）——P4 字幕/配音方案 0 分、P5 合规护栏 0 分（「剧情演绎 纯属虚构」非评审文件 grep 0、品牌/商标负向 1/14、无曲源授权口径）；P3 母版口径仅 1 分源于 S2-01 未裁剪、S2-03 仍 Copy-Item 静默兜底。
- 分数闸门：scores.visual=5、scores.publish_ready=5，均 <6（compliance 实测 6，不构成 block）。

## 上一轮 blocking 关闭情况（上轮 10 条）
- 已关闭 8 条：story S3-03 仍 38 岁短寸短袖；story S3-02 四镜未回写定稿锚；story S1-01 萝卜提前入杯；visual S3-03 五处 38 岁；visual S3-02/04/05 层间两版；platform S1-01 两版并存；platform S3-03 根因镜；platform S3-04 合影 38 岁+约 60 岁（后 3 条由本轮 review 对象明示已关闭）。
- 撤销 1 条：scores.compliance=5<6 系单值折算幽灵项，实测 compliance=6，应删除。
- 保留 1 条：scores.publish_ready=5<6，本轮仍在 blocking。
- 备注：S1-01 另留 1 条 low「半关闭·剧本第 1 拍拍法未对齐」，四层工件已同源，不阻塞。

## 本轮 issues
37 条（medium 17 / low 20）；涉及 S1-01/02/03/04、S2-01/03/04、S3-01/03/04/05、global。
regen_shots：S3-03、S1-01。

## 下一步
1. 剧本层改字（不改镜头）：4 处「煮一串」→「盛一杯热汤」、4 处「找零」→「把三枚硬币扫进抽屉」、锚串「约 50 岁」→「约 47–50 岁」。
2. story：补 S1-02b 入店过渡（或删「他没有推门」与门铃 sfx），S1-03/S2-02/S2-04 三镜提示词补右肩背包锚。
3. 执行层：S2-01 删塑料门帘 + manifest.command 补 ffmpeg -t 4 硬校验与 trim 字段；S2-03 静默兜底改 throw。
4. 合规护栏（纯文本）：S2-01/S3-03/S3-05 负向词补品牌/店招，发布模板固定「剧情演绎 纯属虚构」、禁用「真实事件」类标题、增 music_source。
5. S5 字幕方案：单镜 ≤2 条 / 5s，「三块了」「坐会儿」等标（画外），字幕避开互动栏与底部文案条。
6. 按 regen_shots 重出 S3-03、S1-01 后重跑 S4 评审，预期 visual 与 publish_ready 回到 6 以上。
