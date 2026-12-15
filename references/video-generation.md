> 本文件为 autoflow-ai-deepwrite-video 技能包内版本；文中 `docs/00-contract.md` 对应 `references/contract.md`，`team/roles` 对应 `roles/`，`pipeline/config` 对应 `config/`，`pipeline/scripts` 对应 `scripts/`，`pipeline/*.workflow.js` 对应 `workflows/`。
> 除上表外，正文中的其余开发环境路径均为原项目记录，阅读时按本包目录与你的项目根换算。

# 01 · 视频生成 Skill 选型：最省钱 + 质量最好

> 抓取时间：**2026-12-15 15:41 (+08:00)**｜SkillHub API 实测 + 各厂商官方定价页
> 机读版：`config/skills-registry.json`（pipeline 直接读）｜契约：`docs/00-contract.md`
> 固定权重：成本 35% / 画质一致性 25% / 剧本-分镜衔接 20% / 稳定性口碑 15% / 接入成本 5%

---

## TL;DR

1. **首选 `@beatra-ai/beatra-ai-video-studio`（Beatra AI视频工作室）**——底层 MiniMax-H3：草稿 768P **¥2.50/5s**、成片 2K **¥4.00/5s**；原生支持 **首尾帧 + 参考素材 + 视频延长**，且交付后自带「主体稳定性 / 运镜 / 连续性」检查，正好对上 S2 分镜 → S3 素材 → S4 自检。加权 **8.05/10**。
2. **60s 成片（12 镜 × 5s）：草稿 ¥12–30，成片 ¥23–48**。要压到区间下沿，必须在请求里显式指定 `MiniMax-H3-Lite`(¥1.30/5s) 或走 `video-master` 路由到万相首尾帧 `wan2.2-kf2v-flash`(¥1.00/5s)——**默认档 H3 768P 跑满 60s 草稿就要 ¥30，会吃穿契约 §6 的 ¥30 预算**。
3. **备选 `@user_87b8e34f/minimax-h3-ai-video`（同价、2K + 原生立体声、下载量最高）；省钱槽 `@indiv-skill/video-master`（多模型路由、无需 API key，只准跑空镜/转场）**。最大不确定性：**Beatra 积分的官方兑换率未公开**，registry 单价按 MiniMax 牌价折算。

---

## 1. 评分矩阵（加权总分 = 成本×.35 + 画质×.25 + 衔接×.20 + 口碑×.15 + 接入×.05）

| 候选 skill（原文名） | 成本 35% | 画质一致性 25% | 剧本-分镜衔接 20% | 稳定性口碑 15% | 接入成本 5% | **加权** | 定位 |
|---|---|---|---|---|---|---|---|
| `@beatra-ai/beatra-ai-video-studio`　视频生成·文字生成视频与图生视频 | 7 | 9 | 9 | 8 | 7 | **8.05** | **primary** |
| `@user_87b8e34f/minimax-h3-ai-video`　AI视频生成·MiniMax H3 | 7 | 9 | 8 | 9 | 7 | **8.00** | **fallback** |
| `@indiv-skill/video-master`　视频制作大师 | 10 | 7 | 8 | 2 | 10 | **7.65** | **cheap** |
| `@user_87b8e34f/first-last-frame-video`　AI首尾帧视频生成 | 7 | 8 | 9 | 6 | 7 | 7.50 | 首尾帧补位工具 |
| `@beatra-ai/beatra`　视频短视频图片音乐音频配音口播数字人全能创作 | 5 | 7 | 7 | 10 | 6 | 6.70 | 不选（套件溢价） |
| `@clawhub_zhanghaonan777/seedance2-skill`　seedance2-skill | 4 | 8 | 9 | 8 | 5 | 6.65 | 不选（太贵） |
| `@org-b6kzcl68/video-generation`　文生视频与图生视频生成 | 3 | 8 | 6 | 4 | 5 | 5.10 | 不选（高价海外模型 + 店铺推广） |

### 打分理由

