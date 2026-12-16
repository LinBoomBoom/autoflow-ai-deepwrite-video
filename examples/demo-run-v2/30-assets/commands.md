# 30-assets/commands.md · 逐镜出片命令（run 20261216-1700-night-store-v2）

> 生成者：S4 asset-sum（汇总，不生成素材）｜ 生成时间：2026-12-16T09:30:19.875Z｜ 第 2 次汇总（seg-S3 已回灌重出，rework_round=2）
> **dry_run = true：以下 15 条命令一条都未执行，未产出任何 mp4/png，也未调用付费 API。**
> `manifest.json` 中全部 `status=mock`、`cost_cny=0`，与「未执行」一致。

## 0. 前置：环境变量与路径基准

| 项 | 值 |
|---|---|
| 项目根 | `C:/Users/EDY/Desktop/剧本V1` |
| 本 run | `runs/20261216-1700-night-store-v2` |
| 密钥（环境变量占位，绝不写死） | `$env:MINIMAX_API_KEY`（primary/fallback MiniMax-H3）、`$env:DASHSCOPE_API_KEY`（cheap 万相通义） |
| 画幅 / 目标时长 | 9:16 / 60s（本 run 实排 60s） |
| 预算 | cap ¥60，熔断线 0.8×cap = ¥48.00；本 run 预估 ¥34.00（56.7%） |
| 单价口径 | MiniMax-H3 草稿 ¥2.5/5s（primary）、wan2.2-kf2v-flash ¥1.0/5s（cheap 空镜）、成片 2K ¥4.0/5s |
| 计费公式 | `est = ceil(duration_sec/5) × 单价`，未按实际执行扣费 |

依赖：`npx`（Node 22）、`ffmpeg`（抽尾帧）、`skillhub` 技能包；按 registry 固定版本执行，禁止装依赖之外的改动。

### 0.1 命令风格差异（照抄自逐镜记录，未做统一）

三个片段由不同 worker 产出，命令写法共 5 种组合，**均按 `shot-*.json.command` 原样收录**（不改提示词、不改命令）。真实模式首跑前需 producer 确认统一口径：

| 命令风格 | 镜头 |
|---|---|
| npx skillhub@latest run ｜ --output ｜ 绝对路径 ｜ --resolution 720p | S1-01, S1-02, S1-03, S1-04, S1-05 |
| npx skillhub-install + npx @ns/skill@ver ｜ --out ｜ 绝对路径 ｜ --resolution 720P | S2-01, S2-03 |
| npx skillhub-install + npx @ns/skill@ver ｜ --out ｜ 绝对路径 ｜ --resolution 768P | S2-02, S2-04, S2-05 |
| npx skillhub@latest run ｜ --output ｜ 绝对路径 ｜ --resolution 768P | S3-01, S3-03, S3-04, S3-05 |
| npx skillhub@latest run ｜ --output ｜ 绝对路径 ｜ --resolution 720P | S3-02 |

`resolution` 字段按逐镜记录原样收录：**S1/S2 记 `720p`、S3（本轮重出）记 `768P`**，二者指 MiniMax-H3 同一草稿 768P 档；本次未擅自改 S1/S2 记录（改别人片段的工件越权），真实模式前由 producer 统一口径。

## 1. 汇总

| 片段 | 场景 | 镜数 | 时长 | 预估成本 | chain_ok | 状态 |
|---|---|---|---|---|---|---|
| seg-S1 | S1 | 5 | 22s | ¥13.50 | true | mock |
| seg-S2 | S2 | 5 | 20s | ¥9.50 | true | mock |
| seg-S3 | S3 | 5 | 18s | ¥11.00 | true | mock |
| **合计** | — | **15** | **60s** | **¥34.00** | 全 true | **mock=15, ok=0, failed=0** |

## 2. 链结构（段内串行，跨段 cut 不接帧）

**seg-S1**（S1，5 镜，chain_ok=true）

```
S1-01 ref2v(15-bible/characters/azhe/three_quarter.png + 15-bible/scenes/S1/plate.png + 15-bible/style-frames/02.png)
→ S1-02 fl2v(first=S1-01-last.png)
→ S1-03 fl2v(first=S1-02-last.png)
→ S1-04 fl2v(first=S1-03-last.png)
→ S1-05 fl2v(first=S1-04-last.png)
```

**seg-S2**（S2，5 镜，chain_ok=true）

```
S2-01 ref2v(15-bible/scenes/S2/plate.png + 15-bible/style-frames/01.png)
→ S2-02 fl2v(first=S2-01-last.png)
→ S2-03 fl2v(first=S2-02-last.png)
→ S2-04 fl2v(first=S2-03-last.png)
→ S2-05 fl2v(first=S2-04-last.png)
```

**seg-S3**（S3，5 镜，chain_ok=true）

```
S3-01 ref2v(15-bible/characters/azhe/three_quarter.png + 15-bible/characters/azhe/front.png + 15-bible/scenes/S3/plate.png + 15-bible/props/dry_umbrella/ref.png + 15-bible/props/old_badge/ref.png)
→ S3-02 fl2v(first=S3-01-last.png)
→ S3-03 fl2v(first=S3-02-last.png)
→ S3-04 fl2v(first=S3-03-last.png)
→ S3-05 fl2v(first=S3-04-last.png)
```

## 3. 逐镜命令

### 片段 seg-S1 · 场景 S1 · 5 镜 / 22s / 预估 ¥13.50

段内串行：第 1 镜 `ref2v` 起镜，其后每镜 `fl2v` 的 `--first-frame` **逐字等于上一镜 `last_frame_ref`**；每镜出片后必须抽尾帧再进下一镜。

#### S1-01 · ref2v · MiniMax-H3 · 4s · 预估 ¥2.50

| 字段 | 值 |
|---|---|
| 模式 | `ref2v`（参考生视频，`--ref` 指向 bible 定版图） |
| 模型 / 档位 | `MiniMax-H3`（status=mock，720p） |
| 时长 / 计费单元 | 4s / 1 单元 |
| 输入参考图（--ref） | `15-bible/characters/azhe/three_quarter.png`<br>`15-bible/scenes/S1/plate.png`<br>`15-bible/style-frames/02.png` |
| 命令风格（照抄自 S1-01.json） | npx skillhub@latest run ｜ --output ｜ 绝对路径 ｜ --resolution 720p |
| 输出（--out / --output） | `runs/20261216-1700-night-store-v2/30-assets/S1-01.mp4` |
| 尾帧（出片后抽取） | `runs/20261216-1700-night-store-v2/30-assets/frames/S1-01-last.png` |
| 状态 / 尝试 | `mock` / attempts=1 |

```powershell
# 溯源：registry primary = @beatra-ai/beatra-ai-video-studio（底层 MiniMax-H3，草稿 768P/720p ¥2.5/5s）；技能内部 CLI/HTTP 端点未公开，出片走同底座 MiniMax-H3 出片接口，密钥一律环境变量占位。
# 路径基准：bible 参考图写作 15-bible/... 是「run 根相对」，命令里按 runs/20261216-1700-night-store-v2/ 前缀解析；输出与尾帧写作 runs/<runId>/30-assets/... 是「项目根相对」，命令里按绝对路径解析。
# 段内第 1 镜：mode=ref2v，--ref 指向 bible 定版图（15-bible/characters/azhe/three_quarter.png / 15-bible/scenes/S1/plate.png / 15-bible/style-frames/02.png）；本镜尾帧抽到 runs/20261216-1700-night-store-v2/30-assets/frames/S1-01-last.png 后即 S1-02 的 --first-frame。
# 时长 4s（计费按契约 ceil(4/5)=1 × 5s 单元 × ¥2.5 = ¥2.50 估算；若模型无 4s 原生档、请求被抬到 6s，实际账单以厂商档位为准，末尾 ffmpeg 裁齐到 4s）。
# dry_run=true 现状：以下命令一条未执行；S1-01.mp4 与 frames/S1-01-last.png 均未生成（status=mock，非造假）。
if (-not $env:MINIMAX_API_KEY) { throw 'missing env MINIMAX_API_KEY（真实模式必需，dry_run 不执行）' }
$out = "C:/Users/EDY/Desktop/剧本V1/runs/20261216-1700-night-store-v2/30-assets/S1-01.mp4"
$ref0 = "C:/Users/EDY/Desktop/剧本V1/runs/20261216-1700-night-store-v2/15-bible/characters/azhe/three_quarter.png"
$ref1 = "C:/Users/EDY/Desktop/剧本V1/runs/20261216-1700-night-store-v2/15-bible/scenes/S1/plate.png"
$ref2 = "C:/Users/EDY/Desktop/剧本V1/runs/20261216-1700-night-store-v2/15-bible/style-frames/02.png"
npx --yes skillhub@latest run beatra-ai-video-studio --mode ref2v --model "MiniMax-H3" --resolution 720p --aspect-ratio 9:16 --duration 4 --ref $ref0 --ref $ref1 --ref $ref2 --prompt "【bible-v1 锚点串·全片逐字锁定·locked_at 2026-12-16T09:01:06Z】人物锚：阿哲：25 岁，黑色短发，深蓝长袖工装，袖口挽到小臂，左胸工牌（编号磨得发白），右手虎口一道旧烫疤；场景锚（S1）：便利店收银台与关东煮台，冷白灯管顶光，雨夜玻璃门霓虹反射，关东煮锅白汽，墙钟 2:58；道具锚：唯一一串白萝卜，竹签串起，浮在关东煮汤面，表皮微透、汤面泛油光；风格锚：冷调悬疑 / 冷静克制：冷白灯管、雨夜霓虹、写实电影感、手持微晃；统一负向锚：换脸, 年龄不符, 服装变化, 发型变化, 五官变形, 多余人物, 塑料感 3D 渲染, 过度磨皮, 廉价滤镜, 畸形手指, 文字水印, LOGO 水印, 画面撕裂。 cinematic extreme close-up, handheld macro shot on a stainless steel oden pot at a night convenience store counter at 2:58 AM, the pot lid lifted a slit, thick white steam bursting into the lens and filling the upper foreground, the only radish skewer floating on the broth with translucent skin and oily sheen; the forearm of a 25-year-old male clerk with short black hair in a dark navy long-sleeve work uniform with cuffs rolled to the forearm enters from the lower right, a worn name badge on his left chest catching hard cold white fluorescent light, an old scald scar on the back of his right hand; blurred counter edge and rain-streaked glass door with neon reflection behind, cold blue desaturated grade, light film grain, shallow depth of field, 9:16 vertical" --negative-prompt "换脸, 年龄不符, 服装变化, 发型变化, 五官变形, 多余人物, 塑料感 3D 渲染, 过度磨皮, 廉价滤镜, 畸形手指, 文字水印, LOGO 水印, 画面撕裂, 多余路人, 多串萝卜, 串错物料, 蒸汽过曝成白屏, 手部变形, 卡通感" --output $out
if (-not (Test-Path $out) -or (Get-Item $out).Length -le 0) { throw 'output missing or 0 bytes' }
ffmpeg -y -i $out -t 4 -c copy "$out.cut.mp4"; if (Test-Path "$out.cut.mp4") { Move-Item -Force "$out.cut.mp4" $out }
ffmpeg -y -sseof -0.15 -i $out -frames:v 1 -update 1 "C:/Users/EDY/Desktop/剧本V1/runs/20261216-1700-night-store-v2/30-assets/frames/S1-01-last.png"
```

