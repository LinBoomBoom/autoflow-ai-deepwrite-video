// =============================================================================
// workflows/resume-review.workflow.js
// 断点续跑：从 S6 自检继续，跑到 S7 双平台发布 + 收尾校验（DSH workflow 脚本正文）。
// 场景：流水线在 S6 判 revise 后停下（S7 skipped），人/Agent 修完内容缺陷后，
//       不必重跑 G0–S5，只重跑「三维自检 → 双平台发布 → 收尾」。
//
// args: { runId, dryRun, root, assetRoot }
// =============================================================================

const cfg = args && typeof args === 'object' ? args : {}
const ROOT = String(cfg.root || '.').replace(/\\/g, '/').replace(/\/+$/, '')
const ASSETS = String(cfg.assetRoot || ROOT).replace(/\\/g, '/').replace(/\/+$/, '')
const RUN_ID = String(cfg.runId || '').trim()
if (!RUN_ID) throw new Error('resume-review 需要 args.runId')
const RUN = `${ROOT}/runs/${RUN_ID}`
const DRY = cfg.dryRun !== false
const PLATFORMS = `${ASSETS}/config/platforms.json`
const REGISTRY = `${ASSETS}/config/skills-registry.json`

const stages = []
const push = (id, status, detail) => {
  const item = { id, status, detail: String(detail || '').slice(0, 300) }
  const old = stages.find((s) => s.id === id)
  if (old) Object.assign(old, item); else stages.push(item)
}

const DISC = [
  '【纪律】',
  `1. 只写 ${RUN} 下你负责的文件；其它目录只读；不得改 15-bible/20-shots/30-assets/35-* 的既有内容（除非任务明确要求）。`,
  '2. 不虚报：dry_run 禁止调用付费 API；不得把 mock 写成已生成；发布包只代表「待人工上传」。',
  '3. JSON 必须 UTF-8 合法；中文输出；字段名以 references/contract.md 与 config/platforms.json 为准。',
].join('\n')

phase('R1_review')
const dims = ['story', 'visual', 'platform']
const reports = await parallel(dims.map((dim) => async () =>
  agent([
    `【身份】你是 resume-review 的复核审查员：${dim} 维度。`,
    `【run】${RUN}（v2 八阶段；S3-05 的内容缺陷已修复，请复核是否真的修好，不要放水也不要重复上一轮已关闭的问题）。`,
    `【输入】${RUN}/10-script.json、${RUN}/20-shots.json、${RUN}/15-bible/bible.json、${RUN}/15-bible/anchors.md、${RUN}/30-assets/manifest.json、${RUN}/35-edit/edl.json、${RUN}/35-master/master.json、${RUN}/40-review/review.json（上一轮 blocking 与 regen_shots）`,
    `【任务】复核全片 15 镜；${dim === 'visual' ? '必须核对每个镜头的 refs 与 bible 锚点一致、道具数量与状态（尤其 S3-05 的「唯一一串萝卜」与旧纸杯去向）。' : dim === 'platform' ? '按抖音+红果两套规格打分（时长、画幅、字幕、封面、剧集信息）。' : '核对因果链、反转落点、台词可拍性。'}`,
    `【输出】${RUN}/40-review/${dim}.md（Markdown），并结构化返回。dry_run 无真实画面：只评分镜/提示词/命令/一致性，不得以「没有真实视频」扣分。`,
    DISC,
  ].join('\n'), {
    label: `R1 复核/${dim}`,
    phase: 'R1_review',
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['dimension', 'score', 'blocking', 'issues'],
      properties: {
        dimension: { type: 'string', enum: ['story', 'visual', 'platform'] },
        score: { type: 'number' },
        bible_anchors_checked: { type: 'boolean' },
        blocking: { type: 'array', items: { type: 'string' } },
        issues: { type: 'array', items: { type: 'object', additionalProperties: true, required: ['severity', 'issue'], properties: { shot_id: { type: 'string' }, severity: { type: 'string' }, issue: { type: 'string' }, fix: { type: 'string' } } } },
      },
    },
  })))

const okReports = reports.filter(Boolean)
const scoreOf = (dim) => {
  const r = okReports.find((x) => x && x.dimension === dim)
  return r ? Number(r.score) : 0
}
const scores = { story: scoreOf('story'), visual: scoreOf('visual'), compliance: scoreOf('platform'), publish_ready: scoreOf('platform') }
const issues = okReports.flatMap((r) => (Array.isArray(r.issues) ? r.issues : []))
const high = issues.filter((i) => i && i.severity === 'high')
const blocking = okReports.flatMap((r) => (Array.isArray(r.blocking) ? r.blocking : []))
const low = Object.entries(scores).filter(([, v]) => Number(v) < 6).map(([k]) => `scores.${k}=${scores[k]} < 6`)
const verdict = high.length > 0 || blocking.length > 0 || low.length > 0 ? 'revise' : 'pass'
const visualReport = okReports.find((r) => r && r.dimension === 'visual')
const bibleAnchorsChecked = !!(visualReport && visualReport.bible_anchors_checked === true)
const review = { verdict, scores, bible_anchors_checked: bibleAnchorsChecked, blocking: [].concat(blocking, low), issues, regen_shots: verdict === 'pass' ? [] : [], round: 3, reviewer_reports: okReports.map((r) => `40-review/${r.dimension}.md`) }

