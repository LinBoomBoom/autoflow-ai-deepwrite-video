// =============================================================================
// workflows/repair.workflow.js
// -----------------------------------------------------------------------------
// 定向修复工作流（S4 review=revise 之后的最小回灌）：DSH `workflow` 工具的脚本正文。
// 不要 `node` 直接运行；语法检查：node scripts/check-workflow.mjs
//
// 设计目标（对应 references/pipeline.md §7 失败定向重跑）：
//   1) 只改根因（剧本人物锚点）→ 2) 只重出 regen_shots → 3) 只重跑 S4 三维 → 4) 过门禁才发布
//   5) 收尾必须真实执行 validate-run.mjs 并回传退出码，禁止自报 PASS
//
// args 约定：args = { root, assetRoot, runId, fixes, anchor, dryRun }
//   runId   string  必填，例如 "20261215-1540-night-store"
//   fixes   string[] 必填，要重出的 shotId，例如 ["S1-01","S3-02","S3-04","S3-05"]
//   anchor  string  可选，人物/服装/年龄唯一锚点（写进剧本与所有镜头提示词）
//   dryRun  boolean 可选，默认 true
//   root      string  可选，项目根（runs/ 所在目录），默认 '.'（当前工作目录）
//   assetRoot string  可选，技能包根（references/ roles/ config/ scripts/ 所在目录），默认 = root
// =============================================================================

const cfg = args && typeof args === 'object' ? args : {};
const ROOT = String(cfg.root || '.').replace(/\\/g, '/').replace(/\/+$/, '');
const ASSETS = String(cfg.assetRoot || ROOT).replace(/\\/g, '/').replace(/\/+$/, '');
const RUN_ID = String(cfg.runId || '').trim();
if (!RUN_ID) throw new Error('repair.workflow.js 需要 args.runId');
const RUN = `${ROOT}/runs/${RUN_ID}`;
const FIXES = (Array.isArray(cfg.fixes) ? cfg.fixes : []).map(String).filter(Boolean);
if (FIXES.length === 0) throw new Error('repair.workflow.js 需要 args.fixes（regen_shots 列表）');
const ANCHOR = String(
  cfg.anchor ||
    '阿哲：25 岁，黑色短发，深蓝色长袖工装，袖口挽起，左胸工牌；客人：约 50 岁，灰白短发，深灰色旧夹克，右肩背包。全片同一夜不得改动。',
);
const DRY = cfg.dryRun !== false;
const CONTRACT = `${ASSETS}/references/contract.md`;
const ROLES = `${ASSETS}/roles`;

const stages = [];
const log2 = (id, status, detail) => {
  const entry = { id, status, detail: String(detail ?? '').slice(0, 300) };
  const old = stages.find((s) => s.id === id);
  if (old) Object.assign(old, entry);
  else stages.push(entry);
};

const DISCIPLINE = [
  '【纪律】',
  '1. 只写本任务指定路径；roles/、references/、config/、briefs/、其它镜头文件一律只读。',
  '2. 不虚报：dry_run=true 禁止调用付费 API，不得把 mock 写成已生成 mp4。',
  '3. JSON 必须 UTF-8 合法，字段名与 ' + CONTRACT + ' §4 完全一致，不得增删字段。',
  '4. 中文写作，只写能拍到/听到的内容，无心理描写、无好莱坞格式、无 docx、无双语台词。',
  '5. 完成后 1-3 句汇报：写了哪些绝对路径 + 关键数字。',
].join('\n');

// ---------------------------------------------------------------------------
// R1 剧本锚点修复（唯一串行段）
// ---------------------------------------------------------------------------
phase('R1_script_fix');
const r1 = await agent(
  [
    `【身份】你是 repair 流程的 screenwriter（剧本修复）。`,
    `【工作区】${ROOT}`,
    `【本次 run】${RUN}`,
    `【任务】读取 ${RUN}/10-script.json、${RUN}/10-script.md、${RUN}/40-review/summary.md 与 ${RUN}/40-review/review.json 的 blocking。`,
    `根因：主角年龄/服装锚点全片两套（S1/S2 与 S3 不一致），且 S1-01 前 3 秒空镜无钩子。`,
    `【唯一锚点（必须逐字采用）】${ANCHOR}`,
    `要做的事：`,
    `1) 修改 ${RUN}/10-script.json：在 characters[].age/appearance 或 screenwriter_notes 中写入锚点；把与锚点冲突的年龄/服装描述改掉；S1 的第一场 beats 增加「3 秒内出现人物或声音钩子」。`,
    `2) 修改 ${RUN}/10-script.md：人物行、场景描述与之一致；删除「38 岁」「约 60 岁」等冲突表述。`,
    `3) 不得改变场景数、场景 id、总时长（54s±1s）与故事走向。`,
    DISCIPLINE,
  ].join('\n'),
  {
    label: 'R1 剧本/锚点修复',
    phase: 'R1_script_fix',
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['fixed', 'anchor_applied', 'scenes'],
      properties: {
        fixed: { type: 'boolean' },
        anchor_applied: { type: 'string' },
        scenes: { type: 'number' },
        notes: { type: 'string' },
      },
    },
  },
);
log2('R1_script_fix', r1 && r1.fixed ? 'done' : 'failed', r1 && r1.notes ? r1.notes : '');
if (!r1 || r1.fixed !== true) throw new Error('R1 剧本锚点修复失败，终止 repair');