#### S1-02 · fl2v · wan2.2-kf2v-flash · 3s · 预估 ¥1.00

| 字段 | 值 |
|---|---|
| 模式 | `fl2v`（首帧接力，`--first-frame` = 上一镜尾帧） |
| 模型 / 档位 | `wan2.2-kf2v-flash`（status=mock，720p） |
| 时长 / 计费单元 | 3s / 1 单元 |
| 首帧（--first-frame） | `runs/20261216-1700-night-store-v2/30-assets/frames/S1-01-last.png` |
| 命令风格（照抄自 S1-02.json） | npx skillhub@latest run ｜ --output ｜ 绝对路径 ｜ --resolution 720p |
| 输出（--out / --output） | `runs/20261216-1700-night-store-v2/30-assets/S1-02.mp4` |
| 尾帧（出片后抽取） | `runs/20261216-1700-night-store-v2/30-assets/frames/S1-02-last.png` |
| 状态 / 尝试 | `mock` / attempts=1 |

```powershell
# 溯源：registry cheap = @indiv-skill/video-master，默认路由到万相通义 wan2.2-kf2v-flash（首尾帧 720P ¥1.0/5s）；本镜为无人物空镜，registry 规定 cheap 只准用于空镜/转场，故允许走 cheap 档。
# 路径基准：首帧写作 runs/<runId>/30-assets/frames/... 是「项目根相对」，命令里按绝对路径解析。
# 段内第 2 镜：mode=fl2v，--first-frame 逐字等于上一镜 last_frame_ref（runs/20261216-1700-night-store-v2/30-assets/frames/S1-01-last.png），不跨段、不改链、不用 t2v 顶替。
# 时长 3s（计费按契约 ceil(3/5)=1 × 5s 单元 × ¥1 = ¥1.00 估算；实际账单以厂商档位为准，末尾 ffmpeg 裁齐到 3s）。
# dry_run=true 现状：以下命令一条未执行；S1-02.mp4 与 frames/S1-02-last.png 均未生成（status=mock，非造假）。
if (-not $env:DASHSCOPE_API_KEY) { throw 'missing env DASHSCOPE_API_KEY（真实模式必需，dry_run 不执行）' }
$out = "C:/Users/EDY/Desktop/剧本V1/runs/20261216-1700-night-store-v2/30-assets/S1-02.mp4"
$ff = "C:/Users/EDY/Desktop/剧本V1/runs/20261216-1700-night-store-v2/30-assets/frames/S1-01-last.png"
if (-not (Test-Path $ff)) { throw 'missing first frame: $ff（链断，从本镜起重跑，禁止 t2v 顶替）' }
npx --yes skillhub@latest run video-master --mode fl2v --model "wan2.2-kf2v-flash" --resolution 720p --aspect-ratio 9:16 --duration 3 --first-frame $ff --prompt "【bible-v1 锚点串·全片逐字锁定·locked_at 2026-12-16T09:01:06Z】场景锚（S1）：便利店收银台与关东煮台，冷白灯管顶光，雨夜玻璃门霓虹反射，关东煮锅白汽，墙钟 2:58；道具锚：唯一一串白萝卜，竹签串起，浮在关东煮汤面，表皮微透、汤面泛油光 ｜ 黑色旧手机屏幕朝下倒扣在柜台角，S3 翻面后屏保是三年前雨棚下的合影；风格锚：冷调悬疑 / 冷静克制：冷白灯管、雨夜霓虹、写实电影感、手持微晃；统一负向锚：换脸, 年龄不符, 服装变化, 发型变化, 五官变形, 多余人物, 塑料感 3D 渲染, 过度磨皮, 廉价滤镜, 畸形手指, 文字水印, LOGO 水印, 画面撕裂。 cinematic wide establishing shot, empty night convenience store checkout counter and oden station at 2:58 AM with no people in frame, hard cold white fluorescent ceiling light, cash register and a half-open drawer at frame left, a black old phone lying face down on the counter corner, stainless steel oden pot with its lid half open at frame right and slow white steam rising, only one radish skewer left in the pot, a wall clock stopped at 2:58 in the background, vertical rain running down the glass door with cyan and dim red neon reflections, glossy tiled floor, cool desaturated palette, light film grain, static camera with faint handheld breathing, 9:16 vertical, shallow depth of field" --negative-prompt "换脸, 年龄不符, 服装变化, 发型变化, 五官变形, 多余人物, 塑料感 3D 渲染, 过度磨皮, 廉价滤镜, 畸形手指, 文字水印, LOGO 水印, 画面撕裂, 多余路人, 人物入画, 墙钟读数错误, 多串萝卜, 地面积水, 过曝, 卡通感" --output $out
if (-not (Test-Path $out) -or (Get-Item $out).Length -le 0) { throw 'output missing or 0 bytes' }
ffmpeg -y -i $out -t 3 -c copy "$out.cut.mp4"; if (Test-Path "$out.cut.mp4") { Move-Item -Force "$out.cut.mp4" $out }
ffmpeg -y -sseof -0.15 -i $out -frames:v 1 -update 1 "C:/Users/EDY/Desktop/剧本V1/runs/20261216-1700-night-store-v2/30-assets/frames/S1-02-last.png"
```

#### S1-03 · fl2v · MiniMax-H3 · 5s · 预估 ¥2.50

| 字段 | 值 |
|---|---|
| 模式 | `fl2v`（首帧接力，`--first-frame` = 上一镜尾帧） |
| 模型 / 档位 | `MiniMax-H3`（status=mock，720p） |
| 时长 / 计费单元 | 5s / 1 单元 |
| 首帧（--first-frame） | `runs/20261216-1700-night-store-v2/30-assets/frames/S1-02-last.png` |
| 命令风格（照抄自 S1-03.json） | npx skillhub@latest run ｜ --output ｜ 绝对路径 ｜ --resolution 720p |
| 输出（--out / --output） | `runs/20261216-1700-night-store-v2/30-assets/S1-03.mp4` |
| 尾帧（出片后抽取） | `runs/20261216-1700-night-store-v2/30-assets/frames/S1-03-last.png` |
| 状态 / 尝试 | `mock` / attempts=1 |

```powershell
# 溯源：registry primary = @beatra-ai/beatra-ai-video-studio（底层 MiniMax-H3，草稿 768P/720p ¥2.5/5s）；技能内部 CLI/HTTP 端点未公开，出片走同底座 MiniMax-H3 出片接口，密钥一律环境变量占位。
# 路径基准：首帧写作 runs/<runId>/30-assets/frames/... 是「项目根相对」，命令里按绝对路径解析。
# 段内第 3 镜：mode=fl2v，--first-frame 逐字等于上一镜 last_frame_ref（runs/20261216-1700-night-store-v2/30-assets/frames/S1-02-last.png），不跨段、不改链、不用 t2v 顶替。
# 时长 5s（计费按契约 ceil(5/5)=1 × 5s 单元 × ¥2.5 = ¥2.50 估算；实际账单以厂商档位为准，末尾 ffmpeg 裁齐到 5s）。
# dry_run=true 现状：以下命令一条未执行；S1-03.mp4 与 frames/S1-03-last.png 均未生成（status=mock，非造假）。
if (-not $env:MINIMAX_API_KEY) { throw 'missing env MINIMAX_API_KEY（真实模式必需，dry_run 不执行）' }
$out = "C:/Users/EDY/Desktop/剧本V1/runs/20261216-1700-night-store-v2/30-assets/S1-03.mp4"
$ff = "C:/Users/EDY/Desktop/剧本V1/runs/20261216-1700-night-store-v2/30-assets/frames/S1-02-last.png"
if (-not (Test-Path $ff)) { throw 'missing first frame: $ff（链断，从本镜起重跑，禁止 t2v 顶替）' }
npx --yes skillhub@latest run beatra-ai-video-studio --mode fl2v --model "MiniMax-H3" --resolution 720p --aspect-ratio 9:16 --duration 5 --first-frame $ff --prompt "【bible-v1 锚点串·全片逐字锁定·locked_at 2026-12-16T09:01:06Z】人物锚：阿哲：25 岁，黑色短发，深蓝长袖工装，袖口挽到小臂，左胸工牌（编号磨得发白），右手虎口一道旧烫疤 ｜ 客人：约 50 岁，灰白短发，深灰旧夹克，右肩磨白，右肩旧背包，肩头袖口鞋面永远全干；场景锚（S1）：便利店收银台与关东煮台，冷白灯管顶光，雨夜玻璃门霓虹反射，关东煮锅白汽，墙钟 2:58；道具锚：黑色旧手机屏幕朝下倒扣在柜台角，S3 翻面后屏保是三年前雨棚下的合影；风格锚：冷调悬疑 / 冷静克制：冷白灯管、雨夜霓虹、写实电影感、手持微晃；统一负向锚：换脸, 年龄不符, 服装变化, 发型变化, 五官变形, 多余人物, 塑料感 3D 渲染, 过度磨皮, 廉价滤镜, 畸形手指, 文字水印, LOGO 水印, 画面撕裂。 cinematic medium shot behind the counter, Azhe, a 25-year-old male clerk with short black hair in a dark navy long-sleeve work uniform with cuffs rolled to the forearm and a worn pale name badge on his left chest, lifts his eyes to the wall clock at 2:58 and nudges a face-down black old phone aside with his right hand; the door chime rings, a guest about 50 years old with short grey-white hair, a worn dark grey jacket with a faded right shoulder and an old backpack on his right shoulder, steps up to the counter, his shoulders, cuffs and shoes completely dry with no water marks; vertical rain and blurred neon behind the glass door, hard cold white key light on both faces, cool desaturated grade, handheld micro shake with a slight lateral move, shallow depth of field, 9:16 vertical, light film grain" --negative-prompt "换脸, 年龄不符, 服装变化, 发型变化, 五官变形, 多余人物, 塑料感 3D 渲染, 过度磨皮, 廉价滤镜, 畸形手指, 文字水印, LOGO 水印, 画面撕裂, 多余路人, 肩头湿透, 鞋面水渍, 雨伞, 多人入画, 带文字的店招" --output $out
if (-not (Test-Path $out) -or (Get-Item $out).Length -le 0) { throw 'output missing or 0 bytes' }
ffmpeg -y -i $out -t 5 -c copy "$out.cut.mp4"; if (Test-Path "$out.cut.mp4") { Move-Item -Force "$out.cut.mp4" $out }
ffmpeg -y -sseof -0.15 -i $out -frames:v 1 -update 1 "C:/Users/EDY/Desktop/剧本V1/runs/20261216-1700-night-store-v2/30-assets/frames/S1-03-last.png"
```

