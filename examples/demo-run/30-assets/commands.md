# 30-assets/commands.md — 逐镜生成命令（dry_run：未执行，仅命令）

- run_id：`20261215-1540-night-store`
- 镜数：14（S1-01 → S3-05，顺序与 `20-shots.json` 的 `shots[]` 完全一致）
- **状态：14 镜全部 `status=mock`、`cost_cny=0`、`total_cost_cny=0`；本文件 14 条命令一条都未执行，`30-assets/` 目录内不存在任何 `.mp4` 或帧图 `.png`。`dry_run=true`，不调用任何付费 API。**
- 每条命令块都标注「dry_run：未执行，仅命令」；看到 mp4 落盘并通过字节校验之前，不得把任何镜头改成 `ok`。

## 0. 本版（R2b 重生成）改了什么

1. `manifest.json` 逐镜从 `shot-<id>.json` 重出，14 镜、顺序同 `20-shots.json`，每镜 `prompt_used` 与分片逐字一致；`output_path` 统一写 `runs/<runId>/30-assets/<shot_id>.mp4`（契约 §4.4 口径，与分片里的绝对路径指向同一个文件）。
2. 本文档按同一口径重排，模式以 `20-shots.json` 的 `first_frame.required` / `last_frame.required` 为准：**i2v 9 镜**（S1-01、S1-02、S1-04、S2-01、S2-02、S2-03、S3-02、S3-03、S3-05）、**fl2v 首尾帧 3 镜**（S1-03、S2-04、S3-04）、**t2v 2 镜**（S2-05、S3-01）。
3. 上一版把 S1-01 当空镜 t2v 写，与分镜冲突（该镜 `first_frame.required=true` 且画内有阿哲与门外客人），本版改为 i2v，画面描述也同步改成有人的版本。
4. 上一版 4.11–4.14 的画面描述把阿哲的年龄与工装写错了（写老了一轮、工装写成短袖），与 `20-shots.json` 锚点（阿哲 25 岁、深蓝色长袖工装、袖口挽起、左胸工牌）冲突；本版四镜全部改成 25 岁长袖锚点，与已对齐的 `shot-S3-02/03/04/05.json` 一致。
5. 时长按 `20-shots.json` 逐镜对齐，合计 **54s**（上一版正文写 55s）；逐镜预估改为 **¥25.56**（H3 12 镜 48s × ¥0.50/s = ¥24.00 + H3-Lite 2 镜 6s × ¥0.26/s = ¥1.56）。上一版正文写的合计与其表格逐行相加对不上（差 ¥2），根源是 S1-01 按 5s 记而分镜是 4s，本版按秒重算。
6. `shot-S1-02.json` 的分片命令写的是 `first_last_frame`，但 `20-shots.json` 该镜 `last_frame.required=false`；本文件按 i2v 出（以 `20-shots.json` 为准），不生成尾帧。

## 1. 选型与事实来源

| 项 | 值 | 来源 |
| --- | --- | --- |
| 主选技能 | `@beatra-ai/beatra-ai-video-studio@1.4.0` | `config/skills-registry.json` → `primary.skillId` / `primary.version` |
| 安装入口 | `skillhub-install:@beatra-ai/beatra-ai-video-studio` | `primary.endpoint_or_cli` |
| 底座模型 | MiniMax-H3（12 镜）/ MiniMax-H3-Lite（S2-05、S3-01 两镜空镜） | `primary.underlying_model` + `20-shots.json` 的 `model_hint`（primary/cheap） |
| 技能模式 | `t2v` / `i2v` / `first_last_frame` / `ref2v` / `video_extend` / `video_edit` | `primary.modes` |
| 首尾帧模式 | 本文件写作 `fl2v`，对应 registry 的 `first_last_frame`；CLI 只认长名时把 `--mode fl2v` 换成 `--mode first_last_frame` | `primary.modes` + 任务口径 |
| 分辨率口径 | `manifest.resolution="720p"` ↔ H3 草稿档 `768P`（H3 无 720P 档） | `primary.pricing` |
| 单价 | 768P：H3 ¥0.50/s、H3-Lite ¥0.26/s（即 5s 分别为 ¥2.50 / ¥1.30） | `primary.pricing.billing_note` |
| 时长档 | CLI 直接收 3/4/5s；若该通道只给 6s 原生档，先出 6s 再 `ffmpeg -t <目标秒> -c copy` 裁切（S2-03 / S3-02 / S3-03 / S3-04 分片命令就是这么做的） | `shot-*.json` 的 `command` 字段 |
| 预算 | `budget_cny=60`，熔断线 80% = ¥48；本 run 实际支出 ¥0.00 | `00-brief.json` + 契约 §6 |
| 密钥 | 只读 `$env:MINIMAX_API_KEY`，不写进任何文件 | 纪律 |

**必须知道的不确定性（不粉饰）**：`primary.endpoint_status = 未公开` —— SkillHub 无技能详情 API，`generate` 子命令的完整参数面没有随元数据下发。下面的命令按「模式 + 模型 + 分辨率 + 时长 + 画幅 + 提示词 + 负向 + 输出」这条最小可靠参数线写；首次真实接入时先跑

```powershell
npx -y skillhub-install '@beatra-ai/beatra-ai-video-studio'
npx -y @beatra-ai/beatra-ai-video-studio@1.4.0 generate --help
```

核对参数名；若 `generate` 子命令不可用，转附录 A 的同底座官方接口（同模型、同分辨率、同提示词、同输出路径）。另：Beatra 积分兑换率未公开，真实账单可能比 registry 估算高 30% 以上，实跑后必须回填。

## 2. 逐镜索引（14 镜）