// ---------------------------------------------------------------------------
// R2 只重出 regen_shots（并行，一镜一文件）
// ---------------------------------------------------------------------------
phase('R2_regen_shots');
const regen = await parallel(
  FIXES.map((shotId) => async () => {
    const sceneId = shotId.split('-')[0];
    return agent(
      [
        `【身份】你是 repair 流程的 asset-director（素材/提示词重出）。只处理镜头 ${shotId}。`,
        `【工作区】${ROOT}`,
        `【输入】${RUN}/20-shots/scene-${sceneId}.json（找 shot_id=${shotId}）、${RUN}/30-assets/shot-${shotId}.json（旧版）、${RUN}/40-review/summary.md（该镜问题）、${ASSETS}/config/skills-registry.json（定价/模型）、${ROLES}/asset-director.md`,
        `【唯一锚点（逐字写进 prompt）】${ANCHOR}`,
        `【任务】`,
        `1) 重写该镜的 prompt_zh / prompt_en / negative_prompt / first_frame.prompt：人物年龄服装严格用锚点；negative_prompt 加「换脸、年龄不符、服装变化、五官变形」。`,
        `2) 若 ${shotId} 是场景首镜或已被 qc 判「无钩子」，把该镜改成有钩子的构图（人物入画/动作/声音先行），并设 first_frame.required=true。`,
        `3) 覆写 ${RUN}/30-assets/shot-${shotId}.json：status 保持 "mock"（dry_run=${DRY}），cost_cny=0，attempts=旧值+1，保留 shot_id/model/resolution/output_path 字段，写入 prompt_used 与可执行 command。`,
        `4) 不改 ${RUN}/20-shots/ 下的原分镜（剧本锚点已由 R1 统一）。`,
        DISCIPLINE,
      ].join('\n'),
      {
        label: `R2 重出/${shotId}`,
        phase: 'R2_regen_shots',
        schema: {
          type: 'object',
          additionalProperties: false,
          required: ['shot_id', 'status', 'attempts'],
          properties: {
            shot_id: { type: 'string' },
            status: { type: 'string', enum: ['mock', 'ok', 'failed'] },
            attempts: { type: 'number' },
            note: { type: 'string' },
          },
        },
      },
    );
  }),
);
log2(
  'R2_regen_shots',
  regen.filter(Boolean).length === FIXES.length ? 'done' : 'failed',
  `${regen.filter(Boolean).length}/${FIXES.length} 镜重出`,
);

// ---------------------------------------------------------------------------
// R3 manifest / commands 汇总（单点写，避免并发写冲突）
// ---------------------------------------------------------------------------
phase('R3_merge');
const r3 = await agent(
  [
    `【身份】你是 repair 流程的 asset-sum（素材汇总）。`,
    `【输入】${RUN}/30-assets/shot-*.json（共 14 个分片，其中 ${FIXES.join('、')} 已重出）、${RUN}/30-assets/manifest.json（旧版）、${ASSETS}/config/skills-registry.json`,
    `【任务】`,
    `1) 用 node 或手工合并：以 shot-*.json 为准重写 ${RUN}/30-assets/manifest.json（shots 顺序与 20-shots.json 的 shot_id 顺序一致；total_cost_cny=Σ cost_cny=0；dry_run=true）。`,
    `2) 重写 ${RUN}/30-assets/commands.md：逐镜给出真实可执行的生成命令（主选 @beatra-ai/beatra-ai-video-studio，首尾帧镜头用 fl2v），并标注「dry_run：未执行，仅命令」。`,
    `3) 校验：manifest 镜数 = 14，shot_id 无重复，status 全为 mock。`,
    DISCIPLINE,
  ].join('\n'),
  {
    label: 'R3 素材汇总',
    phase: 'R3_merge',
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['shots', 'total_cost_cny', 'all_mock'],
      properties: {
        shots: { type: 'number' },
        total_cost_cny: { type: 'number' },
        all_mock: { type: 'boolean' },
      },
    },
  },
);
log2('R3_merge', r3 && r3.all_mock ? 'done' : 'failed', r3 ? `${r3.shots} 镜 / ¥${r3.total_cost_cny}` : '汇总失败');