#### S1-04 · fl2v · MiniMax-H3 · 4s · 预估 ¥2.50

| 字段 | 值 |
|---|---|
| 模式 | `fl2v`（首帧接力，`--first-frame` = 上一镜尾帧） |
| 模型 / 档位 | `MiniMax-H3`（status=mock，720p） |
| 时长 / 计费单元 | 4s / 1 单元 |
| 首帧（--first-frame） | `runs/20261216-1700-night-store-v2/30-assets/frames/S1-03-last.png` |
| 命令风格（照抄自 S1-04.json） | npx skillhub@latest run ｜ --output ｜ 绝对路径 ｜ --resolution 720p |
| 输出（--out / --output） | `runs/20261216-1700-night-store-v2/30-assets/S1-04.mp4` |
| 尾帧（出片后抽取） | `runs/20261216-1700-night-store-v2/30-assets/frames/S1-04-last.png` |
| 状态 / 尝试 | `mock` / attempts=1 |

```powershell
# 溯源：registry primary = @beatra-ai/beatra-ai-video-studio（底层 MiniMax-H3，草稿 768P/720p ¥2.5/5s）；技能内部 CLI/HTTP 端点未公开，出片走同底座 MiniMax-H3 出片接口，密钥一律环境变量占位。
# 路径基准：首帧写作 runs/<runId>/30-assets/frames/... 是「项目根相对」，命令里按绝对路径解析。
# 段内第 4 镜：mode=fl2v，--first-frame 逐字等于上一镜 last_frame_ref（runs/20261216-1700-night-store-v2/30-assets/frames/S1-03-last.png），不跨段、不改链、不用 t2v 顶替。
# 时长 4s（计费按契约 ceil(4/5)=1 × 5s 单元 × ¥2.5 = ¥2.50 估算；实际账单以厂商档位为准，末尾 ffmpeg 裁齐到 4s）。
# dry_run=true 现状：以下命令一条未执行；S1-04.mp4 与 frames/S1-04-last.png 均未生成（status=mock，非造假）。
if (-not $env:MINIMAX_API_KEY) { throw 'missing env MINIMAX_API_KEY（真实模式必需，dry_run 不执行）' }
$out = "C:/Users/EDY/Desktop/剧本V1/runs/20261216-1700-night-store-v2/30-assets/S1-04.mp4"
$ff = "C:/Users/EDY/Desktop/剧本V1/runs/20261216-1700-night-store-v2/30-assets/frames/S1-03-last.png"
if (-not (Test-Path $ff)) { throw 'missing first frame: $ff（链断，从本镜起重跑，禁止 t2v 顶替）' }
npx --yes skillhub@latest run beatra-ai-video-studio --mode fl2v --model "MiniMax-H3" --resolution 720p --aspect-ratio 9:16 --duration 4 --first-frame $ff --prompt "【bible-v1 锚点串·全片逐字锁定·locked_at 2026-12-16T09:01:06Z】人物锚：阿哲：25 岁，黑色短发，深蓝长袖工装，袖口挽到小臂，左胸工牌（编号磨得发白），右手虎口一道旧烫疤 ｜ 客人：约 50 岁，灰白短发，深灰旧夹克，右肩磨白，右肩旧背包，肩头袖口鞋面永远全干；场景锚（S1）：便利店收银台与关东煮台，冷白灯管顶光，雨夜玻璃门霓虹反射，关东煮锅白汽，墙钟 2:58；道具锚：唯一一串白萝卜，竹签串起，浮在关东煮汤面，表皮微透、汤面泛油光 ｜ 白色关东煮纸杯，勺柄始终没拆，杯口冒白汽，杯内一串白萝卜 ｜ 三枚旧版一元硬币叠放，最上面一枚边缘发黑；风格锚：冷调悬疑 / 冷静克制：冷白灯管、雨夜霓虹、写实电影感、手持微晃；统一负向锚：换脸, 年龄不符, 服装变化, 发型变化, 五官变形, 多余人物, 塑料感 3D 渲染, 过度磨皮, 廉价滤镜, 畸形手指, 文字水印, LOGO 水印, 画面撕裂。 cinematic close-up looking down at the checkout counter under hard cold white overhead light, a white oden paper cup resting on the counter with an unopened spoon still in it, steam rising from the rim, one radish skewer inside with translucent skin; the hand of Azhe, a 25-year-old clerk with short black hair in a dark navy long-sleeve uniform with cuffs rolled to the forearm and an old scald scar at the base of his right thumb, slides the skewer into the cup and pushes it to frame right; the dry hand of the guest, about 50 years old with short grey-white hair in a worn dark grey jacket, sets down three stacked old one-yuan coins with a blackened rim on the top one, no moisture on his fingertips; crisp reflections on the counter surface, shallow depth of field, handheld slight push down, 9:16 vertical, light film grain" --negative-prompt "换脸, 年龄不符, 服装变化, 发型变化, 五官变形, 多余人物, 塑料感 3D 渲染, 过度磨皮, 廉价滤镜, 畸形手指, 文字水印, LOGO 水印, 画面撕裂, 多余路人, 多串萝卜, 杯身文字, 塑料杯, 勺柄被拆开, 新版硬币, 纸币, 硬币散落, 手上水滴" --output $out
if (-not (Test-Path $out) -or (Get-Item $out).Length -le 0) { throw 'output missing or 0 bytes' }
ffmpeg -y -i $out -t 4 -c copy "$out.cut.mp4"; if (Test-Path "$out.cut.mp4") { Move-Item -Force "$out.cut.mp4" $out }
ffmpeg -y -sseof -0.15 -i $out -frames:v 1 -update 1 "C:/Users/EDY/Desktop/剧本V1/runs/20261216-1700-night-store-v2/30-assets/frames/S1-04-last.png"
```

#### S1-05 · fl2v · MiniMax-H3 · 6s · 预估 ¥5.00

| 字段 | 值 |
|---|---|
| 模式 | `fl2v`（首帧接力，`--first-frame` = 上一镜尾帧） |
| 模型 / 档位 | `MiniMax-H3`（status=mock，720p） |
| 时长 / 计费单元 | 6s / 2 单元 |
| 首帧（--first-frame） | `runs/20261216-1700-night-store-v2/30-assets/frames/S1-04-last.png` |
| 命令风格（照抄自 S1-05.json） | npx skillhub@latest run ｜ --output ｜ 绝对路径 ｜ --resolution 720p |
| 输出（--out / --output） | `runs/20261216-1700-night-store-v2/30-assets/S1-05.mp4` |
| 尾帧（出片后抽取） | `runs/20261216-1700-night-store-v2/30-assets/frames/S1-05-last.png` |
| 状态 / 尝试 | `mock` / attempts=1 |

```powershell
# 溯源：registry primary = @beatra-ai/beatra-ai-video-studio（底层 MiniMax-H3，草稿 768P/720p ¥2.5/5s）；技能内部 CLI/HTTP 端点未公开，出片走同底座 MiniMax-H3 出片接口，密钥一律环境变量占位。
# 路径基准：首帧写作 runs/<runId>/30-assets/frames/... 是「项目根相对」，命令里按绝对路径解析。
# 段内第 5 镜：mode=fl2v，--first-frame 逐字等于上一镜 last_frame_ref（runs/20261216-1700-night-store-v2/30-assets/frames/S1-04-last.png），不跨段、不改链、不用 t2v 顶替。
# 时长 6s（计费按契约 ceil(6/5)=2 × 5s 单元 × ¥2.5 = ¥5.00 估算；实际账单以厂商档位为准，末尾 ffmpeg 裁齐到 6s）。
# dry_run=true 现状：以下命令一条未执行；S1-05.mp4 与 frames/S1-05-last.png 均未生成（status=mock，非造假）。
if (-not $env:MINIMAX_API_KEY) { throw 'missing env MINIMAX_API_KEY（真实模式必需，dry_run 不执行）' }
$out = "C:/Users/EDY/Desktop/剧本V1/runs/20261216-1700-night-store-v2/30-assets/S1-05.mp4"
$ff = "C:/Users/EDY/Desktop/剧本V1/runs/20261216-1700-night-store-v2/30-assets/frames/S1-04-last.png"
if (-not (Test-Path $ff)) { throw 'missing first frame: $ff（链断，从本镜起重跑，禁止 t2v 顶替）' }
npx --yes skillhub@latest run beatra-ai-video-studio --mode fl2v --model "MiniMax-H3" --resolution 720p --aspect-ratio 9:16 --duration 6 --first-frame $ff --prompt "【bible-v1 锚点串·全片逐字锁定·locked_at 2026-12-16T09:01:06Z】人物锚：阿哲：25 岁，黑色短发，深蓝长袖工装，袖口挽到小臂，左胸工牌（编号磨得发白），右手虎口一道旧烫疤 ｜ 客人：约 50 岁，灰白短发，深灰旧夹克，右肩磨白，右肩旧背包，肩头袖口鞋面永远全干；场景锚（S1）：便利店收银台与关东煮台，冷白灯管顶光，雨夜玻璃门霓虹反射，关东煮锅白汽，墙钟 2:58；道具锚：白色关东煮纸杯，勺柄始终没拆，杯口冒白汽，杯内一串白萝卜；风格锚：冷调悬疑 / 冷静克制：冷白灯管、雨夜霓虹、写实电影感、手持微晃；统一负向锚：换脸, 年龄不符, 服装变化, 发型变化, 五官变形, 多余人物, 塑料感 3D 渲染, 过度磨皮, 廉价滤镜, 畸形手指, 文字水印, LOGO 水印, 画面撕裂。 cinematic medium close shot from a slightly low angle that includes the floor, Azhe, a 25-year-old clerk with short black hair in a dark navy long-sleeve uniform with cuffs rolled to the forearm and a worn badge on his left chest, looks down and pulls open the cash drawer, his hand searching for change; the camera tilts down to the tiles, a ring of water around his wet dark sneakers while the tiles under the guest's shoes stay bone dry; the guest, about 50 years old with short grey-white hair, a worn dark grey jacket and an old backpack, is already walking away with a steaming white paper cup toward the window stool, leaving no wet footprints; vertical rain and neon reflections on the glass door behind, hard cold white top light, cool desaturated grade, handheld micro shake, shallow depth of field, 9:16 vertical, light film grain" --negative-prompt "换脸, 年龄不符, 服装变化, 发型变化, 五官变形, 多余人物, 塑料感 3D 渲染, 过度磨皮, 廉价滤镜, 畸形手指, 文字水印, LOGO 水印, 画面撕裂, 多余路人, 湿鞋印拖痕, 客人鞋面水渍, 雨伞, 地面多行脚印, 地面积水" --output $out
if (-not (Test-Path $out) -or (Get-Item $out).Length -le 0) { throw 'output missing or 0 bytes' }
ffmpeg -y -i $out -t 6 -c copy "$out.cut.mp4"; if (Test-Path "$out.cut.mp4") { Move-Item -Force "$out.cut.mp4" $out }
ffmpeg -y -sseof -0.15 -i $out -frames:v 1 -update 1 "C:/Users/EDY/Desktop/剧本V1/runs/20261216-1700-night-store-v2/30-assets/frames/S1-05-last.png"
```