| # | 镜号 | 模式 | 模型档 | 时长 | 首帧图来源 | 尾帧图来源 | 预估 ¥ | 关键验收点 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | S1-01 | i2v | MiniMax-H3 | 4s | `20-shots.json` S1-01 `first_frame.prompt`（required） | 无（required=false） | 2.00 | 纸杯是空的；锅里只剩一串白萝卜；门外客人衣料无雨痕 |
| 2 | S1-02 | i2v | MiniMax-H3 | 5s | `20-shots.json` S1-02 `first_frame.prompt`（required） | 无（required=false） | 2.50 | 双手掀锅盖；蒸汽不糊成白屏；手机屏幕朝下 |
| 3 | S1-03 | fl2v | MiniMax-H3 | 5s | `20-shots.json` S1-03 `first_frame.prompt`（required） | `20-shots.json` S1-03 `last_frame.prompt`（required） | 2.50 | 首尾帧同一构图；右肩袖口始终是干的；嘴唇开合 |
| 4 | S1-04 | i2v | MiniMax-H3 | 5s | `20-shots.json` S1-04 `first_frame.prompt`（required） | 无（required=false） | 2.50 | 三枚硬币最上一枚边缘发黑；下摇后左右地面干湿可辨 |
| 5 | S2-01 | i2v | MiniMax-H3 | 4s | `20-shots.json` S2-01 `first_frame.prompt`（required） | 无（required=false） | 2.00 | 只有朝店内的脚印、没有出店脚印；黑垃圾袋 |
| 6 | S2-02 | i2v | MiniMax-H3 | 4s | `20-shots.json` S2-02 `first_frame.prompt`（required） | 无（required=false） | 2.00 | 客人背对门口不动；木勺仍封在纸套里 |
| 7 | S2-03 | i2v | MiniMax-H3 | 3s | `20-shots.json` S2-03 `first_frame.prompt`（required） | 无（required=false） | 1.50 | 屏幕里高脚凳空着、只剩一只纸杯；手机边框有水珠 |
| 8 | S2-04 | fl2v | MiniMax-H3 | 4s | `20-shots.json` S2-04 `first_frame.prompt`（required） | `20-shots.json` S2-04 `last_frame.prompt`（required） | 2.00 | 尾帧纸杯已被扶正、指节停在杯沿 |
| 9 | S2-05 | t2v | MiniMax-H3-Lite | 3s | 不需要（required=false） | 不需要（required=false） | 0.78 | 门缝收到一条竖线；门铃绳静止不响 |
| 10 | S3-01 | t2v | MiniMax-H3-Lite | 3s | 不需要（required=false） | 不需要（required=false） | 0.78 | 画面无人物；最上一枚硬币挂着水气 |
| 11 | S3-02 | i2v | MiniMax-H3 | 4s | `20-shots.json` S3-02 `first_frame.prompt`（required） | 无（required=false） | 2.00 | 画内只有阿哲；窗边高脚凳空着、凳前纸杯还冒汽 |
| 12 | S3-03 | i2v | MiniMax-H3 | 3s | `20-shots.json` S3-03 `first_frame.prompt`（required） | 无（required=false） | 1.50 | 只有阿哲背影；锈铁牌中央一圈浅色擦痕 |
| 13 | S3-04 | fl2v | MiniMax-H3 | 4s | `20-shots.json` S3-04 `first_frame.prompt`（required） | `20-shots.json` S3-04 `last_frame.prompt`（required） | 2.00 | 屏保合影两张脸都看得清、两人同款深蓝工装；第二只杯里没有萝卜串 |
| 14 | S3-05 | i2v | MiniMax-H3 | 3s | `20-shots.json` S3-05 `first_frame.prompt`（required） | 无（required=false） | 1.50 | 阿哲不回头；杯里只有汤没有萝卜串；门口无人 |

合计 **¥25.56**（「若全部真实出片」的估算，768P 草稿档按秒折算）。**本 run 实际支出 ¥0.00**，因为 dry_run 一条都没跑。分镜时长合计 **54s**（4+5+5+5+4+4+3+4+3+3+4+3+4+3）。

## 3. 公共前置（每个新终端执行一次）

```powershell
# dry_run：未执行，仅命令（本块只是环境准备，同样没跑过）
$k = $env:MINIMAX_API_KEY; if (-not $k) { throw '缺少环境变量 MINIMAX_API_KEY' }
$dir = 'C:/Users/EDY/Desktop/剧本V1/runs/20261215-1540-night-store/30-assets'
$shots = (Get-Content -Raw -Encoding UTF8 'C:/Users/EDY/Desktop/剧本V1/runs/20261215-1540-night-store/20-shots.json' | ConvertFrom-Json).shots

# 取该镜负向提示词（20-shots.json 是唯一来源，避免二次转义）
function Neg([string]$id) { ($shots | Where-Object shot_id -eq $id | Select-Object -First 1).negative_prompt }

# 帧图预备：按 20-shots.json 的 first_frame.prompt / last_frame.prompt 出 PNG，已存在则直接复用
function New-Frame([string]$id, [string]$which, [string]$prompt) {
  $file = $dir + '/' + $id + '-' + $which + '.png'
  if (Test-Path $file) { return $file }
  $body = @{ model = 'MiniMax-H3'; prompt = $prompt; aspect_ratio = '9:16' } | ConvertTo-Json -Compress
  $u = (curl.exe -sS -X POST 'https://api.minimaxi.com/v1/image_generation' -H ('Authorization: Bearer ' + $k) -H 'Content-Type: application/json' -d $body | ConvertFrom-Json).data.image_urls[0]
  if (-not $u) { throw ($id + ' 帧图生成失败') }
  curl.exe -sS -L -o $file $u
  if (-not ((Get-Item $file).Length -gt 0)) { throw ($id + ' 帧图为空') }
  return $file
}

# 主选技能只装一次
npx -y skillhub-install '@beatra-ai/beatra-ai-video-studio'
```

说明：

- 提示词不内联，一律从 `shot-<id>.json` 的 `prompt_used` 现读（`$j.prompt_used`）——分片里的提示词含中文人物锚点、`｜` 分段、引号与换行，内联进命令行会被 shell 吃掉。
- `New-Frame` 走 MiniMax 官方 `image_generation`：registry 里该技能没有独立出图模式，帧图只能这样来；只在 i2v / fl2v 的 12 镜用到，t2v 两镜（S2-05 / S3-01）不需要任何帧图。
- 首尾帧图来源统一是 `20-shots.json` 的 `first_frame.prompt` / `last_frame.prompt`（不是分片），因为分片只存 `prompt_used`，帧图提示词在分镜里。
- 密钥只存内存，落盘的只有 mp4 与 png。
- 输出路径统一是 `$dir + '/<shot_id>.mp4'`，即绝对路径 `C:/Users/EDY/Desktop/剧本V1/runs/20261215-1540-night-store/30-assets/<shot_id>.mp4`；manifest 里写成契约口径 `runs/20261215-1540-night-store/30-assets/<shot_id>.mp4`，两者是同一个文件。