// ---------------------------------------------------------------------------
// R4 三维复审（并行 3）+ 汇总 1
// ---------------------------------------------------------------------------
phase('R4_review');
const DIMS = ['story', 'visual', 'platform'];
const reports = await parallel(
  DIMS.map((dim) => async () =>
    agent(
      [
        `【身份】你是 repair 流程的 qc-${dim}（内容自检·${dim} 维度）。`,
        `【输入】${RUN}/10-script.json、${RUN}/20-shots.json、${RUN}/30-assets/manifest.json、${RUN}/40-review/summary.md（上一轮问题）、${ROLES}/qc-reviewer.md（评分表与规则）`,
        `【唯一锚点】${ANCHOR}`,
        `【任务】复审全片 14 镜，重点核 ${FIXES.join('、')} 是否已修好、人物锚点是否全片一致、S1-01 前 3 秒是否有钩子。`,
        `【dry_run 评分口径】本次 dry_run=true，没有真实 mp4：只评看得见的工件（分镜提示词、人物锚点一致性、首尾帧设计、时长、平台合规），不得以「没有真实视频」为由扣分；确实无法判断的项标 low 并在 issue 里写「待真实生成后复核」。`,
        `输出 40-review/${dim}.md（Markdown，含分数与逐条 issue），并结构化返回。`,
        `评分严格按 ${ROLES}/qc-reviewer.md 的评分表，不许放水；无把握就按低分并给可执行 fix。`,
        DISCIPLINE,
      ].join('\n'),
      {
        label: `R4 复审/${dim}`,
        phase: 'R4_review',
        schema: {
          type: 'object',
          additionalProperties: false,
          required: ['dimension', 'score', 'blocking', 'issues'],
          properties: {
            dimension: { type: 'string', enum: ['story', 'visual', 'platform'] },
            score: { type: 'number' },
            blocking: { type: 'array', items: { type: 'string' } },
            issues: {
              type: 'array',
              items: {
                type: 'object',
                additionalProperties: true,
                required: ['severity', 'issue', 'fix'],
                properties: { shot_id: { type: 'string' }, severity: { type: 'string' }, issue: { type: 'string' }, fix: { type: 'string' } },
              },
            },
          },
        },
      },
    ),
  ),
);

const okReports = reports.filter(Boolean);
const scoreOf = (dim) => {
  const r = okReports.find((x) => x && x.dimension === dim);
  return r ? Number(r.score) : 0;
};
const scores = { story: scoreOf('story'), visual: scoreOf('visual'), compliance: scoreOf('platform'), publish_ready: scoreOf('platform') };
const allIssues = okReports.flatMap((r) => (Array.isArray(r.issues) ? r.issues : []));
const highIssues = allIssues.filter((i) => i && i.severity === 'high');
const blocking = okReports.flatMap((r) => (Array.isArray(r.blocking) ? r.blocking : []));
const tooLow = Object.entries(scores).filter(([, v]) => Number(v) < 6).map(([k]) => `scores.${k}=${scores[k]} < 6`);
const verdict = highIssues.length > 0 || blocking.length > 0 || tooLow.length > 0 ? 'revise' : 'pass';

const review = {
  verdict,
  scores,
  blocking: [].concat(blocking, tooLow),
  issues: allIssues,
  regen_shots: verdict === 'pass' ? [] : FIXES,
  round: 3,
  reviewer_reports: okReports.map((r) => `40-review/${r.dimension}.md`),
};
const reviewJson = JSON.stringify(review);
const agg = await agent(
  [
    `【身份】你是 repair 流程的 qc-aggregator。只做机械合并，不得自创分数或改 verdict。`,
    `【任务】把下面这份 review 对象原样写入 ${RUN}/40-review/review.json（UTF-8，合法 JSON，字段名不变），并写 ${RUN}/40-review/summary.md（300 字内：verdict、四分数、blocking 摘要、下一步）。`,
    `【review 对象（原样写入）】${reviewJson}`,
    `【纪律】不许改 verdict；写完后用 node -e 读取并打印 verdict 自检。`,
  ].join('\n'),
  {
    label: 'R4 复审汇总',
    phase: 'R4_review',
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['written', 'verdict'],
      properties: { written: { type: 'boolean' }, verdict: { type: 'string', enum: ['pass', 'revise'] }, path: { type: 'string' } },
    },
  },
);
log2('R4_review', agg && agg.written ? (verdict === 'pass' ? 'done' : 'failed') : 'failed', `verdict=${verdict} / story=${scores.story} visual=${scores.visual} compliance=${scores.compliance}`);