### 片段 seg-S2 · 场景 S2 · 5 镜 / 20s / 预估 ¥9.50

段内串行：第 1 镜 `ref2v` 起镜，其后每镜 `fl2v` 的 `--first-frame` **逐字等于上一镜 `last_frame_ref`**；每镜出片后必须抽尾帧再进下一镜。

#### S2-01 · ref2v · wan2.2-kf2v-flash · 3s · 预估 ¥1.00

| 字段 | 值 |
|---|---|
| 模式 | `ref2v`（参考生视频，`--ref` 指向 bible 定版图） |
| 模型 / 档位 | `wan2.2-kf2v-flash`（status=mock，720p） |
| 时长 / 计费单元 | 3s / 1 单元 |
| 输入参考图（--ref） | `15-bible/scenes/S2/plate.png`<br>`15-bible/style-frames/01.png` |
| 命令风格（照抄自 S2-01.json） | npx skillhub-install + npx @ns/skill@ver ｜ --out ｜ 绝对路径 ｜ --resolution 720P |
| 输出（--out / --output） | `runs/20261216-1700-night-store-v2/30-assets/S2-01.mp4` |
| 尾帧（出片后抽取） | `runs/20261216-1700-night-store-v2/30-assets/frames/S2-01-last.png` |
| 状态 / 尝试 | `mock` / attempts=1 |

```powershell
$R='C:/Users/EDY/Desktop/剧本V1/runs/20261216-1700-night-store-v2'; if(-not $env:DASHSCOPE_API_KEY){throw 'missing env DASHSCOPE_API_KEY'}; npx -y skillhub-install '@indiv-skill/video-master'; if(-not (Test-Path "$R/15-bible/scenes/S2/plate.png")){throw 'missing ref: 15-bible/scenes/S2/plate.png（bible 图未生成，禁止自己造图）'}; if(-not (Test-Path "$R/15-bible/style-frames/01.png")){throw 'missing ref: 15-bible/style-frames/01.png（bible 图未生成，禁止自己造图）'}; $p=(Get-Content -Raw -Encoding UTF8 "$R/30-assets/shot-S2-01.json"|ConvertFrom-Json).prompt_used; npx -y @indiv-skill/video-master@1.0.1 generate --model 'wan2.2-kf2v-flash' --mode ref2v --ref "$R/15-bible/scenes/S2/plate.png" --ref "$R/15-bible/style-frames/01.png" --prompt $p --negative '换脸, 年龄不符, 服装变化, 发型变化, 五官变形, 多余人物, 塑料感 3D 渲染, 过度磨皮, 廉价滤镜, 畸形手指, 文字水印, LOGO 水印, 画面撕裂, 多余路人, 湿伞滴水, 鲜花鲜艳, 可读长段文字, 店面招牌文字' --duration 3 --resolution 720P --aspect 9:16 --out "$R/30-assets/S2-01.mp4"; if(-not (Test-Path "$R/30-assets/S2-01.mp4")){throw 'output missing: S2-01.mp4'}; New-Item -ItemType Directory -Force -Path "$R/30-assets/frames"|Out-Null; ffmpeg -y -sseof -0.1 -i "$R/30-assets/S2-01.mp4" -frames:v 1 "$R/30-assets/frames/S2-01-last.png"; if(-not ((Get-Item "$R/30-assets/frames/S2-01-last.png").Length -gt 0)){throw 'last frame empty: S2-01-last.png'}
```

#### S2-02 · fl2v · MiniMax-H3 · 4s · 预估 ¥2.50

| 字段 | 值 |
|---|---|
| 模式 | `fl2v`（首帧接力，`--first-frame` = 上一镜尾帧） |
| 模型 / 档位 | `MiniMax-H3`（status=mock，720p） |
| 时长 / 计费单元 | 4s / 1 单元 |
| 首帧（--first-frame） | `runs/20261216-1700-night-store-v2/30-assets/frames/S2-01-last.png` |
| 命令风格（照抄自 S2-02.json） | npx skillhub-install + npx @ns/skill@ver ｜ --out ｜ 绝对路径 ｜ --resolution 768P |
| 输出（--out / --output） | `runs/20261216-1700-night-store-v2/30-assets/S2-02.mp4` |
| 尾帧（出片后抽取） | `runs/20261216-1700-night-store-v2/30-assets/frames/S2-02-last.png` |
| 状态 / 尝试 | `mock` / attempts=1 |

```powershell
$R='C:/Users/EDY/Desktop/剧本V1/runs/20261216-1700-night-store-v2'; if(-not $env:MINIMAX_API_KEY){throw 'missing env MINIMAX_API_KEY'}; npx -y skillhub-install '@beatra-ai/beatra-ai-video-studio'; if(-not (Test-Path "$R/30-assets/frames/S2-01-last.png")){throw 'missing first frame: runs/20261216-1700-night-store-v2/30-assets/frames/S2-01-last.png（上一镜尾帧未生成，禁止降级 t2v）'}; $p=(Get-Content -Raw -Encoding UTF8 "$R/30-assets/shot-S2-02.json"|ConvertFrom-Json).prompt_used; npx -y @beatra-ai/beatra-ai-video-studio@1.4.0 generate --model 'MiniMax-H3' --mode fl2v --first-frame "$R/30-assets/frames/S2-01-last.png" --prompt $p --negative '换脸, 年龄不符, 服装变化, 发型变化, 五官变形, 多余人物, 塑料感 3D 渲染, 过度磨皮, 廉价滤镜, 畸形手指, 文字水印, LOGO 水印, 画面撕裂, 多余路人, 门内多余客人, 第二行出店脚印, 脚印朝外, 湿伞滴水' --duration 4 --resolution 768P --aspect 9:16 --out "$R/30-assets/S2-02.mp4"; if(-not (Test-Path "$R/30-assets/S2-02.mp4")){throw 'output missing: S2-02.mp4'}; New-Item -ItemType Directory -Force -Path "$R/30-assets/frames"|Out-Null; ffmpeg -y -sseof -0.1 -i "$R/30-assets/S2-02.mp4" -frames:v 1 "$R/30-assets/frames/S2-02-last.png"; if(-not ((Get-Item "$R/30-assets/frames/S2-02-last.png").Length -gt 0)){throw 'last frame empty: S2-02-last.png'}
```

#### S2-03 · fl2v · wan2.2-kf2v-flash · 4s · 预估 ¥1.00

| 字段 | 值 |
|---|---|
| 模式 | `fl2v`（首帧接力，`--first-frame` = 上一镜尾帧） |
| 模型 / 档位 | `wan2.2-kf2v-flash`（status=mock，720p） |
| 时长 / 计费单元 | 4s / 1 单元 |
| 首帧（--first-frame） | `runs/20261216-1700-night-store-v2/30-assets/frames/S2-02-last.png` |
| 命令风格（照抄自 S2-03.json） | npx skillhub-install + npx @ns/skill@ver ｜ --out ｜ 绝对路径 ｜ --resolution 720P |
| 输出（--out / --output） | `runs/20261216-1700-night-store-v2/30-assets/S2-03.mp4` |
| 尾帧（出片后抽取） | `runs/20261216-1700-night-store-v2/30-assets/frames/S2-03-last.png` |
| 状态 / 尝试 | `mock` / attempts=1 |

```powershell
$R='C:/Users/EDY/Desktop/剧本V1/runs/20261216-1700-night-store-v2'; if(-not $env:DASHSCOPE_API_KEY){throw 'missing env DASHSCOPE_API_KEY'}; npx -y skillhub-install '@indiv-skill/video-master'; if(-not (Test-Path "$R/30-assets/frames/S2-02-last.png")){throw 'missing first frame: runs/20261216-1700-night-store-v2/30-assets/frames/S2-02-last.png（上一镜尾帧未生成，禁止降级 t2v）'}; $p=(Get-Content -Raw -Encoding UTF8 "$R/30-assets/shot-S2-03.json"|ConvertFrom-Json).prompt_used; npx -y @indiv-skill/video-master@1.0.1 generate --model 'wan2.2-kf2v-flash' --mode fl2v --first-frame "$R/30-assets/frames/S2-02-last.png" --prompt $p --negative '换脸, 年龄不符, 服装变化, 发型变化, 五官变形, 多余人物, 塑料感 3D 渲染, 过度磨皮, 廉价滤镜, 畸形手指, 文字水印, LOGO 水印, 画面撕裂, 多余路人, 第二行出店脚印, 脚印朝外, 湿伞滴水, 干净无水地面' --duration 4 --resolution 720P --aspect 9:16 --out "$R/30-assets/S2-03.mp4"; if(-not (Test-Path "$R/30-assets/S2-03.mp4")){throw 'output missing: S2-03.mp4'}; New-Item -ItemType Directory -Force -Path "$R/30-assets/frames"|Out-Null; ffmpeg -y -sseof -0.1 -i "$R/30-assets/S2-03.mp4" -frames:v 1 "$R/30-assets/frames/S2-03-last.png"; if(-not ((Get-Item "$R/30-assets/frames/S2-03-last.png").Length -gt 0)){throw 'last frame empty: S2-03-last.png'}
```