## 4. 逐镜命令

### 4.1 S1-01 · i2v · MiniMax-H3 · 4s · 9:16 · 预估 ¥2.00

- 镜号：`S1-01`（场景 S1，order 1）
- 模型档：primary → `MiniMax-H3`，768P 草稿档（`manifest.resolution=720p`）
- 时长：4s（`20-shots.json` `duration_sec=4`）
- 首帧图来源：`20-shots.json` → S1-01 `first_frame.prompt`（`required=true`），落盘 `S1-01-first.png`
- 尾帧图来源：本镜 `last_frame.required=false`，不生成尾帧
- 画面：凌晨两点五十八，收银台后中景；阿哲右手把一只空纸杯放到冷白台面上，抬眼看向玻璃门；画右关东煮锅里只剩一串插在竹签上的白萝卜，白汽从锅盖缝冒出、擦过前景不遮脸；玻璃门外雨棚下站着衣料全干的客人，没有推门。

```powershell
# dry_run：未执行，仅命令
$j = Get-Content -Raw -Encoding UTF8 ($dir + '/shot-S1-01.json') | ConvertFrom-Json
$ff = New-Frame 'S1-01' 'first' (($shots | Where-Object shot_id -eq 'S1-01').first_frame.prompt)
npx -y @beatra-ai/beatra-ai-video-studio@1.4.0 generate `
  --mode i2v --model MiniMax-H3 --resolution 768P --duration 4 --aspect 9:16 `
  --image $ff --prompt $j.prompt_used --negative-prompt (Neg 'S1-01') `
  --output ($dir + '/S1-01.mp4') --api-key $k
if (-not (Test-Path ($dir + '/S1-01.mp4'))) { throw 'S1-01.mp4 未产出' }
```

- 输出路径：`C:/Users/EDY/Desktop/剧本V1/runs/20261215-1540-night-store/30-assets/S1-01.mp4`
- 验收点：① 纸杯必须是空的（萝卜插进纸杯只发生在 S1-04）；② 锅里只剩一串带竹签的白萝卜、不得出现第二串；③ 门外客人的夹克、右肩、背包无雨痕、不推门；④ 阿哲 25 岁、黑色短发、深蓝色长袖工装、袖口挽起、左胸工牌；⑤ 无字幕/水印/第二个人/穿帮话筒；⑥ 4s 内只有一档极缓推近，不跳切。

### 4.2 S1-02 · i2v · MiniMax-H3 · 5s · 9:16 · 预估 ¥2.50

- 镜号：`S1-02`（场景 S1，order 2）
- 模型档：primary → `MiniMax-H3`，768P 草稿档
- 时长：5s（`duration_sec=5`）
- 首帧图来源：`20-shots.json` → S1-02 `first_frame.prompt`（`required=true`），落盘 `S1-02-first.png`
- 尾帧图来源：本镜 `last_frame.required=false`，不生成尾帧（分片命令误写成 `first_last_frame`，本文按 20-shots 出 i2v）
- 画面：阿哲双手揭开不锈钢锅盖，白汽直冲镜头糊满前景，汽后锅里只剩一串白萝卜；他腾出右手，把柜台角上倒扣的手机往前推两指，指节发白。

```powershell
# dry_run：未执行，仅命令
$j = Get-Content -Raw -Encoding UTF8 ($dir + '/shot-S1-02.json') | ConvertFrom-Json
$ff = New-Frame 'S1-02' 'first' (($shots | Where-Object shot_id -eq 'S1-02').first_frame.prompt)
npx -y @beatra-ai/beatra-ai-video-studio@1.4.0 generate `
  --mode i2v --model MiniMax-H3 --resolution 768P --duration 5 --aspect 9:16 `
  --image $ff --prompt $j.prompt_used --negative-prompt (Neg 'S1-02') `
  --output ($dir + '/S1-02.mp4') --api-key $k
if (-not (Test-Path ($dir + '/S1-02.mp4'))) { throw 'S1-02.mp4 未产出' }
```

- 输出路径：`C:/Users/EDY/Desktop/剧本V1/runs/20261215-1540-night-store/30-assets/S1-02.mp4`
- 验收点：① 锅盖确实被双手掀起（不是单手、不是自动弹开）；② 蒸汽有层次、不糊成纯白屏（负向词已含「蒸汽过曝成白屏」）；③ 汽后锅里只剩一串白萝卜；④ 手机屏幕朝下、被往前推；⑤ 手指不畸形、无第六指；⑥ 阿哲仍是 25 岁长袖工装锚点。

### 4.3 S1-03 · fl2v（首尾帧）· MiniMax-H3 · 5s · 9:16 · 预估 ¥2.50

- 镜号：`S1-03`（场景 S1，order 3）
- 模型档：primary → `MiniMax-H3`，768P 草稿档
- 时长：5s（`duration_sec=5`）
- 首帧图来源：`20-shots.json` → S1-03 `first_frame.prompt`（`required=true`），落盘 `S1-03-first.png`
- 尾帧图来源：`20-shots.json` → S1-03 `last_frame.prompt`（`required=true`），落盘 `S1-03-last.png`
- 画面：近景，约 47–50 岁灰白短发客人站在柜台前、双手空着，右肩与袖口干爽无雨痕，唇动说「老样子」；身后玻璃门雨水竖流、红色霓虹虚化；画右探入阿哲深蓝工装袖口。

