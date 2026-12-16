# anchors.md · 夜班便利店的最后一单（bible-v1 / locked）

> run: `20261216-1700-night-store-v2` ｜ pipeline: v2 ｜ 阶段：S2_bible ｜ **status: locked** ｜ version: `bible-v1` ｜ locked_at: `2026-12-16T09:01:06Z`
> 数据源：`10-script.md` 人物外形线索 / 场景线索 + `00-brief.json.style` + `15-bible/{characters,scenes,props,style-frames}/*.json`
> 用法：S3 分镜、S4 分片出图的 prompt **统一前缀**抄本文件的锚点串；第五段 negative 拼到每条 `--negative`。本文件与 `bible.json.anchors` 完全一致（人机双读）。
> **本轮事实**：`dry_run: true`，全部资产 `status: mock`，**未生成任何图片**（0 张）；`refs` 均为定版后的约定生成路径，`command` 可复制即跑。

## 一、角色锚点（characters）

- `azhe` **阿哲**：阿哲：25 岁，黑色短发，深蓝长袖工装，袖口挽到小臂，左胸工牌（编号磨得发白），右手虎口一道旧烫疤 ｜ 视图 front / side / three_quarter / expression → `15-bible/characters/azhe/{front,side,three_quarter,expression}.png`
- `guest` **客人**：客人：约 50 岁，灰白短发，深灰旧夹克，右肩磨白，右肩旧背包，肩头袖口鞋面永远全干 ｜ 视图 front / side / three_quarter / expression → `15-bible/characters/guest/{front,side,three_quarter,expression}.png`

**不可破规则**：客人任何时候不带伞、不湿、无汗无汽；湿只能出现在阿哲身上（鞋面湿、鞋边水印）。

## 二、场景锚点（scenes）

- `S1`：便利店收银台与关东煮台，冷白灯管顶光，雨夜玻璃门霓虹反射，关东煮锅白汽，墙钟 2:58 ｜ 场布板 → `15-bible/scenes/S1/plate.png` ｜ 道具 radish / paper_cup / coins / phone
- `S2`：便利店门口雨棚下，雨帘垂落，积水反光，水泥地只有一行进店脚印，立柱白花与锈铁牌，钉上干透旧伞 ｜ 场布板 → `15-bible/scenes/S2/plate.png` ｜ 道具 phone / dry_umbrella / old_badge / rust_plaque
- `S3`：便利店窗边高脚凳与收银台一角，冷白灯管，窗外雨夜霓虹映在玻璃上，凳面纸杯冒白汽，收银抽屉旧硬币 ｜ 场布板 → `15-bible/scenes/S3/plate.png` ｜ 道具 paper_cup / old_badge / phone / coins / dry_umbrella

**不可破规则**：S2 地面永远只有「进店」那一行脚印（没有出来的第二行）；S3 凳面实拍始终无人，客人只出现在玻璃倒影里；纸杯白汽 S1 最盛 → S2 仍冒 → S3 变淡。

## 三、道具锚点（props）

- `radish` 竹签白萝卜：唯一一串白萝卜，竹签串起，浮在关东煮汤面，表皮微透、汤面泛油光 → `15-bible/props/radish/ref.png`
- `paper_cup` 关东煮纸杯：白色关东煮纸杯，勺柄始终没拆，杯口冒白汽，杯内一串白萝卜 → `15-bible/props/paper_cup/ref.png`
- `coins` 三枚旧版一元硬币：三枚旧版一元硬币叠放，最上面一枚边缘发黑 → `15-bible/props/coins/ref.png`
- `phone` 倒扣的手机：黑色旧手机屏幕朝下倒扣在柜台角，S3 翻面后屏保是三年前雨棚下的合影 → `15-bible/props/phone/ref.png`
- `dry_umbrella` 干透的旧伞：深色旧伞，伞面干透无水滴，伞柄系一块褪色便利店旧工牌 → `15-bible/props/dry_umbrella/ref.png`
- `old_badge` 褪色旧工牌：褪色便利店旧工牌，塑料壳发黄、字迹磨白，编号与阿哲左胸工牌完全相同 → `15-bible/props/old_badge/ref.png`
- `rust_plaque` 白花与锈铁牌：雨棚立柱上一束褪色白花 + 锈迹铁牌，铁牌刻着三年前的日期 → `15-bible/props/rust_plaque/ref.png`