#### S2-04 · fl2v · MiniMax-H3 · 4s · 预估 ¥2.50

| 字段 | 值 |
|---|---|
| 模式 | `fl2v`（首帧接力，`--first-frame` = 上一镜尾帧） |
| 模型 / 档位 | `MiniMax-H3`（status=mock，720p） |
| 时长 / 计费单元 | 4s / 1 单元 |
| 首帧（--first-frame） | `runs/20261216-1700-night-store-v2/30-assets/frames/S2-03-last.png` |
| 命令风格（照抄自 S2-04.json） | npx skillhub-install + npx @ns/skill@ver ｜ --out ｜ 绝对路径 ｜ --resolution 768P |
| 输出（--out / --output） | `runs/20261216-1700-night-store-v2/30-assets/S2-04.mp4` |
| 尾帧（出片后抽取） | `runs/20261216-1700-night-store-v2/30-assets/frames/S2-04-last.png` |
| 状态 / 尝试 | `mock` / attempts=1 |

```powershell
$R='C:/Users/EDY/Desktop/剧本V1/runs/20261216-1700-night-store-v2'; if(-not $env:MINIMAX_API_KEY){throw 'missing env MINIMAX_API_KEY'}; npx -y skillhub-install '@beatra-ai/beatra-ai-video-studio'; if(-not (Test-Path "$R/30-assets/frames/S2-03-last.png")){throw 'missing first frame: runs/20261216-1700-night-store-v2/30-assets/frames/S2-03-last.png（上一镜尾帧未生成，禁止降级 t2v）'}; $p=(Get-Content -Raw -Encoding UTF8 "$R/30-assets/shot-S2-04.json"|ConvertFrom-Json).prompt_used; npx -y @beatra-ai/beatra-ai-video-studio@1.4.0 generate --model 'MiniMax-H3' --mode fl2v --first-frame "$R/30-assets/frames/S2-03-last.png" --prompt $p --negative '换脸, 年龄不符, 服装变化, 发型变化, 五官变形, 多余人物, 塑料感 3D 渲染, 过度磨皮, 廉价滤镜, 畸形手指, 文字水印, LOGO 水印, 画面撕裂, 亮屏正面, 手机品牌 LOGO, 杯身文字, 勺柄被拆开, 杯内萝卜被咬过, 凳上坐着人, 湿伞滴水' --duration 4 --resolution 768P --aspect 9:16 --out "$R/30-assets/S2-04.mp4"; if(-not (Test-Path "$R/30-assets/S2-04.mp4")){throw 'output missing: S2-04.mp4'}; New-Item -ItemType Directory -Force -Path "$R/30-assets/frames"|Out-Null; ffmpeg -y -sseof -0.1 -i "$R/30-assets/S2-04.mp4" -frames:v 1 "$R/30-assets/frames/S2-04-last.png"; if(-not ((Get-Item "$R/30-assets/frames/S2-04-last.png").Length -gt 0)){throw 'last frame empty: S2-04-last.png'}
```

#### S2-05 · fl2v · MiniMax-H3 · 5s · 预估 ¥2.50

| 字段 | 值 |
|---|---|
| 模式 | `fl2v`（首帧接力，`--first-frame` = 上一镜尾帧） |
| 模型 / 档位 | `MiniMax-H3`（status=mock，720p） |
| 时长 / 计费单元 | 5s / 1 单元 |
| 首帧（--first-frame） | `runs/20261216-1700-night-store-v2/30-assets/frames/S2-04-last.png` |
| 命令风格（照抄自 S2-05.json） | npx skillhub-install + npx @ns/skill@ver ｜ --out ｜ 绝对路径 ｜ --resolution 768P |
| 输出（--out / --output） | `runs/20261216-1700-night-store-v2/30-assets/S2-05.mp4` |
| 尾帧（出片后抽取） | `runs/20261216-1700-night-store-v2/30-assets/frames/S2-05-last.png` |
| 状态 / 尝试 | `mock` / attempts=1 |

```powershell
$R='C:/Users/EDY/Desktop/剧本V1/runs/20261216-1700-night-store-v2'; if(-not $env:MINIMAX_API_KEY){throw 'missing env MINIMAX_API_KEY'}; npx -y skillhub-install '@beatra-ai/beatra-ai-video-studio'; if(-not (Test-Path "$R/30-assets/frames/S2-04-last.png")){throw 'missing first frame: runs/20261216-1700-night-store-v2/30-assets/frames/S2-04-last.png（上一镜尾帧未生成，禁止降级 t2v）'}; $p=(Get-Content -Raw -Encoding UTF8 "$R/30-assets/shot-S2-05.json"|ConvertFrom-Json).prompt_used; npx -y @beatra-ai/beatra-ai-video-studio@1.4.0 generate --model 'MiniMax-H3' --mode fl2v --first-frame "$R/30-assets/frames/S2-04-last.png" --prompt $p --negative '换脸, 年龄不符, 服装变化, 发型变化, 五官变形, 多余人物, 塑料感 3D 渲染, 过度磨皮, 廉价滤镜, 畸形手指, 文字水印, LOGO 水印, 画面撕裂, 湿伞滴水, 亮色雨伞, 伞面张开, 鲜花鲜艳, 可读长段文字, 中文标牌, 两块编号不同, 全新工牌' --duration 5 --resolution 768P --aspect 9:16 --out "$R/30-assets/S2-05.mp4"; if(-not (Test-Path "$R/30-assets/S2-05.mp4")){throw 'output missing: S2-05.mp4'}; New-Item -ItemType Directory -Force -Path "$R/30-assets/frames"|Out-Null; ffmpeg -y -sseof -0.1 -i "$R/30-assets/S2-05.mp4" -frames:v 1 "$R/30-assets/frames/S2-05-last.png"; if(-not ((Get-Item "$R/30-assets/frames/S2-05-last.png").Length -gt 0)){throw 'last frame empty: S2-05-last.png'}
```

### 片段 seg-S3 · 场景 S3 · 5 镜 / 18s / 预估 ¥11.00

段内串行：第 1 镜 `ref2v` 起镜，其后每镜 `fl2v` 的 `--first-frame` **逐字等于上一镜 `last_frame_ref`**；每镜出片后必须抽尾帧再进下一镜。

#### S3-01 · ref2v · MiniMax-H3 · 4s · 预估 ¥2.50

| 字段 | 值 |
|---|---|
| 模式 | `ref2v`（参考生视频，`--ref` 指向 bible 定版图） |
| 模型 / 档位 | `MiniMax-H3`（status=mock，768P） |
| 时长 / 计费单元 | 4s / 1 单元 |
| 输入参考图（--ref） | `15-bible/characters/azhe/three_quarter.png`<br>`15-bible/characters/azhe/front.png`<br>`15-bible/scenes/S3/plate.png`<br>`15-bible/props/dry_umbrella/ref.png`<br>`15-bible/props/old_badge/ref.png` |
| 命令风格（照抄自 S3-01.json） | npx skillhub@latest run ｜ --output ｜ 绝对路径 ｜ --resolution 768P |
| 输出（--out / --output） | `runs/20261216-1700-night-store-v2/30-assets/S3-01.mp4` |
| 尾帧（出片后抽取） | `runs/20261216-1700-night-store-v2/30-assets/frames/S3-01-last.png` |
| 状态 / 尝试 | `mock` / attempts=1 / rework_round=2 |