- **beatra-ai-video-studio｜成本 7**：MiniMax-H3 档 768P ¥0.50/s、2K ¥0.80/s（[MiniMax 官方定价](https://platform.minimax.cn/docs/pricing/overview)，2026-12-15 抓取），属中低位；扣 1 分因 Beatra 积分兑换率未公开。**画质 9**：H3 支持首尾帧 fl2v + 图片/视频/音频参考，最高 2K + 原生立体声。**衔接 9**：描述明确「从一段镜头描述、一张图片、首尾帧、参考素材或已有视频出发，规划并制作短视频」，且「交付后检查动作、主体稳定性、运镜、连续性与发布场景」——这条直接可当 S4 的机器自检项。**口碑 8**：下载 487,097、★36；同 publisher 的 `@beatra-ai/beatra` 下载 2,207,330、★155 作背书。**接入 7**：需 Beatra 账号 + 积分（`requires_api_key=true`）。
- **minimax-h3-ai-video｜口碑 9**：下载 762,345（候选最高）、★36，同 `user_87b8e34f` 家族已发 3 款视频技能（H3 / 首尾帧 / 音乐MV）。**衔接 8**：强在「2K + 同步原生立体声」，但描述未强调分镜/连续性检查，故比 primary 低 1 分。成本/画质/接入与 primary 同分。
- **video-master｜成本 10 但口碑 2**：唯一 `requires_api_key=false`，自带多模型适配层可路由到**可灵 / 即梦 / 海螺 / 通义万相 / Vidu**，因此能主动挑最便宜档（万相 kf2v 720P ¥1.00/5s）。但下载仅 1,402、★0、零评价 → 口碑 2 分，**只能做省钱槽，不能当主链**。
- **seedance2-skill｜成本 4**：Seedance 2.0 720P ¥4.97/5s、1080P ¥12.39/5s，Seedance 2.5 1080P ¥18.71/5s（[火山方舟模型价格](https://docs.volcengine.com/docs/ark/model-pricing?lang=zh)，页面更新 2026.12.12）——比 H3 贵 2–5 倍。衔接 9（看图分析→文案扩写→运镜匹配→质量验证→生成，最贴分镜流水线）、口碑 8（下载 56,406 + 安装 2,080），但性价比不成立。
- **first-last-frame-video｜衔接 9**：专做首尾帧转场，「交付后先确认视频确实从首帧开始、在尾帧结束」——建议作为 primary 的首尾帧专项补位，不占主槽。
- **beatra（全能套件）｜口碑 10（下载 2,207,330、★155）但成本 5**：为图片/音乐/配音/社媒数据等用不到的能力一起付积分，单价不透明。
- **each::sense video-generation｜成本 3 + 口碑 4**：8 模型多为 veo-3 / sora-2-pro / kling-3-0 高价档；描述里夹「淘宝搜索『AI灵匣』店铺获取完整版」，可信度打折。

---

## 2. 结论：primary / fallback / cheap

| 槽位 | skillId | 走哪个模型档 | 草稿 720P/5s | 成片 1080P/5s | 用途 |
|---|---|---|---|---|---|
| primary | `@beatra-ai/beatra-ai-video-studio` | MiniMax-H3 / H3-Highspeed / H3-Lite | ¥2.50（可降到 ¥1.30） | ¥4.00（2K 口径） | 人物/情绪/关键镜头、首尾帧、需要连续性检查的镜头 |
| fallback | `@user_87b8e34f/minimax-h3-ai-video` | MiniMax-H3（2K + 立体声） | ¥2.50 | ¥4.00（2K 口径） | primary 报错/限流/涨价，或要 2K 有声 |
| cheap | `@indiv-skill/video-master` | 万相 `wan2.2-kf2v-flash` / H3-Lite | ¥1.00（可降到 ¥0.50@480P） | ¥2.40 | 空镜、转场、揭示、草稿全片 |

### 停用 / 切换条件（任一命中就切）

**primary → fallback（同价，无损切换）**
- 单镜连续 3 次生成失败，或成功率 < 70%；
- 同一角色在 2 个相邻镜头出现明显脸型/服装漂移，且首尾帧 + 参考图修不回来；
- Beatra 积分实际折算价 **> MiniMax 牌价 × 1.6**（即 768P 超过 ¥4.00/5s）→ 换 fallback 或直接自备 key 走官方 API；
- 接口不可用 / 账号积分耗尽 / 技能版本回退。

**primary → cheap（只在低风险镜头）**
- 空镜、环境、转场、字幕底图这类无人物特写的镜头，改走 cheap 省 60%；
- 但 cheap 若 10 镜里失败 > 2 镜或主体抖动，**立刻整片回退 primary**，不要重试。

**整片停用 AI 视频生成（降级为图 + 运镜）**
- 自检 S4 连续 2 轮 `revise` 且问题集中在「人物一致性」；
- `spent_cny > 0.8 × cap`（契约 §6）→ 停止新生成，转人工确认。

---

## 3. 60s 成片成本区间（12 镜 × 5s，官方牌价折算）

| 用途 | 档位 | 5s 单价 | 60s 合计 | 说明 |
|---|---|---|---|---|
| 草稿 | 万相 `wan2.2-kf2v-flash` 720P | ¥1.00 | **¥12.00** | 全片下限；但只有首尾帧模式 |
| 草稿 | 海螺 `MiniMax-H3-Lite` 768P | ¥1.30 | ¥15.60 | 推荐草稿档：便宜 + 支持 t2v |
| 草稿 | `MiniMax-H3-Highspeed` 768P | ¥2.00 | ¥24.00 | 质量/速度平衡 |
| 草稿 | `MiniMax-H3` 768P（默认档） | ¥2.50 | ¥30.00 | ⚠️ 刚好吃穿 ¥30 预算 |
| 草稿 | `Doubao-Seedance-2.0-mini` 720P | ¥2.48 | ¥29.76 | 不划算 |
| 成片 | 海螺 `Hailuo-2.3-Fast` 1080P | ¥1.93 | **¥23.10** | 全片下限（6s 档，10 条 × ¥2.31） |
| 成片 | 万相 `wan2.2-kf2v-flash` 1080P | ¥2.40 | ¥28.80 | 便宜但仅首尾帧 |
| 成片 | 海螺 `MiniMax-H3` 2K | ¥4.00 | **¥48.00** | 首选成片档（2K，非 1080P） |
| 成片 | `Doubao-Seedance-2.0` 1080P | ¥12.39 | ¥148.68 | ❌ 超预算 5 倍 |
| 成片 | `Doubao-Seedance-2.5` 1080P | ¥18.71 | ¥224.52 | ❌ 事故级 |

> **区间结论**：草稿 **¥12–30**，成片 **¥23–48**。契约 §6 的 ¥30 预算只够「草稿全片 + 0 个 1080P 镜头」，建议把默认预算调到 ¥60（草稿 ¥15.6 + 12 镜 2K 抽检/重出）。
> **省钱打法**：草稿全片 H3-Lite 768P（¥15.60）→ S4 只重出 `regen_shots` → 仅通过的镜头出 H3 2K（¥4.00/镜）。60s 典型总账 ≈ ¥15.6 + 4 镜 × ¥4.00 = **¥31.6**。

---

## 4. 三条落地建议

1. **首尾帧用法（控一致性最有效的一招）**：每个场景只让第 1 镜走 `t2v`，其余镜头走 `first_last_frame`——用上一镜最后一帧当下一镜首帧，尾帧用「角色站位/景别已确定」的重绘帧。`@user_87b8e34f/first-last-frame-video` 的交付校验标准可直接抄进 S4：「确认视频确实从首帧开始、在尾帧结束」。变装/昼夜切换/场景瞬移最吃这套。
2. **控成本**：①草稿一律指定 `MiniMax-H3-Lite`/`H3-Highspeed`，别用默认 H3 档；②空镜/转场丢给 cheap（万相 kf2v 720P ¥1.00/5s）；③成片只对 `40-review` 判定通过的镜头出 2K；④`est_cost_cny` 按 registry 单价算，`spent_cny > 0.8 × cap` 硬停；⑤**永远不要用 Seedance 1080P 跑全片**（¥149+/片）。
3. **人物一致性**：①先出一张角色定妆图（正面/侧面/半身），作为每个镜头的**参考图**（H3 的 ref 模式支持图片/视频/音频多模态参考，前 5 张图免费，超出 ¥0.20/张）；②提示词里锁死服装/发型/年龄三个锚点，`negative_prompt` 加「换脸、五官变形、服装变化」；③同一角色镜头集中在一台 run 里跑，别跨 run 复用——没有共享 seed 时跨批一致性会掉。

---

## 5. 安装指引

1. 打开技能页：`https://api.skillhub.cn/beatra-ai/beatra-ai-video-studio`（备选 `https://api.skillhub.cn/user_87b8e34f/minimax-h3-ai-video`，省钱槽 `https://api.skillhub.cn/indiv-skill/video-master`）。
2. 点右上角 **「安装」** 按钮 → GUI 自动装到当前 DSH workspace。
3. 安装后技能名 = 页面标题原名：
   - primary：**视频生成·文字生成视频与图生视频**（v1.4.0）
   - fallback：**AI视频生成·MiniMax H3**（v0.2.9）
   - cheap：**视频制作大师**（v1.0.1）
4. 三个技能 `labels.requires_api_key`：primary/fallback = `true`（需 Beatra 账号积分），cheap = `false`。**demo 阶段 `dry_run: true`，不填 key、只产出 `30-assets/commands.md`**。
5. 装完在会话里按技能名呼出（如「用视频生成·文字生成视频与图生视频 生成 S1-01」），确认能读到 `20-shots/scene-*.json` 的 `prompt_en`。

---

## 6. 数据附录 A：SkillHub 候选元数据（2026-12-15 15:41 实测）

| canonicalName | 名称（原文） | downloads | installs | stars | pricing_type | requires_api_key | version |
|---|---|---|---|---|---|---|---|
| `@beatra-ai/beatra-ai-video-studio` | 视频生成·文字生成视频与图生视频 | 487,097 | 0 | 36 | （空=未标价） | true | 1.4.0 |
| `@user_87b8e34f/minimax-h3-ai-video` | AI视频生成·MiniMax H3 | 762,345 | 0 | 36 | （空） | true | 0.2.9 |
| `@indiv-skill/video-master` | 视频制作大师 | 1,402 | 0 | 0 | （空） | false | 1.0.1 |
| `@user_87b8e34f/first-last-frame-video` | AI首尾帧视频生成 | 168,227 | 0 | 8 | （空） | true | 0.2.8 |
| `@beatra-ai/beatra` | 视频短视频图片音乐音频配音口播数字人全能创作 | 2,207,330 | 0 | 155 | （空） | true | 3.0.4 |
| `@clawhub_zhanghaonan777/seedance2-skill` | seedance2-skill | 56,406 | 2,080 | 23 | （空） | true | 1.0.1 |
| `@org-b6kzcl68/video-generation` | 文生视频与图生视频生成 | 60,713 | 0 | 0 | （空） | true | 1.0.0 |

> SkillHub 的 `labels` 只会出现 `pricing_type` 与 `requires_api_key` 两个键（无 price/单价字段）。上表 7 个短名单候选的 `pricing_type` **全部为空**——即「免费安装、未标运行价」，实际费用发生在技能背后的模型账号上。全库中确实有标 `paid`/`alipay` 的技能（如 `@org-16cjnhph/seedance` Seedance 分镜脚本器、`@guomeng/*` 系列），但它们均不在本次视频生成短名单内。→ 本报告对技能内部定价一律记为 **未公开**，改用底层模型公开牌价估算。

## 7. 数据附录 B：公开模型单价（官方牌价 → 5s 折算 CNY，2026-12-15 抓取）

| 模型 | 720P/768P·5s | 1080P/2K·5s | 备注 | 来源 |
|---|---|---|---|---|
| MiniMax-H3 | ¥2.50 | ¥4.00（2K） | ¥0.50/s；2K ¥0.80/s；支持 t2v/i2v/**fl2v**/ref | minimax 定价页 |
| MiniMax-H3-Highspeed | ¥2.00 | —（最高 768P） | ¥0.40/s；480P ¥0.26/s | 同上 |
| MiniMax-H3-Lite | ¥1.30 | — | ¥0.26/s；480P ¥0.16/s | 同上 |
| MiniMax-Hailuo-2.3-Fast | ¥1.13 | ¥1.93 | 768P 6s ¥1.35；1080P 6s ¥2.31 | 同上 |
| MiniMax-Hailuo-2.3 | ¥1.67 | ¥2.92 | 768P 6s ¥2.00；1080P 6s ¥3.50 | 同上 |
| Doubao-Seedance-2.5 | ¥7.56 | ¥18.71 | 16:9、输入不含视频 | 火山方舟 |
| Doubao-Seedance-2.5-flash | ¥4.97 | 不支持 | 480P ¥2.21 | 同上 |
| Doubao-Seedance-2.0 | ¥4.97 | ¥12.39 | 480P ¥2.31 | 同上 |
| Doubao-Seedance-2.0-fast | ¥4.00 | 不支持 | 480P ¥1.86 | 同上 |
| Doubao-Seedance-2.0-mini | ¥2.48 | 不支持 | 480P ¥1.16 | 同上 |
| 万相 happywan | ¥3.00 | ¥6.00 | ¥0.60/s；¥1.20/s，输入同价 | 阿里云百炼 |
| 万相 happywan-prime | ¥4.50 | ¥9.00 | 输出 0.90 / 1.80 元/s | 同上 |
| 万相 **wan2.2-kf2v-flash**（首尾帧） | **¥1.00** | ¥2.40 | 0.20 / 0.48 元/s | 同上 |
| 万相 wan2.6-i2v | ¥3.00 | ¥5.00 | 0.60 / 1.00 元/s | 同上 |
| 万相 happyhorse-1.1-t2v/i2v/r2v | ¥4.50 | ¥6.00 | 0.90 / 1.20 元/s，赠 10s 免费额度 | 同上 |
| 可灵 Kling 3.0（无原生音频） | ¥2.81 | ¥3.75 | $0.084 / $0.112 per s | kling 定价页 |
| 可灵 Kling 3.0（带原生音频） | ¥4.22 | ¥5.63 | $0.126 / $0.168 per s | 同上 |
| 可灵 Kling 3.0 Turbo | ¥3.75 | ¥4.69 | $0.112 / $0.14 per s | 同上 |
| Vidu | **未取得** | 未取得 | 官网定价页为 JS 渲染（仅 "Loading pricing plans..."） | vidu.cn |

> 换算口径：可灵官网报价为 USD（1 Unit = $0.14 牌价），按 **USD/CNY = 6.701737**（[open.er-api.com](https://open.er-api.com/v6/latest/USD)，2026-12-15 00:02 UTC）折算，**属估算**，汇率波动 ±2% 会带来同等误差。万相 / 海螺 / 火山均为人民币牌价，直接折算。

---

## 8. 不确定性与未公开项（务必看）

1. **Beatra 积分兑换率未公开**：primary/fallback 都按「Beatra 账号扣积分」结算，SkillHub 与技能描述均未给出 1 积分 = 多少元。registry 里的 ¥2.50 / ¥4.00 是**按 MiniMax 官方牌价反推的估算**，真实账单可能 ±30% 或更高。→ 首次真实调用后必须回填实测单价。
2. **技能内部 CLI / HTTP 端点未公开**：SkillHub 无技能详情 API（`/api/skills/{ns}/{slug}` 返回 405），技能 README 未随元数据下发。→ `endpoint_or_cli` 只能写 skillId + 安装后名称，真实调用命令需在首次接真实 API 时补。
3. **H3 没有 1080P 档**（768P → 2K 两档），所以 `final_1080p_per_5s_cny` 用 **2K 口径 ¥4.00** 代替；要真 1080P 请走 `Hailuo-2.3-Fast`（¥1.93/5s，更便宜）。
4. **H3-Highspeed / H3-Lite 是否能从这两个 skill 里显式指定，未验证**：模型档位由技能内部实现决定。若无法指定，草稿价就是 ¥2.50/5s（60s = ¥30，预算吃紧）。→ 这是本报告最大的落地风险。
5. **seedance2-skill 等含音频**：Seedance 部分档位自带音频（可作为 S3 的配音省一步），但价格翻倍，不建议。
6. **Vidu 单价缺失**：候选清单里的 Vidu 未能取到官方公开价，`video-master` 的 Vidu 通道成本未知，暂不纳入成本核算。
7. **可灵报价为海外 USD 牌价**，国内人民币套餐价可能更低；未做国内代理商比价。

## 9. 来源

| # | URL | 抓取时间 | 支撑的结论 |
|---|---|---|---|
| 1 | https://api.skillhub.cn/api/skills?slug=beatra-ai-video-studio | 2026-12-15 15:41 +08:00 | primary 的 downloads/stars/pricing_type/requires_api_key/version |
| 2 | https://api.skillhub.cn/api/skills?keyword=%E8%A7%86%E9%A2%91%E7%94%9F%E6%88%90&limit=20 | 2026-12-15 15:38 +08:00 | 候选池（14712 条命中，取样 238 条去重） |
| 3 | https://api.skillhub.cn/api/skills?category=design-media&limit=50&page=1 | 2026-12-15 15:39 +08:00 | 分类总数 22,658，确认视频类候选无标价 |
| 4 | https://platform.minimax.cn/docs/pricing/overview | 2026-12-15 15:37 +08:00 | H3 / H3-Highspeed / H3-Lite / Hailuo-2.3 全部单价 |
| 5 | https://docs.volcengine.com/docs/ark/model-pricing?lang=zh | 2026-12-15 15:38 +08:00 | Seedance 2.5 / 2.0 / fast / mini 单价（页面更新 2026.12.12） |
| 6 | https://help.aliyun.com/zh/model-studio/billing-for-model-studio | 2026-12-15 15:40 +08:00 | 万相 happywan / kf2v-flash / i2v / happyhorse 单价 |
| 7 | https://klingai.com/cn/dev/pricing | 2026-12-15 15:39 +08:00 | 可灵 3.0 / Turbo / Omni 单价（USD，1 Unit = $0.14） |
| 8 | https://open.er-api.com/v6/latest/USD | 2026-12-15 15:40 +08:00 | USD→CNY = 6.701737（可灵折算口径） |
| 9 | https://www.vidu.cn/pricing | 2026-12-15 15:41 +08:00 | Vidu 定价页 JS 渲染，未取得单价 |