```powershell
# dry_run：未执行，仅命令
$j = Get-Content -Raw -Encoding UTF8 ($dir + '/shot-S1-03.json') | ConvertFrom-Json
$ff = New-Frame 'S1-03' 'first' (($shots | Where-Object shot_id -eq 'S1-03').first_frame.prompt)
$lf = New-Frame 'S1-03' 'last'  (($shots | Where-Object shot_id -eq 'S1-03').last_frame.prompt)
npx -y @beatra-ai/beatra-ai-video-studio@1.4.0 generate `
  --mode fl2v --model MiniMax-H3 --resolution 768P --duration 5 --aspect 9:16 `
  --first-frame-image $ff --last-frame-image $lf `
  --prompt $j.prompt_used --negative-prompt (Neg 'S1-03') `
  --output ($dir + '/S1-03.mp4') --api-key $k
if (-not (Test-Path ($dir + '/S1-03.mp4'))) { throw 'S1-03.mp4 未产出' }
```

- 输出路径：`C:/Users/EDY/Desktop/剧本V1/runs/20261215-1540-night-store/30-assets/S1-03.mp4`
- 验收点：① 首尾帧是同一个人同一构图，只有嘴唇与袖口位置变；② 右肩/袖口/头发全程干燥，不得出现雨滴或滴水（负向词已含）；③ 客人年龄 47–50 岁、灰白短发、深灰色旧夹克，与 S1-01 门外那个人是同一张脸；④ 画右只探入深蓝工装袖子、不露阿哲的脸；⑤ 台词「老样子／三块了／嗯」是画内口语，后配音对齐嘴形；⑥ 玻璃上的雨是竖流、红色霓虹虚成光斑。

### 4.4 S1-04 · i2v · MiniMax-H3 · 5s · 9:16 · 预估 ¥2.50

- 镜号：`S1-04`（场景 S1，order 4）
- 模型档：primary → `MiniMax-H3`，768P 草稿档
- 时长：5s（`duration_sec=5`）
- 首帧图来源：`20-shots.json` → S1-04 `first_frame.prompt`（`required=true`），落盘 `S1-04-first.png`
- 尾帧图来源：本镜 `last_frame.required=false`，不生成尾帧
- 画面：俯拍收银台特写，纸杯插一串白萝卜冒汽被推到画右，台面中间三枚磨旧一元硬币、最上一枚边缘发黑；镜头下摇到地砖：画左运动鞋边一圈水渍，画右黑皮鞋周围地砖是干的。

```powershell
# dry_run：未执行，仅命令
$j = Get-Content -Raw -Encoding UTF8 ($dir + '/shot-S1-04.json') | ConvertFrom-Json
$ff = New-Frame 'S1-04' 'first' (($shots | Where-Object shot_id -eq 'S1-04').first_frame.prompt)
npx -y @beatra-ai/beatra-ai-video-studio@1.4.0 generate `
  --mode i2v --model MiniMax-H3 --resolution 768P --duration 5 --aspect 9:16 `
  --image $ff --prompt $j.prompt_used --negative-prompt (Neg 'S1-04') `
  --output ($dir + '/S1-04.mp4') --api-key $k
if (-not (Test-Path ($dir + '/S1-04.mp4'))) { throw 'S1-04.mp4 未产出' }
```

- 输出路径：`C:/Users/EDY/Desktop/剧本V1/runs/20261215-1540-night-store/30-assets/S1-04.mp4`
- 验收点：① 恰好三枚一元硬币、最上一枚边缘发黑；② 纸杯里只有一串白萝卜（本镜开始萝卜才在杯里）；③ 下摇后左右两块地面必须能看出「一圈水渍 vs 全干」的对比；④ 硬币不变形、不出现第四枚；⑤ 地砖反光不过曝；⑥ 台词「伞呢？／忘了。」为画内对白，不出现字幕。

### 4.5 S2-01 · i2v · MiniMax-H3 · 4s · 9:16 · 预估 ¥2.00

- 镜号：`S2-01`（场景 S2，order 1）
- 模型档：primary → `MiniMax-H3`，768P 草稿档
- 时长：4s（`duration_sec=4`）
- 首帧图来源：`20-shots.json` → S2-01 `first_frame.prompt`（`required=true`），落盘 `S2-01-first.png`
- 尾帧图来源：本镜 `last_frame.required=false`，不生成尾帧
- 画面：凌晨三点零四，雨棚正下方全景；阿哲拎黑色垃圾袋从玻璃门走出，塑料门帘在雨里轻晃；湿水泥地上只有一行朝店内的湿脚印，没有一行朝外。

```powershell
# dry_run：未执行，仅命令
$j = Get-Content -Raw -Encoding UTF8 ($dir + '/shot-S2-01.json') | ConvertFrom-Json
$ff = New-Frame 'S2-01' 'first' (($shots | Where-Object shot_id -eq 'S2-01').first_frame.prompt)
npx -y @beatra-ai/beatra-ai-video-studio@1.4.0 generate `
  --mode i2v --model MiniMax-H3 --resolution 768P --duration 4 --aspect 9:16 `
  --image $ff --prompt $j.prompt_used --negative-prompt (Neg 'S2-01') `
  --output ($dir + '/S2-01.mp4') --api-key $k
if (-not (Test-Path ($dir + '/S2-01.mp4'))) { throw 'S2-01.mp4 未产出' }
```

- 输出路径：`C:/Users/EDY/Desktop/剧本V1/runs/20261215-1540-night-store/30-assets/S2-01.mp4`
- 验收点：① 地上只有朝店内的脚印，**没有出店的脚印**（这是本片第一个钩子，必须看得清）；② 阿哲 25 岁长袖工装、左胸工牌、袖口挽起；③ 手里是黑色垃圾袋；④ 雨丝在灯光里成斜线、红霓虹碎在水洼；⑤ 4s 内跟移半步后停住，不甩飞；⑥ 无字幕/水印/第二个人。

### 4.6 S2-02 · i2v · MiniMax-H3 · 4s · 9:16 · 预估 ¥2.00

- 镜号：`S2-02`（场景 S2，order 2）
- 模型档：primary → `MiniMax-H3`，768P 草稿档
- 时长：4s（`duration_sec=4`）
- 首帧图来源：`20-shots.json` → S2-02 `first_frame.prompt`（`required=true`），落盘 `S2-02-first.png`
- 尾帧图来源：本镜 `last_frame.required=false`，不生成尾帧
- 画面：隔着流水玻璃窗拍店内中景；客人背对门口坐在窗边高脚凳上、肩背一动不动；窄台面纸杯端正冒细汽、杯里一串白萝卜，木勺还封在纸套里。