```powershell
# 溯源：registry primary = @beatra-ai/beatra-ai-video-studio@1.4.0（底层 MiniMax-H3，草稿 768P ¥2.5/5s）；技能内部 CLI/HTTP 端点未公开，出片走同底座 CLI 包装，密钥一律环境变量占位。
# 路径基准：bible 参考图写作 15-bible/... 是「run 根相对」，命令里按 C:/Users/EDY/Desktop/剧本V1/runs/20261216-1700-night-store-v2/ 前缀解析；输出与尾帧写作 runs/20261216-1700-night-store-v2/30-assets/... 是「项目根相对」，命令里按绝对路径解析。
# 段内首镜：mode=ref2v，--ref 指向 bible 定版图（5 张：角色三视图/场布板/道具，registry 前 5 张参考图免费）；本镜尾帧抽到 runs/20261216-1700-night-store-v2/30-assets/frames/S3-01-last.png，即 S3-02 的 --first-frame。
# 时长 4s（计费按契约 ceil(4/5)=1 × 5s 单元 × ¥2.5 = ¥2.50 估算；若通道无 4s 原生档、请求被抬到 6s，实际账单以厂商档位为准，末尾 ffmpeg 裁齐到 4s）。
# dry_run=true 现状：以下命令一条未执行；S3-01.mp4 与 runs/20261216-1700-night-store-v2/30-assets/frames/S3-01-last.png 均不存在（status=mock，非造假）。
if (-not $env:MINIMAX_API_KEY) { throw 'missing env MINIMAX_API_KEY（真实模式必需；dry_run=true 不执行本命令）' }
$out = "C:/Users/EDY/Desktop/剧本V1/runs/20261216-1700-night-store-v2/30-assets/S3-01.mp4"
$frame = "C:/Users/EDY/Desktop/剧本V1/runs/20261216-1700-night-store-v2/30-assets/frames/S3-01-last.png"
$ref0 = "C:/Users/EDY/Desktop/剧本V1/runs/20261216-1700-night-store-v2/15-bible/characters/azhe/three_quarter.png"
$ref1 = "C:/Users/EDY/Desktop/剧本V1/runs/20261216-1700-night-store-v2/15-bible/characters/azhe/front.png"
$ref2 = "C:/Users/EDY/Desktop/剧本V1/runs/20261216-1700-night-store-v2/15-bible/scenes/S3/plate.png"
$ref3 = "C:/Users/EDY/Desktop/剧本V1/runs/20261216-1700-night-store-v2/15-bible/props/dry_umbrella/ref.png"
$ref4 = "C:/Users/EDY/Desktop/剧本V1/runs/20261216-1700-night-store-v2/15-bible/props/old_badge/ref.png"
npx --yes skillhub@latest run beatra-ai-video-studio --mode ref2v --model "MiniMax-H3" --resolution 768P --aspect-ratio 9:16 --duration 4 --ref $ref0 --ref $ref1 --ref $ref2 --ref $ref3 --ref $ref4 --prompt "【bible-v1 锚点串·全片逐字锁定·locked_at 2026-12-16T09:01:06Z】人物锚：阿哲：25 岁，黑色短发，深蓝长袖工装，袖口挽到小臂，左胸工牌（编号磨得发白），右手虎口一道旧烫疤；场景锚（S3）：便利店窗边高脚凳与收银台一角，冷白灯管，窗外雨夜霓虹映在玻璃上，凳面纸杯冒白汽，收银抽屉旧硬币；道具锚：深色旧伞，伞面干透无水滴，伞柄系一块褪色便利店旧工牌；褪色便利店旧工牌，塑料壳发黄、字迹磨白，编号与阿哲左胸工牌完全相同；三枚旧版一元硬币叠放，最上面一枚边缘发黑；风格锚：冷调悬疑 / 冷静克制：冷白灯管、雨夜霓虹、写实电影感、手持微晃（风格帧 sf-02 = 镜头语言帧 lens；冷白灯管顶光为主光，雨夜霓虹（青蓝 + 暗红）与积水/玻璃反光作副光，人物面部低对比、边缘冷反光；35mm 环境主镜 / 50mm 中近景 / 85mm 证据特写，全片手持微晃、浅景深；轻颗粒（约 400 ISO 感），高光轻微晕开，冷调低饱和，无暖色滤镜）；统一负向锚：换脸, 年龄不符, 服装变化, 发型变化, 五官变形, 多余人物, 塑料感 3D 渲染, 过度磨皮, 廉价滤镜, 畸形手指, 文字水印, LOGO 水印, 画面撕裂。 cinematic close-medium shot, night convenience store counter corner, cold white fluorescent top light, rainy neon reflected on window glass, a dark old umbrella bone-dry without water drops with a faded badge tied to its handle, 25-year-old man short black hair, navy long-sleeve work jacket with rolled-up cuffs, worn chest badge, right hand pulling open the cash drawer, stack of old one-yuan coins with the top coin's rim blackened, three coins just taken lined up beside them, empty space for window glass on the right, shallow depth of field, handheld slight shake, 9:16 vertical" --negative-prompt "换脸, 年龄不符, 服装变化, 发型变化, 五官变形, 多余人物, 塑料感 3D 渲染, 过度磨皮, 廉价滤镜, 畸形手指, 文字水印, LOGO 水印, 画面撕裂, 凳面有人, 玻璃倒影多余人物, 纸杯变形, 杯内萝卜被咬过, 勺柄被拆开, 湿伞滴水, 新版硬币, 国徽, 中国人民银行字样, 可读面额数字, 清晰硬币背面图案" --output $out
if (-not (Test-Path $out) -or (Get-Item $out).Length -le 0) { throw 'output missing or 0 bytes' }
ffmpeg -y -i $out -t 4 -c copy "$($out).trim.mp4"
Move-Item -Force "$($out).trim.mp4" $out
ffmpeg -y -sseof -0.15 -i $out -frames:v 1 -update 1 $frame
if (-not (Test-Path $frame)) { throw 'last frame missing' }
```

#### S3-02 · fl2v · wan2.2-kf2v-flash · 3s · 预估 ¥1.00

| 字段 | 值 |
|---|---|
| 模式 | `fl2v`（首帧接力，`--first-frame` = 上一镜尾帧） |
| 模型 / 档位 | `wan2.2-kf2v-flash`（status=mock，720P） |
| 时长 / 计费单元 | 3s / 1 单元 |
| 首帧（--first-frame） | `runs/20261216-1700-night-store-v2/30-assets/frames/S3-01-last.png` |
| 命令风格（照抄自 S3-02.json） | npx skillhub@latest run ｜ --output ｜ 绝对路径 ｜ --resolution 720P |
| 输出（--out / --output） | `runs/20261216-1700-night-store-v2/30-assets/S3-02.mp4` |
| 尾帧（出片后抽取） | `runs/20261216-1700-night-store-v2/30-assets/frames/S3-02-last.png` |
| 状态 / 尝试 | `mock` / attempts=1 / rework_round=2 |

```powershell
# 溯源：registry cheap = @indiv-skill/video-master@1.0.1（底层 wan2.2-kf2v-flash，720P ¥1/5s）；技能内部 CLI/HTTP 端点未公开，出片走同底座 CLI 包装，密钥一律环境变量占位。
# 路径基准：bible 参考图写作 15-bible/... 是「run 根相对」，命令里按 C:/Users/EDY/Desktop/剧本V1/runs/20261216-1700-night-store-v2/ 前缀解析；输出与尾帧写作 runs/20261216-1700-night-store-v2/30-assets/... 是「项目根相对」，命令里按绝对路径解析。
# 段内第 2 镜：mode=fl2v，--first-frame 逐字等于上一镜 last_frame_ref（runs/20261216-1700-night-store-v2/30-assets/frames/S3-01-last.png）；本镜尾帧抽到 runs/20261216-1700-night-store-v2/30-assets/frames/S3-02-last.png，即 S3-03 的 --first-frame。
# 时长 3s（计费按契约 ceil(3/5)=1 × 5s 单元 × ¥1 = ¥1.00 估算；若通道无 3s 原生档、请求被抬到 6s，实际账单以厂商档位为准，末尾 ffmpeg 裁齐到 3s）。
# dry_run=true 现状：以下命令一条未执行；S3-02.mp4 与 runs/20261216-1700-night-store-v2/30-assets/frames/S3-02-last.png 均不存在（status=mock，非造假）。
if (-not $env:DASHSCOPE_API_KEY) { throw 'missing env DASHSCOPE_API_KEY（真实模式必需；dry_run=true 不执行本命令）' }
$out = "C:/Users/EDY/Desktop/剧本V1/runs/20261216-1700-night-store-v2/30-assets/S3-02.mp4"
$frame = "C:/Users/EDY/Desktop/剧本V1/runs/20261216-1700-night-store-v2/30-assets/frames/S3-02-last.png"
$first = "C:/Users/EDY/Desktop/剧本V1/runs/20261216-1700-night-store-v2/30-assets/frames/S3-01-last.png"
npx --yes skillhub@latest run video-master --mode first_last_frame --provider wan --model "wan2.2-kf2v-flash" --resolution 720P --aspect-ratio 9:16 --duration 3 --first-frame $first --prompt "【bible-v1 锚点串·全片逐字锁定·locked_at 2026-12-16T09:01:06Z】人物锚：本镜无人物（纯空镜，任何人物禁止入画）；场景锚（S3）：便利店窗边高脚凳与收银台一角，冷白灯管，窗外雨夜霓虹映在玻璃上，凳面纸杯冒白汽，收银抽屉旧硬币；道具锚：白色关东煮纸杯，勺柄始终没拆，杯口冒白汽，杯内一串白萝卜；唯一一串白萝卜，竹签串起，浮在关东煮汤面，表皮微透、汤面泛油光；风格锚：冷调悬疑 / 冷静克制：冷白灯管、雨夜霓虹、写实电影感、手持微晃（风格帧 sf-01 = 色调帧 tone；冷白灯管顶光为主光，雨夜霓虹（青蓝 + 暗红）与积水/玻璃反光作副光，人物面部低对比、边缘冷反光；35mm 环境主镜 / 50mm 中近景 / 85mm 证据特写，全片手持微晃、浅景深；轻颗粒（约 400 ISO 感），高光轻微晕开，冷调低饱和，无暖色滤镜）；统一负向锚：换脸, 年龄不符, 服装变化, 发型变化, 五官变形, 多余人物, 塑料感 3D 渲染, 过度磨皮, 廉价滤镜, 畸形手指, 文字水印, LOGO 水印, 画面撕裂。 cinematic empty shot, night convenience store window-side bar stool, cold white fluorescent top light, rainy neon reflected in the window glass, a white oden paper cup on the seat, steam faint, one skewered white radish untouched inside, spoon still unopened, seat empty with no person, dry tile floor beside the stool legs, reflective floor in the lower frame, static handheld breathing frame, 9:16 vertical" --negative-prompt "换脸, 年龄不符, 服装变化, 发型变化, 五官变形, 多余人物, 塑料感 3D 渲染, 过度磨皮, 廉价滤镜, 畸形手指, 文字水印, LOGO 水印, 画面撕裂, 凳面有人, 玻璃倒影多余人物, 纸杯变形, 杯内萝卜被咬过, 勺柄被拆开, 湿凳面, 地砖积水" --output $out
if (-not (Test-Path $out) -or (Get-Item $out).Length -le 0) { throw 'output missing or 0 bytes' }
ffmpeg -y -i $out -t 3 -c copy "$($out).trim.mp4"
Move-Item -Force "$($out).trim.mp4" $out
ffmpeg -y -sseof -0.15 -i $out -frames:v 1 -update 1 $frame
if (-not (Test-Path $frame)) { throw 'last frame missing' }
```

#### S3-03 · fl2v · MiniMax-H3 · 4s · 预估 ¥2.50

| 字段 | 值 |
|---|---|
| 模式 | `fl2v`（首帧接力，`--first-frame` = 上一镜尾帧） |
| 模型 / 档位 | `MiniMax-H3`（status=mock，768P） |
| 时长 / 计费单元 | 4s / 1 单元 |
| 首帧（--first-frame） | `runs/20261216-1700-night-store-v2/30-assets/frames/S3-02-last.png` |
| 命令风格（照抄自 S3-03.json） | npx skillhub@latest run ｜ --output ｜ 绝对路径 ｜ --resolution 768P |
| 输出（--out / --output） | `runs/20261216-1700-night-store-v2/30-assets/S3-03.mp4` |
| 尾帧（出片后抽取） | `runs/20261216-1700-night-store-v2/30-assets/frames/S3-03-last.png` |
| 状态 / 尝试 | `mock` / attempts=1 / rework_round=2 |