## 四、风格锚点（style）

- tone：冷调悬疑 / 冷静克制：冷白灯管、雨夜霓虹、写实电影感、手持微晃
- palette：`#0B1220` `#16233A` `#2E5266` `#7C8CA3` `#D9E2F1` `#E8F1F8`
- lens：35mm 环境主镜 / 50mm 中近景 / 85mm 证据特写，全片手持微晃、浅景深
- light：冷白灯管顶光为主光，雨夜霓虹（青蓝 + 暗红）与积水/玻璃反光作副光，人物面部低对比、边缘冷反光
- grain：轻颗粒（约 400 ISO 感），高光轻微晕开，冷调低饱和，无暖色滤镜
- `sf-01`（purpose=tone）色调风格帧：冷白灯管照亮的便利店夜班柜台，雨夜玻璃门透青蓝与暗红霓虹，冷调低饱和、轻微颗粒 → `15-bible/style-frames/01.png`
- `sf-02`（purpose=lens）镜头语言风格帧：35mm 手持微晃，隔冒白汽的关东煮锅拍柜台，前景蒸汽虚化、浅景深 → `15-bible/style-frames/02.png`
- `sf-03`（purpose=light）布光风格帧：冷白灯管顶光在头顶与左胸工牌形成硬边高光，霓虹与积水反光作副光，暗部保细节 → `15-bible/style-frames/03.png`

风格帧定版件为 `15-bible/style-frames/01.json`–`03.json`（id = `sf-01`–`sf-03`）；同目录 `sf-01.json`/`sf-02.json`/`sf-03.json` 为同一 id 的重复落盘，**不重复计数、不得另作引用**。

## 五、统一负向词（negative）

```
换脸, 年龄不符, 服装变化, 发型变化, 五官变形, 多余人物, 塑料感 3D 渲染, 过度磨皮, 廉价滤镜, 畸形手指, 文字水印, LOGO 水印, 画面撕裂
```

单项追加（拼在统一词之后）：`guest` 追加「雨伞, 肩头湿透, 鞋面水渍」；`radish` 追加「多串萝卜, 串错物料, 卡通」；`paper_cup` 追加「杯身文字, 塑料杯, 勺柄被拆开, 杯内萝卜被咬过」；`coins` 追加「新版硬币, 纸币, 硬币散落, 反光过曝」；`phone` 追加「亮屏正面, 手机品牌 LOGO」；`dry_umbrella` 追加「湿伞滴水, 亮色雨伞, 伞面张开」；`old_badge` 追加「两块编号不同, 全新工牌, 可读长段文字」；`rust_plaque` 追加「鲜花鲜艳, 无锈迹, 可读长段文字, 中文标牌」。

## 附：定版资产清单与成本（dry_run）

| 类别 | 数量 | 约定路径 | status |
|---|---|---|---|
| 角色视图 | 2 角色 × 4 视图 = 8 | `15-bible/characters/<charId>/{front,side,three_quarter,expression}.png` | mock |
| 场景场布板 | 3 | `15-bible/scenes/<S1\|S2\|S3>/plate.png` | mock |
| 道具参考 | 7 | `15-bible/props/<propId>/ref.png` | mock |
| 风格帧 | 3（tone / lens / light） | `15-bible/style-frames/01.png`–`03.png` | mock |
| **合计** | **21 张，已生成 0 张** | 全部为约定生成路径 | 全 mock |

- 生图单价未注册（registry 无 `image` 槽位），按 ¥0.3/张估算：21 × ¥0.3 = **¥6.3（估算值）**；`dry_run: true` 实际支出 **¥0**，无 mp4/png 产出。
- G2 自检：`status=locked` ✅ ｜ `version=bible-v1` ✅ ｜ 每角色 4 视图（≥3）✅ ｜ 每场景 1 板 + 道具清单 ✅ ｜ 道具 7 件均有 refs + 锚点 ✅ ｜ 风格帧 3（含 tone）✅ ｜ `anchors.md` 五段齐全且与 `bible.anchors` 一致 ✅
- 命名待统一项：`props/dry_umbrella.json` 内 refs 写 `ref-01.png`，与 bible/本文件的 `ref.png` 为同一张图的旧写法，以 bible 为准（CS2 确认）。
- 待 CS2 人工确认：阿哲 / 客人「深色长裤」为剧本未写的配套补全；客人年龄按剧本「约 50 岁」定版。