```powershell
# dry_run：未执行，仅命令
$j = Get-Content -Raw -Encoding UTF8 ($dir + '/shot-S2-02.json') | ConvertFrom-Json
$ff = New-Frame 'S2-02' 'first' (($shots | Where-Object shot_id -eq 'S2-02').first_frame.prompt)
npx -y @beatra-ai/beatra-ai-video-studio@1.4.0 generate `
  --mode i2v --model MiniMax-H3 --resolution 768P --duration 4 --aspect 9:16 `
  --image $ff --prompt $j.prompt_used --negative-prompt (Neg 'S2-02') `
  --output ($dir + '/S2-02.mp4') --api-key $k
if (-not (Test-Path ($dir + '/S2-02.mp4'))) { throw 'S2-02.mp4 未产出' }
```

- 输出路径：`C:/Users/EDY/Desktop/剧本V1/runs/20261215-1540-night-store/30-assets/S2-02.mp4`
- 验收点：① 客人始终背对门口、肩背不晃（不能回头）；② 纸杯端正、杯里一串白萝卜，木勺柄还在纸套里没拆；③ 前景玻璃上的水流是竖线，虚拟拍摄的雨不穿到店内；④ 焦点从玻璃拉到高脚凳；⑤ 无第三个人、无穿帮话筒。

### 4.7 S2-03 · i2v · MiniMax-H3 · 3s · 9:16 · 预估 ¥1.50

- 镜号：`S2-03`（场景 S2，order 3）
- 模型档：primary → `MiniMax-H3`，768P 草稿档
- 时长：3s（`duration_sec=3`）
- 首帧图来源：`20-shots.json` → S2-03 `first_frame.prompt`（`required=true`），落盘 `S2-03-first.png`
- 尾帧图来源：本镜 `last_frame.required=false`，不生成尾帧
- 画面：雨棚下近景，前景一部横举的手机，屏幕正在放店内监控回放：窗边高脚凳空着、窄台面只剩一只纸杯；屏幕冷光打在挽起的深蓝袖口和手背上，手机边框挂着雨珠。

```powershell
# dry_run：未执行，仅命令
$j = Get-Content -Raw -Encoding UTF8 ($dir + '/shot-S2-03.json') | ConvertFrom-Json
$ff = New-Frame 'S2-03' 'first' (($shots | Where-Object shot_id -eq 'S2-03').first_frame.prompt)
npx -y @beatra-ai/beatra-ai-video-studio@1.4.0 generate `
  --mode i2v --model MiniMax-H3 --resolution 768P --duration 3 --aspect 9:16 `
  --image $ff --prompt $j.prompt_used --negative-prompt (Neg 'S2-03') `
  --output ($dir + '/S2-03.mp4') --api-key $k
if (-not (Test-Path ($dir + '/S2-03.mp4'))) { throw 'S2-03.mp4 未产出' }
```

- 输出路径：`C:/Users/EDY/Desktop/剧本V1/runs/20261215-1540-night-store/30-assets/S2-03.mp4`
- 验收点：① 屏幕里高脚凳必须空着、纸杯单独立在台面；② 监控画面发灰、颗粒明显，不像高清正片；③ 手机边框有水珠、屏幕玻璃干净；④ 袖口是深蓝工装、挽起；⑤ 屏幕字符不得出现乱码或可读中文（负向词已含「屏幕乱码」）；⑥ 3s 内只横移半寸。

### 4.8 S2-04 · fl2v（首尾帧）· MiniMax-H3 · 4s · 9:16 · 预估 ¥2.00

- 镜号：`S2-04`（场景 S2，order 4）
- 模型档：primary → `MiniMax-H3`，768P 草稿档
- 时长：4s（`duration_sec=4`）
- 首帧图来源：`20-shots.json` → S2-04 `first_frame.prompt`（`required=true`），落盘 `S2-04-first.png`
- 尾帧图来源：`20-shots.json` → S2-04 `last_frame.prompt`（`required=true`），落盘 `S2-04-last.png`
- 画面：近景，阿哲侧脸几乎贴住玻璃猛转头、短发被雨打湿；玻璃内侧客人正面直视镜头，抬右手把歪倒的纸杯扶正、指节停在杯沿，嘴唇开合说「明天还来」。

```powershell
# dry_run：未执行，仅命令
$j = Get-Content -Raw -Encoding UTF8 ($dir + '/shot-S2-04.json') | ConvertFrom-Json
$ff = New-Frame 'S2-04' 'first' (($shots | Where-Object shot_id -eq 'S2-04').first_frame.prompt)
$lf = New-Frame 'S2-04' 'last'  (($shots | Where-Object shot_id -eq 'S2-04').last_frame.prompt)
npx -y @beatra-ai/beatra-ai-video-studio@1.4.0 generate `
  --mode fl2v --model MiniMax-H3 --resolution 768P --duration 4 --aspect 9:16 `
  --first-frame-image $ff --last-frame-image $lf `
  --prompt $j.prompt_used --negative-prompt (Neg 'S2-04') `
  --output ($dir + '/S2-04.mp4') --api-key $k
if (-not (Test-Path ($dir + '/S2-04.mp4'))) { throw 'S2-04.mp4 未产出' }
```

- 输出路径：`C:/Users/EDY/Desktop/剧本V1/runs/20261215-1540-night-store/30-assets/S2-04.mp4`
- 验收点：① 首帧两人隔玻璃，尾帧纸杯已被扶正、右手停在杯沿；② 阿哲在前景左侧、客人在玻璃内侧正中，两人脸都不崩；③ 两人之间横着一道灯管高光；④ 客人嘴形与「明天还来」对齐；⑤ 不得出现第三个人或玻璃内侧的倒影重影。

### 4.9 S2-05 · t2v · MiniMax-H3-Lite · 3s · 9:16 · 预估 ¥0.78