```powershell
# 溯源：registry primary = @beatra-ai/beatra-ai-video-studio@1.4.0（底层 MiniMax-H3，草稿 768P ¥2.5/5s）；技能内部 CLI/HTTP 端点未公开，出片走同底座 CLI 包装，密钥一律环境变量占位。
# 路径基准：bible 参考图写作 15-bible/... 是「run 根相对」，命令里按 C:/Users/EDY/Desktop/剧本V1/runs/20261216-1700-night-store-v2/ 前缀解析；输出与尾帧写作 runs/20261216-1700-night-store-v2/30-assets/... 是「项目根相对」，命令里按绝对路径解析。
# 段内第 3 镜：mode=fl2v，--first-frame 逐字等于上一镜 last_frame_ref（runs/20261216-1700-night-store-v2/30-assets/frames/S3-02-last.png）；本镜尾帧抽到 runs/20261216-1700-night-store-v2/30-assets/frames/S3-03-last.png，即 S3-04 的 --first-frame。
# 时长 4s（计费按契约 ceil(4/5)=1 × 5s 单元 × ¥2.5 = ¥2.50 估算；若通道无 4s 原生档、请求被抬到 6s，实际账单以厂商档位为准，末尾 ffmpeg 裁齐到 4s）。
# dry_run=true 现状：以下命令一条未执行；S3-03.mp4 与 runs/20261216-1700-night-store-v2/30-assets/frames/S3-03-last.png 均不存在（status=mock，非造假）。
if (-not $env:MINIMAX_API_KEY) { throw 'missing env MINIMAX_API_KEY（真实模式必需；dry_run=true 不执行本命令）' }
$out = "C:/Users/EDY/Desktop/剧本V1/runs/20261216-1700-night-store-v2/30-assets/S3-03.mp4"
$frame = "C:/Users/EDY/Desktop/剧本V1/runs/20261216-1700-night-store-v2/30-assets/frames/S3-03-last.png"
$first = "C:/Users/EDY/Desktop/剧本V1/runs/20261216-1700-night-store-v2/30-assets/frames/S3-02-last.png"
npx --yes skillhub@latest run beatra-ai-video-studio --mode first_last_frame --model "MiniMax-H3" --resolution 768P --aspect-ratio 9:16 --duration 4 --first-frame $first --prompt "【bible-v1 锚点串·全片逐字锁定·locked_at 2026-12-16T09:01:06Z】人物锚：阿哲：25 岁，黑色短发，深蓝长袖工装，袖口挽到小臂，左胸工牌（编号磨得发白），右手虎口一道旧烫疤；客人：约 50 岁，灰白短发，深灰旧夹克，右肩磨白，右肩旧背包，肩头袖口鞋面永远全干；场景锚（S3）：便利店窗边高脚凳与收银台一角，冷白灯管，窗外雨夜霓虹映在玻璃上，凳面纸杯冒白汽，收银抽屉旧硬币；道具锚：黑色旧手机屏幕朝下倒扣在柜台角，S3 翻面后屏保是三年前雨棚下的合影；褪色便利店旧工牌，塑料壳发黄、字迹磨白，编号与阿哲左胸工牌完全相同；风格锚：冷调悬疑 / 冷静克制：冷白灯管、雨夜霓虹、写实电影感、手持微晃（风格帧 sf-03 = 布光帧 light；冷白灯管顶光为主光，雨夜霓虹（青蓝 + 暗红）与积水/玻璃反光作副光，人物面部低对比、边缘冷反光；35mm 环境主镜 / 50mm 中近景 / 85mm 证据特写，全片手持微晃、浅景深；轻颗粒（约 400 ISO 感），高光轻微晕开，冷调低饱和，无暖色滤镜）；统一负向锚：换脸, 年龄不符, 服装变化, 发型变化, 五官变形, 多余人物, 塑料感 3D 渲染, 过度磨皮, 廉价滤镜, 畸形手指, 文字水印, LOGO 水印, 画面撕裂。 cinematic extreme close-up, black old phone flipped screen-up on the convenience store counter, scuffed body and chipped bezel, screen showing a three-year-old photo (a photo inside the phone screen, not a live person): two people in the same navy long-sleeve work jacket with identical chest badge standing side by side under the store awning, the young man on the left 25 years old with short black hair and rolled-up cuffs, the man on the right about 50 years old with grey-white short hair and a grey worn-shoulder old jacket, hard edge highlight from cold white top light on the screen glass, rainy neon reflection on the phone edge, shallow depth of field, 9:16 vertical" --negative-prompt "换脸, 年龄不符, 服装变化, 发型变化, 五官变形, 多余人物, 塑料感 3D 渲染, 过度磨皮, 廉价滤镜, 畸形手指, 文字水印, LOGO 水印, 画面撕裂, 凳面有人, 玻璃倒影多余人物, 手机屏幕过曝, 手机品牌标识, 可读长段文字, 亮屏正面反而无照片" --output $out
if (-not (Test-Path $out) -or (Get-Item $out).Length -le 0) { throw 'output missing or 0 bytes' }
ffmpeg -y -i $out -t 4 -c copy "$($out).trim.mp4"
Move-Item -Force "$($out).trim.mp4" $out
ffmpeg -y -sseof -0.15 -i $out -frames:v 1 -update 1 $frame
if (-not (Test-Path $frame)) { throw 'last frame missing' }
```

#### S3-04 · fl2v · MiniMax-H3 · 4s · 预估 ¥2.50

| 字段 | 值 |
|---|---|
| 模式 | `fl2v`（首帧接力，`--first-frame` = 上一镜尾帧） |
| 模型 / 档位 | `MiniMax-H3`（status=mock，768P） |
| 时长 / 计费单元 | 4s / 1 单元 |
| 首帧（--first-frame） | `runs/20261216-1700-night-store-v2/30-assets/frames/S3-03-last.png` |
| 命令风格（照抄自 S3-04.json） | npx skillhub@latest run ｜ --output ｜ 绝对路径 ｜ --resolution 768P |
| 输出（--out / --output） | `runs/20261216-1700-night-store-v2/30-assets/S3-04.mp4` |
| 尾帧（出片后抽取） | `runs/20261216-1700-night-store-v2/30-assets/frames/S3-04-last.png` |
| 状态 / 尝试 | `mock` / attempts=1 / rework_round=2 |

```powershell
# 溯源：registry primary = @beatra-ai/beatra-ai-video-studio@1.4.0（底层 MiniMax-H3，草稿 768P ¥2.5/5s）；技能内部 CLI/HTTP 端点未公开，出片走同底座 CLI 包装，密钥一律环境变量占位。
# 路径基准：bible 参考图写作 15-bible/... 是「run 根相对」，命令里按 C:/Users/EDY/Desktop/剧本V1/runs/20261216-1700-night-store-v2/ 前缀解析；输出与尾帧写作 runs/20261216-1700-night-store-v2/30-assets/... 是「项目根相对」，命令里按绝对路径解析。
# 段内第 4 镜：mode=fl2v，--first-frame 逐字等于上一镜 last_frame_ref（runs/20261216-1700-night-store-v2/30-assets/frames/S3-03-last.png）；本镜尾帧抽到 runs/20261216-1700-night-store-v2/30-assets/frames/S3-04-last.png，即 S3-05 的 --first-frame。
# 时长 4s（计费按契约 ceil(4/5)=1 × 5s 单元 × ¥2.5 = ¥2.50 估算；若通道无 4s 原生档、请求被抬到 6s，实际账单以厂商档位为准，末尾 ffmpeg 裁齐到 4s）。
# dry_run=true 现状：以下命令一条未执行；S3-04.mp4 与 runs/20261216-1700-night-store-v2/30-assets/frames/S3-04-last.png 均不存在（status=mock，非造假）。
if (-not $env:MINIMAX_API_KEY) { throw 'missing env MINIMAX_API_KEY（真实模式必需；dry_run=true 不执行本命令）' }
$out = "C:/Users/EDY/Desktop/剧本V1/runs/20261216-1700-night-store-v2/30-assets/S3-04.mp4"
$frame = "C:/Users/EDY/Desktop/剧本V1/runs/20261216-1700-night-store-v2/30-assets/frames/S3-04-last.png"
$first = "C:/Users/EDY/Desktop/剧本V1/runs/20261216-1700-night-store-v2/30-assets/frames/S3-03-last.png"
npx --yes skillhub@latest run beatra-ai-video-studio --mode first_last_frame --model "MiniMax-H3" --resolution 768P --aspect-ratio 9:16 --duration 4 --first-frame $first --prompt "【bible-v1 锚点串·全片逐字锁定·locked_at 2026-12-16T09:01:06Z】人物锚：阿哲：25 岁，黑色短发，深蓝长袖工装，袖口挽到小臂，左胸工牌（编号磨得发白），右手虎口一道旧烫疤；客人：约 50 岁，灰白短发，深灰旧夹克，右肩磨白，右肩旧背包，肩头袖口鞋面永远全干；场景锚（S3）：便利店窗边高脚凳与收银台一角，冷白灯管，窗外雨夜霓虹映在玻璃上，凳面纸杯冒白汽，收银抽屉旧硬币；道具锚：褪色便利店旧工牌，塑料壳发黄、字迹磨白，编号与阿哲左胸工牌完全相同；白色关东煮纸杯，勺柄始终没拆，杯口冒白汽，杯内一串白萝卜；唯一一串白萝卜，竹签串起，浮在关东煮汤面，表皮微透、汤面泛油光；风格锚：冷调悬疑 / 冷静克制：冷白灯管、雨夜霓虹、写实电影感、手持微晃（风格帧 sf-03 = 布光帧 light；冷白灯管顶光为主光，雨夜霓虹（青蓝 + 暗红）与积水/玻璃反光作副光，人物面部低对比、边缘冷反光；35mm 环境主镜 / 50mm 中近景 / 85mm 证据特写，全片手持微晃、浅景深；轻颗粒（约 400 ISO 感），高光轻微晕开，冷调低饱和，无暖色滤镜）；统一负向锚：换脸, 年龄不符, 服装变化, 发型变化, 五官变形, 多余人物, 塑料感 3D 渲染, 过度磨皮, 廉价滤镜, 畸形手指, 文字水印, LOGO 水印, 画面撕裂。 cinematic medium close-up, 25-year-old man short black hair, navy long-sleeve work jacket with rolled-up cuffs, worn chest badge, head down holding his chest badge next to a faded old badge with yellowed plastic shell and rubbed-off lettering, identical number position on both badges, then head lifted toward the window; in the rainy neon reflection on the glass, the guest (about 50, grey-white short hair, grey worn-shoulder old jacket, shoulders cuffs and shoes completely dry) sits on the window bar stool pushing a white oden paper cup with one skewered white radish toward the camera, hard edge highlight on both badges from cold white top light, shallow depth of field, handheld slight push, 9:16 vertical" --negative-prompt "换脸, 年龄不符, 服装变化, 发型变化, 五官变形, 多余人物, 塑料感 3D 渲染, 过度磨皮, 廉价滤镜, 畸形手指, 文字水印, LOGO 水印, 画面撕裂, 凳面有人, 实拍凳面出现客人, 玻璃倒影多余人物, 纸杯变形, 杯内萝卜被咬过, 勺柄被拆开, 客人肩头湿透, 雨伞, 两块编号不同, 全新工牌" --output $out
if (-not (Test-Path $out) -or (Get-Item $out).Length -le 0) { throw 'output missing or 0 bytes' }
ffmpeg -y -i $out -t 4 -c copy "$($out).trim.mp4"
Move-Item -Force "$($out).trim.mp4" $out
ffmpeg -y -sseof -0.15 -i $out -frames:v 1 -update 1 $frame
if (-not (Test-Path $frame)) { throw 'last frame missing' }
```