// ---------------------------------------------------------------------------
// R5 发布（仅 verdict=pass）
// ---------------------------------------------------------------------------
let publishOk = false;
if (verdict === 'pass') {
  phase('R5_publish');
  const pub = await agent(
    [
      `【身份】你是 repair 流程的 publisher（发行）。`,
      `【输入】${RUN}/00-brief.json、${RUN}/10-script.json、${RUN}/40-review/review.json、${RUN}/20-shots.json、${ROLES}/publisher.md`,
      `【任务】写 ${RUN}/50-publish/publish.json 与 publish.md：平台 douyin、9:16、时长 55s、标题 3 条候选（每条 ≤20 字）、80 字内发布文案、5 个话题、封面（提示词+大字）、最佳发布时间、发布前 checklist 全部 ok:true、status="ready"。`,
      `所有数字必须与工件一致（时长 55s、镜数 14）。`,
      DISCIPLINE,
    ].join('\n'),
    {
      label: 'R5 发布/publisher',
      phase: 'R5_publish',
      schema: {
        type: 'object',
        additionalProperties: false,
        required: ['status', 'checklist_ok', 'title_options'],
        properties: { status: { type: 'string' }, checklist_ok: { type: 'boolean' }, title_options: { type: 'array', items: { type: 'string' } } },
      },
    },
  );
  publishOk = !!(pub && pub.status === 'ready' && pub.checklist_ok === true);
  log2('R5_publish', publishOk ? 'done' : 'failed', pub ? `标题候选 ${pub.title_options.length} 条` : '发布失败');
} else {
  log2('R5_publish', 'skipped', '复审未通过，不发布');
}

// ---------------------------------------------------------------------------
// R6 收尾：更新 run.json / 99-summary.json，并真实执行 validate-run.mjs
// ---------------------------------------------------------------------------
phase('R6_finalize');
const fin = await agent(
  [
    `【身份】你是 repair 流程的 producer（收尾）。`,
    `【输入】${RUN}/run.json、${RUN}/40-review/review.json、${RUN}/99-summary.json、${RUN}/50-publish/publish.json（可能不存在）`,
    `【最终判定】review.verdict=${verdict}；publish_ok=${publishOk}`,
    `【任务】`,
    `1) 更新 ${RUN}/run.json：S4_review.status="${verdict === 'pass' ? 'done' : 'failed'}"、gate.G4_review="${verdict}"；S5_publish.status="${publishOk ? 'done' : 'skipped'}"、gate.G5_publish="${publishOk ? 'pass' : 'blocked'}"；写 finished_at（ISO）。`,
    `2) 重写 ${RUN}/99-summary.json：ok=${verdict === 'pass' && publishOk}、verdict、stages、gate、budget、counts、review、artifacts、known_limits。`,
    `3) 真实执行：node "${ASSETS}/scripts/validate-run.mjs" ${RUN}（在 ${ROOT} 下运行），把退出码与最后 5 行输出带回。`,
    `【纪律】不许伪造 validate 结果；退出码不是 0 就如实报。`,
    DISCIPLINE,
  ].join('\n'),
  {
    label: 'R6 收尾/producer',
    phase: 'R6_finalize',
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['validate_exit', 'ok'],
      properties: { validate_exit: { type: 'number' }, ok: { type: 'boolean' }, validate_tail: { type: 'string' } },
    },
  },
);
log2('R6_finalize', fin && fin.ok ? 'done' : 'failed', fin ? `validate_exit=${fin.validate_exit}` : '收尾失败');

return {
  mode: 'repair',
  runId: RUN_ID,
  fixes: FIXES,
  anchor: ANCHOR,
  stages,
  scores,
  verdict,
  publish: publishOk,
  validate_exit: fin ? fin.validate_exit : null,
  ok: !!(fin && fin.ok && fin.validate_exit === 0),
};