- 镜号：`S2-05`（场景 S2，order 5）
- 模型档：cheap → `MiniMax-H3-Lite`（`model_hint=cheap`，空镜/转场，无人物特写），768P 草稿档
- 时长：3s（`duration_sec=3`）
- 首帧图来源：本镜 `first_frame.required=false`，纯文生视频，不需要帧图
- 尾帧图来源：本镜 `last_frame.required=false`，不需要尾帧
- 画面：固定机位中景，玻璃门自行合拢，门缝从宽收到一条竖着的暖白光；门铃绳静止不动，玻璃上震落一排水珠，雨棚边雨水成帘；画尾几乎被雨和玻璃填满。

```powershell
# dry_run：未执行，仅命令
$j = Get-Content -Raw -Encoding UTF8 ($dir + '/shot-S2-05.json') | ConvertFrom-Json
npx -y @beatra-ai/beatra-ai-video-studio@1.4.0 generate `
  --mode t2v --model MiniMax-H3-Lite --resolution 768P --duration 3 --aspect 9:16 `
  --prompt $j.prompt_used --negative-prompt (Neg 'S2-05') `
  --output ($dir + '/S2-05.mp4') --api-key $k
if (-not (Test-Path ($dir + '/S2-05.mp4'))) { throw 'S2-05.mp4 未产出' }
```

- 输出路径：`C:/Users/EDY/Desktop/剧本V1/runs/20261215-1540-night-store/30-assets/S2-05.mp4`
- 验收点：① 门是「自己合上」、门缝收到一条竖线；② 门铃绳静止、**没有铃声响起**（本镜就是「门铃一声没响」）；③ 玻璃上有一排被震落的水珠；④ 画面里没有人；⑤ 3s 内机位固定、只有轻微震幅；⑥ 画尾被雨和玻璃填满，不留大面积空白。
- 风险：cheap 档 `usage_guard` 规定 10 镜内失败 >2 镜就整片回退 primary；目前 cheap 只吃这两镜空镜，仍在护栏内。

### 4.10 S3-01 · t2v · MiniMax-H3-Lite · 3s · 9:16 · 预估 ¥0.78

- 镜号：`S3-01`（场景 S3，order 1）
- 模型档：cheap → `MiniMax-H3-Lite`，768P 草稿档
- 时长：3s（`duration_sec=3`）
- 首帧图来源：本镜 `first_frame.required=false`，纯文生视频，不需要帧图
- 尾帧图来源：本镜 `last_frame.required=false`，不需要尾帧
- 画面：俯拍特写，收银机抽屉弹开，金属格子里一叠磨旧的一元硬币、边缘发圆，最上一枚挂着细密水气，抽屉下沿一小片水渍；背景关东煮锅虚着冒汽，冷白灯管硬光，无人物。

```powershell
# dry_run：未执行，仅命令
$j = Get-Content -Raw -Encoding UTF8 ($dir + '/shot-S3-01.json') | ConvertFrom-Json
npx -y @beatra-ai/beatra-ai-video-studio@1.4.0 generate `
  --mode t2v --model MiniMax-H3-Lite --resolution 768P --duration 3 --aspect 9:16 `
  --prompt $j.prompt_used --negative-prompt (Neg 'S3-01') `
  --output ($dir + '/S3-01.mp4') --api-key $k
if (-not (Test-Path ($dir + '/S3-01.mp4'))) { throw 'S3-01.mp4 未产出' }
```

- 输出路径：`C:/Users/EDY/Desktop/剧本V1/runs/20261215-1540-night-store/30-assets/S3-01.mp4`
- 验收点：① 画面里没有人（手也不能入画）；② 抽屉是弹开状态、硬币在金属格里码成一叠；③ 最上一枚有细密水气、硬币边缘发圆；④ 抽屉下沿有水渍；⑤ 币面上不能出现可读文字或乱码（负向词已含「乱码文字」）；⑥ 3s 内极缓下压。

### 4.11 S3-02 · i2v · MiniMax-H3 · 4s · 9:16 · 预估 ¥2.00

- 镜号：`S3-02`（场景 S3，order 2）
- 模型档：primary → `MiniMax-H3`，768P 草稿档
- 时长：4s（`duration_sec=4`）
- 首帧图来源：`20-shots.json` → S3-02 `first_frame.prompt`（`required=true`），落盘 `S3-02-first.png`
- 尾帧图来源：本镜 `last_frame.required=false`，不生成尾帧
- 画面：柜台内侧中近景，阿哲抬头、视线越过柜台望向窗边，嘴唇开合说「今天不冷」；窗边高脚凳空着，凳前小台面上纸杯端正、杯里一串白萝卜还冒汽；玻璃上雨水竖流，冷白顶光打在侧脸与左胸工牌上。

```powershell
# dry_run：未执行，仅命令
$j = Get-Content -Raw -Encoding UTF8 ($dir + '/shot-S3-02.json') | ConvertFrom-Json
$ff = New-Frame 'S3-02' 'first' (($shots | Where-Object shot_id -eq 'S3-02').first_frame.prompt)
npx -y @beatra-ai/beatra-ai-video-studio@1.4.0 generate `
  --mode i2v --model MiniMax-H3 --resolution 768P --duration 4 --aspect 9:16 `
  --image $ff --prompt $j.prompt_used --negative-prompt (Neg 'S3-02') `
  --output ($dir + '/S3-02.mp4') --api-key $k