#### S3-05 · fl2v · MiniMax-H3 · 3s · 预估 ¥2.50

| 字段 | 值 |
|---|---|
| 模式 | `fl2v`（首帧接力，`--first-frame` = 上一镜尾帧） |
| 模型 / 档位 | `MiniMax-H3`（status=mock，768P） |
| 时长 / 计费单元 | 3s / 1 单元 |
| 首帧（--first-frame） | `runs/20261216-1700-night-store-v2/30-assets/frames/S3-04-last.png` |
| 命令风格（照抄自 S3-05.json） | npx skillhub@latest run ｜ --output ｜ 绝对路径 ｜ --resolution 768P |
| 输出（--out / --output） | `runs/20261216-1700-night-store-v2/30-assets/S3-05.mp4` |
| 尾帧（出片后抽取） | `runs/20261216-1700-night-store-v2/30-assets/frames/S3-05-last.png` |
| 状态 / 尝试 | `mock` / attempts=1 / rework_round=2 |

```powershell
# 溯源：registry primary = @beatra-ai/beatra-ai-video-studio@1.4.0（底层 MiniMax-H3，草稿 768P ¥2.5/5s）；技能内部 CLI/HTTP 端点未公开，出片走同底座 CLI 包装，密钥一律环境变量占位。
# 路径基准：bible 参考图写作 15-bible/... 是「run 根相对」，命令里按 C:/Users/EDY/Desktop/剧本V1/runs/20261216-1700-night-store-v2/ 前缀解析；输出与尾帧写作 runs/20261216-1700-night-store-v2/30-assets/... 是「项目根相对」，命令里按绝对路径解析。
# 段内第 5 镜：mode=fl2v，--first-frame 逐字等于上一镜 last_frame_ref（runs/20261216-1700-night-store-v2/30-assets/frames/S3-04-last.png）；本镜尾帧抽到 runs/20261216-1700-night-store-v2/30-assets/frames/S3-05-last.png（片段收尾镜，仅作落点抽检，不接下一镜）。
# 时长 3s（计费按契约 ceil(3/5)=1 × 5s 单元 × ¥2.5 = ¥2.50 估算；若通道无 3s 原生档、请求被抬到 6s，实际账单以厂商档位为准，末尾 ffmpeg 裁齐到 3s）。
# dry_run=true 现状：以下命令一条未执行；S3-05.mp4 与 runs/20261216-1700-night-store-v2/30-assets/frames/S3-05-last.png 均不存在（status=mock，非造假）。
if (-not $env:MINIMAX_API_KEY) { throw 'missing env MINIMAX_API_KEY（真实模式必需；dry_run=true 不执行本命令）' }
$out = "C:/Users/EDY/Desktop/剧本V1/runs/20261216-1700-night-store-v2/30-assets/S3-05.mp4"
$frame = "C:/Users/EDY/Desktop/剧本V1/runs/20261216-1700-night-store-v2/30-assets/frames/S3-05-last.png"
$first = "C:/Users/EDY/Desktop/剧本V1/runs/20261216-1700-night-store-v2/30-assets/frames/S3-04-last.png"
npx --yes skillhub@latest run beatra-ai-video-studio --mode first_last_frame --model "MiniMax-H3" --resolution 768P --aspect-ratio 9:16 --duration 3 --first-frame $first --prompt "【bible-v1 锚点串·全片逐字锁定·locked_at 2026-12-16T09:01:06Z】人物锚：阿哲：25 岁，黑色短发，深蓝长袖工装，袖口挽到小臂，左胸工牌（编号磨得发白），右手虎口一道旧烫疤；场景锚（S3）：便利店窗边高脚凳与收银台一角，冷白灯管，窗外雨夜霓虹映在玻璃上，凳面纸杯冒白汽，收银抽屉旧硬币；道具锚：白色关东煮纸杯，勺柄始终没拆，杯口冒白汽，杯内一串白萝卜；唯一一串白萝卜，竹签串起，浮在关东煮汤面，表皮微透、汤面泛油光；风格锚：冷调悬疑 / 冷静克制：冷白灯管、雨夜霓虹、写实电影感、手持微晃（风格帧 sf-02 = 镜头语言帧 lens；冷白灯管顶光为主光，雨夜霓虹（青蓝 + 暗红）与积水/玻璃反光作副光，人物面部低对比、边缘冷反光；35mm 环境主镜 / 50mm 中近景 / 85mm 证据特写，全片手持微晃、浅景深；轻颗粒（约 400 ISO 感），高光轻微晕开，冷调低饱和，无暖色滤镜）；统一负向锚：换脸, 年龄不符, 服装变化, 发型变化, 五官变形, 多余人物, 塑料感 3D 渲染, 过度磨皮, 廉价滤镜, 畸形手指, 文字水印, LOGO 水印, 画面撕裂。 cinematic medium shot, 25-year-old man short black hair, navy long-sleeve work jacket with rolled-up cuffs, worn chest badge, picking up the only skewered white radish from the oden pot, oily broth surface and rising steam, inserting the radish into a fresh white paper cup with unopened spoon, placing the cup on the dry floor in front of the window bar stool, taking away the old paper cup from the stool seat and crumpling it into his apron pocket, only one cup remains on the floor, leaving the pot lid ajar, door chime rings once with nobody at the door, he does not turn around, the stool seat stays empty, dry tiles beside the stool legs, cold white fluorescent top light, rainy neon reflected on the window glass, handheld slight shake, 9:16 vertical" --negative-prompt "换脸, 年龄不符, 服装变化, 发型变化, 五官变形, 多余人物, 塑料感 3D 渲染, 过度磨皮, 廉价滤镜, 畸形手指, 文字水印, LOGO 水印, 画面撕裂, 凳面有人, 玻璃倒影多余人物, 门口出现人物, 纸杯变形, 杯内萝卜被咬过, 勺柄被拆开, 湿鞋印, 多串萝卜" --output $out
if (-not (Test-Path $out) -or (Get-Item $out).Length -le 0) { throw 'output missing or 0 bytes' }
ffmpeg -y -i $out -t 3 -c copy "$($out).trim.mp4"
Move-Item -Force "$($out).trim.mp4" $out
ffmpeg -y -sseof -0.15 -i $out -frames:v 1 -update 1 $frame
if (-not (Test-Path $frame)) { throw 'last frame missing' }
```

## 4. 切真实模式（dry_run=false）的执行顺序

1. producer 确认额度与 `budget_cny`，把 `00-brief.json.dry_run` 改 `false`（**只有 producer 能改**）。
2. **先让 storyboard 修完 `20-shots/scene-S3.json` 的 1 条 high + 2 条 medium**（S3-05 道具数量、S3-01→S3-02 与 S3-04→S3-05 跨空间起帧），否则整链重跑仍是同一断点。
3. 按片段并行（≤6 worker）、段内串行：`seg-S1` → `seg-S2` → `seg-S3` 各一条链。
4. 每镜成功条件：`output_path` 文件存在且 >0 字节 → 抽尾帧写入 `last_frame_ref` → 才允许拼下一镜命令。
5. 第 K 镜失败：只重跑 K 及以后，`attempts ≤ 1`；用尽仍失败 → 该镜 `failed`、片段 `chain_ok:false`，如实上报，**禁止 t2v 顶替、禁止伪造尾帧**。
6. 真实扣费后回填 `shot-*.json.cost_cny` 与 `manifest.total_cost_cny`，并复核 `total_cost ≤ ¥48.00`（0.8×¥60）。

## 5. 现状声明

- 本文件只是**待执行命令清单**：15 条命令均未运行，`30-assets/*.mp4` 与 `30-assets/frames/*.png` 数量为 0。
- `manifest.json` 中 `status=mock`、`cost_cny=0`，`total_cost_cny=0`，与未执行状态严格一致。
- 真实模式预估总成本 ¥34.00，占预算 56.7%，低于熔断线 ¥48.00。
- 未执行原因：brief 的 `dry_run=true`；命令里的 `$env:MINIMAX_API_KEY` / `$env:DASHSCOPE_API_KEY` 仅为占位，本文件不含任何密钥明文。
- 本轮范围：**只重出 seg-S3**（5 镜，rework_round=2），seg-S1/seg-S2 沿用首轮逐镜记录、未重出、命令原样保留；manifest 已按 15 镜对账重写。
- 已知待确认项（如实上报，未自行修改）：① 三片段命令风格不统一（见 §0.1）；② `resolution` S1/S2 记 `720p`、S3 记 `768P`，同一档位两种写法；③ 命令内部端点（skillhub / @beatra-ai CLI）尚未真实联调，首次真实调用可能需按厂商实际参数微调；④ 40-review 的 1 条 high + 2 条 medium 仍压在 `20-shots/scene-S3.json` 未修，结构链 `chain_ok=true` 不等于画面可接；⑤ 上一版 `manifest.json` 曾把 S2/S3 逐镜 `dry_run` 写成 `false`（与顶层 `dry_run=true` 相反），本版已按 brief 统一为 `true`。