const agg = await agent([
  `【身份】resume-review 的汇总员。只做机械合并，不得改 verdict。`,
  `【任务】把下面对象原样写入 ${RUN}/40-review/review.json（合法 JSON），并写 ${RUN}/40-review/summary.md（verdict、四分数、仍存在的 blocking 摘要、下一步）。`,
  `【review 对象】${JSON.stringify(review)}`,
  `【纪律】不许改 verdict；写完用 node -e 读回打印 verdict。`,
].join('\n'), {
  label: 'R1 复核汇总',
  phase: 'R1_review',
  schema: { type: 'object', additionalProperties: false, required: ['written', 'verdict'], properties: { written: { type: 'boolean' }, verdict: { type: 'string', enum: ['pass', 'revise'] } } },
})
push('S6_review', verdict === 'pass' ? 'done' : 'failed', `复核 verdict=${verdict} / story=${scores.story} visual=${scores.visual} compliance=${scores.compliance} publish_ready=${scores.publish_ready}`)

let publishOk = false
if (verdict === 'pass') {
  phase('R2_publish')
  const platformList = ['douyin', 'hongguo']
  const results = await parallel(platformList.map((platformId) => async () =>
    agent([
      `【身份】resume-review 的 publisher：${platformId === 'douyin' ? '抖音' : '红果短剧'}。`,
      `【run】${RUN}；【平台规格】${PLATFORMS}（唯一来源，字段以它为准）`,
      `【输入】${RUN}/00-brief.json、${RUN}/10-script.json、${RUN}/40-review/review.json、${RUN}/35-master/master.json、${RUN}/35-edit/edl.json`,
      `【输出】${RUN}/50-publish/${platformId}.json（required_fields 与 checklist 按 platforms.json；缺一项就不许标 ready）`,
      `红果：必须含 drama{name,total_episodes,episode_index,episode_title,synopsis,cover,cast,genres} 与 episode；抖音：标题 3 选（≤20 字）、文案 ≤80 字、话题 3–5、封面提示词+大字。`,
      `【纪律】不得声称为「已上传/已发布」；status 只能 ready/blocked；checklist 逐项真实判断。`,
      DISC,
    ].join('\n'), {
      label: `R2 发布/${platformId}`,
      phase: 'R2_publish',
      schema: { type: 'object', additionalProperties: false, required: ['platform', 'status', 'checklist_ok'], properties: { platform: { type: 'string' }, status: { type: 'string' }, checklist_ok: { type: 'boolean' }, title_options: { type: 'array', items: { type: 'string' } } } },
    })))
  const map = {}
  platformList.forEach((id, i) => { map[id] = results[i] })
  publishOk = platformList.every((id) => map[id] && map[id].status === 'ready' && map[id].checklist_ok === true)
  const publishMd = await agent([
    `【身份】resume-review 的发布清单整理员。`,
    `【输入】${RUN}/50-publish/douyin.json、${RUN}/50-publish/hongguo.json、${RUN}/35-master/master.json`,
    `【任务】写 ${RUN}/50-publish/publish.md：两平台并列表（标题/文案/话题/封面/剧集信息/时长/checklist 状态）+ 人工上传步骤 + 「上传永远人工」声明。`,
    DISC,
  ].join('\n'), { label: 'R2 发布清单', phase: 'R2_publish', schema: { type: 'object', additionalProperties: false, required: ['written'], properties: { written: { type: 'boolean' } } } })
  push('S7_publish', publishOk ? 'done' : 'failed', publishOk ? '抖音 + 红果双平台发布包就绪' : '平台包未全部 ready')
} else {
  push('S7_publish', 'skipped', '复核未通过，不发布')
}

phase('R3_finalize')
const fin = await agent([
  `【身份】resume-review 的收尾制片。`,
  `【run】${RUN}；【最终判定】verdict=${verdict}；publish_ok=${publishOk}；【dry_run】${DRY}`,
  `【任务】`,
  `1) 更新 ${RUN}/run.json：pipeline_version 保持 "2.0"；S6_review.status="${verdict === 'pass' ? 'done' : 'failed'}"、gate.G6_review="${verdict}"；S7_publish.status="${publishOk ? 'done' : 'skipped'}"、gate.G7_publish="${publishOk ? 'pass' : 'blocked'}"；finished_at 用 UTC ISO。`,
  `2) 更新 ${RUN}/99-summary.json：ok=${verdict === 'pass' && publishOk}、verdict、stages、gate、review、publish、known_limits（注明这是 S6 起断点续跑）。`,
  `3) 真实执行 node ${ASSETS}/scripts/validate-run.mjs ${RUN}，带回退出码与最后 5 行。`,
  `【纪律】不许伪造 validate 结果。`,
  DISC,
].join('\n'), { label: 'R3 收尾/producer', phase: 'R3_finalize', schema: { type: 'object', additionalProperties: false, required: ['validate_exit', 'ok'], properties: { validate_exit: { type: 'number' }, ok: { type: 'boolean' }, validate_tail: { type: 'string' } } } })
push('finalize', fin && fin.validate_exit === 0 ? 'done' : 'failed', fin ? `validate_exit=${fin.validate_exit}` : '收尾失败')

return { mode: 'resume-review', runId: RUN_ID, stages, verdict, scores, publish: publishOk, validate_exit: fin ? fin.validate_exit : null, ok: !!(fin && fin.ok && fin.validate_exit === 0) }