if (-not (Test-Path ($dir + '/S3-02.mp4'))) { throw 'S3-02.mp4 未产出' }
```

- 输出路径：`C:/Users/EDY/Desktop/剧本V1/runs/20261215-1540-night-store/30-assets/S3-02.mp4`
- 验收点：① 画内**只有阿哲一个人**，不能出现客人身影；② 阿哲 25 岁、黑色短发、深蓝色长袖工装、袖口挽起、左胸工牌（禁短袖、禁无工牌）；③ 窗边高脚凳空着、凳前纸杯里一串白萝卜还冒汽；④ 阿哲视线越过柜台、不看镜头；⑤ 嘴形与「今天不冷」四个字对齐；⑥ 杯里不得变成两串萝卜。

### 4.12 S3-03 · i2v · MiniMax-H3 · 3s · 9:16 · 预估 ¥1.50

- 镜号：`S3-03`（场景 S3，order 3）
- 模型档：primary → `MiniMax-H3`，768P 草稿档
- 时长：3s（`duration_sec=3`）
- 首帧图来源：`20-shots.json` → S3-03 `first_frame.prompt`（`required=true`），落盘 `S3-03-first.png`
- 尾帧图来源：本镜 `last_frame.required=false`，不生成尾帧
- 画面：店门口全景（店内朝门外），阿哲推门跨出半步、站到雨棚边缘外沿，背对镜头仰头，雨丝打在他肩头；前景棚柱用细麻绳绑着一束褪色发黄的白花和一块锈迹斑斑的金属小牌，牌面中央有一圈被反复擦拭出的浅色痕迹。

```powershell
# dry_run：未执行，仅命令
$j = Get-Content -Raw -Encoding UTF8 ($dir + '/shot-S3-03.json') | ConvertFrom-Json
$ff = New-Frame 'S3-03' 'first' (($shots | Where-Object shot_id -eq 'S3-03').first_frame.prompt)
npx -y @beatra-ai/beatra-ai-video-studio@1.4.0 generate `
  --mode i2v --model MiniMax-H3 --resolution 768P --duration 3 --aspect 9:16 `
  --image $ff --prompt $j.prompt_used --negative-prompt (Neg 'S3-03') `
  --output ($dir + '/S3-03.mp4') --api-key $k
if (-not (Test-Path ($dir + '/S3-03.mp4'))) { throw 'S3-03.mp4 未产出' }
```

- 输出路径：`C:/Users/EDY/Desktop/剧本V1/runs/20261215-1540-night-store/30-assets/S3-03.mp4`
- 验收点：① 阿哲是背对镜头的背影、仰头，25 岁长袖工装锚点不变；② 花是褪色发黄的白花、包装纸卷曲；③ 金属小牌锈迹斑斑，**中央有一圈未生锈的浅色擦痕**（全片最重要的道具信息，必须可辨）；④ 画内只有阿哲一个人；⑤ 牌面不得出现可读文字（负向词已含「乱码文字」）；⑥ 机位在店内朝门外、微微后拉。

### 4.13 S3-04 · fl2v（首尾帧）· MiniMax-H3 · 4s · 9:16 · 预估 ¥2.00

- 镜号：`S3-04`（场景 S3，order 4）
- 模型档：primary → `MiniMax-H3`，768P 草稿档
- 时长：4s（`duration_sec=4`）
- 首帧图来源：`20-shots.json` → S3-04 `first_frame.prompt`（`required=true`），落盘 `S3-04-first.png`
- 尾帧图来源：`20-shots.json` → S3-04 `last_frame.prompt`（`required=true`），落盘 `S3-04-last.png`
- 画面：俯拍湿台面特写，阿哲挽起袖口的前臂入画、袖口和前臂带雨水，指节发红把倒扣的旧手机翻正，屏幕已亮：锁屏是一张发黄带划痕的旧合影，左边阿哲、右边客人，两人都穿同款深蓝色长袖工装、左胸同款工牌，并排站在店门口玻璃前；手机上方一寸处第二只纸杯只冒白汽、没有萝卜串。

```powershell
# dry_run：未执行，仅命令
$j = Get-Content -Raw -Encoding UTF8 ($dir + '/shot-S3-04.json') | ConvertFrom-Json
$ff = New-Frame 'S3-04' 'first' (($shots | Where-Object shot_id -eq 'S3-04').first_frame.prompt)
$lf = New-Frame 'S3-04' 'last'  (($shots | Where-Object shot_id -eq 'S3-04').last_frame.prompt)
npx -y @beatra-ai/beatra-ai-video-studio@1.4.0 generate `
  --mode fl2v --model MiniMax-H3 --resolution 768P --duration 4 --aspect 9:16 `
  --first-frame-image $ff --last-frame-image $lf `
  --prompt $j.prompt_used --negative-prompt (Neg 'S3-04') `
  --output ($dir + '/S3-04.mp4') --api-key $k
if (-not (Test-Path ($dir + '/S3-04.mp4'))) { throw 'S3-04.mp4 未产出' }
```

- 输出路径：`C:/Users/EDY/Desktop/剧本V1/runs/20261215-1540-night-store/30-assets/S3-04.mp4`
- 验收点：① 屏保合影里**两张脸都看得清**，且两人都穿同款深蓝色长袖工装 + 左胸工牌（这是全片反转的唯一物证）；② 合影在画面中左侧 60%，右侧留空；③ 手机翻正时屏幕已亮，机身在湿台面拖出一道细水痕；④ 第二只纸杯只有汤、**没有萝卜串**；⑤ 袖口和前臂带雨水、指节发红；⑥ 镜头末尾微抬，收入阿哲的下巴与低垂视线，不切脸。
- 风险：闭源模型生成「照片里的照片」最容易崩脸。三招兜底：先出首尾两张 PNG 人工确认（`New-Frame` 已落盘可查）；崩脸就改用 `ref2v` 把合影单独做参考图；仍不行则本镜降级为「手机屏幕大特写 + 画外音」，在 `40-review` 记 medium issue。

### 4.14 S3-05 · i2v · MiniMax-H3 · 3s · 9:16 · 预估 ¥1.50

- 镜号：`S3-05`（场景 S3，order 5）
- 模型档：primary → `MiniMax-H3`，768P 草稿档
- 时长：3s（`duration_sec=3`）
- 首帧图来源：`20-shots.json` → S3-05 `first_frame.prompt`（`required=true`），落盘 `S3-05-first.png`
- 尾帧图来源：本镜 `last_frame.required=false`，不生成尾帧
- 画面：柜台内侧中近景，阿哲侧身站着不回头，视线落在对面的空位上，嘴唇开合说「趁热」；一只手把第二只冒白汽的纸杯沿台面推向对面空位，杯里只有汤、没有萝卜串；玻璃门开着半扇、门口没有人，门铃还在门框上方轻晃。

```powershell
# dry_run：未执行，仅命令
$j = Get-Content -Raw -Encoding UTF8 ($dir + '/shot-S3-05.json') | ConvertFrom-Json
$ff = New-Frame 'S3-05' 'first' (($shots | Where-Object shot_id -eq 'S3-05').first_frame.prompt)
npx -y @beatra-ai/beatra-ai-video-studio@1.4.0 generate `
  --mode i2v --model MiniMax-H3 --resolution 768P --duration 3 --aspect 9:16 `
  --image $ff --prompt $j.prompt_used --negative-prompt (Neg 'S3-05') `
  --output ($dir + '/S3-05.mp4') --api-key $k
if (-not (Test-Path ($dir + '/S3-05.mp4'))) { throw 'S3-05.mp4 未产出' }
```

- 输出路径：`C:/Users/EDY/Desktop/剧本V1/runs/20261215-1540-night-store/30-assets/S3-05.mp4`
- 验收点：① 阿哲侧身、不回头、视线落在对面空位；② 杯里**只有汤、没有萝卜串**，杯口冒白汽；③ 纸杯底部在台面拖出一道细水痕；④ 门口空着只有雨丝，门铃绳在晃但没人进门；⑤ 画内只有阿哲一个人；⑥ 嘴形与「趁热」对齐，结尾不切黑。

## 5. 附录 A：primary 熔断时的官方兜底接口

只有在 primary 连续失败、积分耗尽或 `generate` 子命令不可用时才切到这里（同底座 MiniMax-H3、同分辨率 768P、同提示词）。以 S1-02 为例：

```powershell
# dry_run：未执行，仅命令
$j = Get-Content -Raw -Encoding UTF8 ($dir + '/shot-S1-02.json') | ConvertFrom-Json
$ff = New-Frame 'S1-02' 'first' (($shots | Where-Object shot_id -eq 'S1-02').first_frame.prompt)
$body = @{ model = 'MiniMax-H3'; prompt = $j.prompt_used; mode = 'i2v'; first_frame_image = $ff; duration = 5; resolution = '768P' } | ConvertTo-Json -Compress
$tid = (curl.exe -sS -X POST 'https://api.minimaxi.com/v1/video_generation' -H ('Authorization: Bearer ' + $k) -H 'Content-Type: application/json' -d $body | ConvertFrom-Json).task_id
if (-not $tid) { throw '提交失败：未拿到 task_id' }
do { Start-Sleep -Seconds 10; $q = (curl.exe -sS ('https://api.minimaxi.com/v1/query/video_generation?task_id=' + $tid) -H ('Authorization: Bearer ' + $k) | ConvertFrom-Json) } while ($q.status -in @('Queueing', 'Processing'))
if ($q.status -ne 'Success') { throw ('生成状态：' + $q.status) }
$dl = (curl.exe -sS ('https://api.minimaxi.com/v1/files/retrieve?file_id=' + $q.file_id) -H ('Authorization: Bearer ' + $k) | ConvertFrom-Json).file.download_url
curl.exe -sS -L -o ($dir + '/S1-02.mp4') $dl
if (-not ((Get-Item ($dir + '/S1-02.mp4')).Length -gt 0)) { throw '下载的 mp4 为空' }
```

模式换算与注意事项：

- `fl2v` 三镜（S1-03 / S2-04 / S3-04）：`mode` 换成 `'first_last_frame'`，并补 `last_frame_image = $lf`。
- `t2v` 两镜（S2-05 / S3-01）：删掉 `mode` 与 `first_frame_image` 两个键，其余不变。
- `i2v` 九镜（S1-01 / S1-02 / S1-04 / S2-01 / S2-02 / S2-03 / S3-02 / S3-03 / S3-05）：只有一个 `first_frame_image`。
- 负向词：官方接口没有独立负向字段，`Neg` 返回的词要自己拼到 `prompt` 末尾。
- 时长：官方 H3 原生档偏长（分片命令按 6s 出片），目标 3/4/5s 时先出 6s 再裁：

```powershell
if (-not (Get-Command ffmpeg -ErrorAction SilentlyContinue)) { throw 'ffmpeg 不在 PATH，拒绝把 6s 当 3s 交付' }
ffmpeg -y -loglevel error -i ($dir + '/S2-03-raw6s.mp4') -t 3 -c copy ($dir + '/S2-03.mp4')
```

## 6. 与分片的差异 / 已知风险（不粉饰）

1. `shot-S1-02.json` 的 command 写 `--mode first_last_frame`，但 `20-shots.json` 该镜 `last_frame.required=false`；本文件按 i2v 出，不生成尾帧。分片文件本轮只读，未改。
2. 分片的 `output_path` 是绝对路径，manifest 按契约 §4.4 写 `runs/<runId>/30-assets/<id>.mp4`；两者指向同一文件，不存在两份素材。
3. `shot-S3-05.json` 没有 `duration_sec` 字段，本文件时长以 `20-shots.json`（3s）为准。
4. 「H3 只能 6s 出片」是本轮最大成本风险：若 12 个 H3 镜都按 6s 出再裁，成本变成 12 × 6 × ¥0.50 + 2 × 3 × ¥0.26 = **¥37.56**，仍低于熔断线 ¥48，但超出原 ¥30 预算口径（已按契约 §9 上调到 ¥60）。
5. Beatra 积分兑换率未公开，上表所有 ¥ 都是「按 MiniMax 官方牌价折算」的估算，不是账单。

## 7. 执行纪律（真实调用时才适用）

1. 每镜跑完先验文件：存在且字节数 > 0，再改 `manifest.json` 该镜的 `status` 为 `ok`；没出片就保持 `mock`，或写 `failed` 并在 `error` 里留状态。
2. `attempts` 每真实提交一次 +1（当前值来自分片：S1-01 为 4，S3-02 / S3-04 为 3，S3-03 / S3-05 为 2，其余为 1）。
3. `cost_cny` 按实付回填，并把 `manifest.total_cost_cny` 重算成逐镜之和；`run.json` 的 `budget.spent_cny` 必须与之一致（熔断线 = 80% × ¥60 = ¥48）。
4. 若要出成片（2K），把 `--resolution 768P` 换成 `--resolution 2K`，单价按 ¥0.80/s 重算，`manifest.resolution` 同步改成对应档；按契约 §6 只对 `40-review` 通过的镜头出成片。
5. 本文件当前状态：**dry_run，14 镜 0 次真实调用，¥0.00 支出，`30-assets/` 内无 mp4、无帧图 png。**
