// =============================================================================
// workflows/repair2.workflow.js
// -----------------------------------------------------------------------------
// 定向修复 v2（修复 repair v1 的设计缺口）：DSH `workflow` 工具脚本正文。
// v1 的缺口：R2 不许改 20-shots/，导致「分镜层」与「出片层」两套锚点并存；
// commands.md 首帧读 20-shots.json → 修复不生效。
// v2 顺序：分镜层归位 → 出片层对齐 → manifest/commands 重生成 → 复审验证 → 发布 → 收尾。
//
// args: { root, assetRoot, runId, dryRun }
//   runId  必填
//   dryRun 默认 true
//   root      可选，项目根（runs/ 所在目录），默认 '.'（当前工作目录）
//   assetRoot 可选，技能包根（references/ roles/ config/ scripts/ 所在目录），默认 = root
// =============================================================================

const cfg = args && typeof args === 'object' ? args : {};
const ROOT = String(cfg.root || '.').replace(/\\/g, '/').replace(/\/+$/, '');
const ASSETS = String(cfg.assetRoot || ROOT).replace(/\\/g, '/').replace(/\/+$/, '');
const RUN_ID = String(cfg.runId || '').trim();
if (!RUN_ID) throw new Error('repair2.workflow.js 需要 args.runId');
const RUN = `${ROOT}/runs/${RUN_ID}`;
const DRY = cfg.dryRun !== false;
const CONTRACT = `${ASSETS}/references/contract.md`;
const ROLES = `${ASSETS}/roles`;

const ANCHOR =
  '阿哲：25 岁，黑色短发，深蓝色长袖工装，袖口挽起，左胸工牌；客人：约 47–50 岁，灰白短发，深灰色旧夹克，右肩背包。全片同一夜不得改动。';
const PROP = '道具连续性：全片只有一串白萝卜，开场它必须还在锅里；S1-04 才被插进纸杯；S1-01 的纸杯必须是空的。';

const stages = [];
const rec = (id, status, detail) => {
  const e = { id, status, detail: String(detail ?? '').slice(0, 300) };
  const old = stages.find((s) => s.id === id);
  if (old) Object.assign(old, e);
  else stages.push(e);
};

const DISCIPLINE = [
  '【纪律】',
  `1. 只写本任务指定路径；roles/、references/、config/、briefs/、其它镜头文件一律只读。唯一契约：${CONTRACT} §4。`,
  '2. 不虚报：dry_run=true 禁止调用付费 API，不得把 mock 写成已生成 mp4。',
  '3. JSON 必须 UTF-8 合法，字段名与契约 §4 完全一致；改完必须用 node -e 读回自检并打印关键字段。',
  '4. 中文写作，只写能拍到/听到的内容；不输出好莱坞格式、不去 docx、不写双语台词。',
].join('\n');

// ---------------------------------------------------------------------------
// R1 分镜层归位（S1/S3 的 scene 文件 + merge 成 20-shots.json）
// ---------------------------------------------------------------------------
phase('R1_storyboard_fix');
const r1 = await agent(
  [
    `【身份】你是 repair2 的 storyboard（分镜修复）。这是本次修复的关键一步：**分镜层必须与出片层同源**。`,
    `【工作区】${ROOT}｜run：${RUN}`,
    `【先读】${RUN}/40-review/review.json 的 blocking 全量、${RUN}/10-script.json、${RUN}/20-shots/scene-S1.json、${RUN}/20-shots/scene-S3.json、${RUN}/30-assets/manifest.json（看资产层已修成什么样）、${RUN}/30-assets/shot-S1-01.json 与 shot-S3-0*.json。`,
    `【唯一锚点（逐字）】${ANCHOR}`,
    `【道具约束】${PROP}`,
    `【要做的事（只改分镜层）】`,
    `1) 改 ${RUN}/20-shots/scene-S3.json：S3-02 / S3-03 / S3-04 / S3-05 四镜的 prompt_zh、prompt_en、negative_prompt、first_frame.prompt、last_frame.prompt 全部按锚点逐字重写；S3-04 合影改为「25 岁阿哲 + 约 47–50 岁客人」，删除所有「38 岁」「约 60 岁」；S3-03 是此前唯一漏改的镜头，必须补全。`,
    `2) 改 ${RUN}/20-shots/scene-S1.json：S1-01 对齐资产层——shot_size 改「中景」、duration_sec 改 4、prompt_zh/prompt_en 换成「阿哲把空纸杯放到冷白台面 → 抬眼看向玻璃门 → 门外雨棚下有个衣料全干的人没有推门」、first_frame.required=true 并补首帧提示词、model_hint 按 registry 定价选 cheap/primary 合理值；其它镜头保持不动（可只做道具措辞校准）。`,
    `3) 跑 node "${ASSETS}/scripts/merge-shots.mjs" ${RUN}（或等价命令），重新生成 ${RUN}/20-shots.json，确保它是 scene 文件的真实合并结果（镜头数 14、总时长与 scene 一致）。`,
    `4) 不要改 30-assets/ 与 10-script（资产层由 R2 负责）。`,
    DISCIPLINE,
  ].join('\n'),
  {
    label: 'R1 分镜层归位',
    phase: 'R1_storyboard_fix',
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['shots', 'total_duration_sec', 'merged'],
      properties: {
        shots: { type: 'number' },
        total_duration_sec: { type: 'number' },
        merged: { type: 'boolean' },
        notes: { type: 'string' },
      },
    },
  },
);
rec('R1_storyboard_fix', r1 && r1.merged ? 'done' : 'failed', r1 ? `${r1.shots} 镜 / ${r1.total_duration_sec}s` : '分镜修复失败');

// ---------------------------------------------------------------------------
// R2 出片层对齐 + manifest/commands 重生成（2 个 agent 串行，避免同文件竞争）
// ---------------------------------------------------------------------------
phase('R2_assets_align');
const r2a = await agent(
  [
    `【身份】你是 repair2 的 asset-director（出片层修复）。`,
    `【工作区】${ROOT}｜run：${RUN}`,
    `【先读】${RUN}/20-shots.json（R1 已归位）、${RUN}/30-assets/shot-S3-03.json、shot-S1-01.json、${RUN}/40-review/review.json 的 high issues、${ASSETS}/config/skills-registry.json。`,
    `【锚点】${ANCHOR}`,
    `【道具约束】${PROP}`,
    `【任务】`,
    `1) 重写 ${RUN}/30-assets/shot-S3-03.json：prompt_used 中英文都换成 25 岁锚点；status 保持 mock、cost 0、attempts+1；command 与 20-shots.json 对齐。`,
    `2) 重写 ${RUN}/30-assets/shot-S1-01.json：duration 4s、纸杯为空、萝卜仍在锅里（道具约束）、门外干衣人钩子，first_frame 有提示词；status mock、cost 0、attempts+1。`,
    `3) 其余 12 个 shot-*.json 不改。`,
    DISCIPLINE,
  ].join('\n'),
  { label: 'R2a 出片层修复', phase: 'R2_assets_align', schema: { type: 'object', additionalProperties: false, required: ['fixed'], properties: { fixed: { type: 'number' }, notes: { type: 'string' } } } },
);

const r2b = await agent(
  [
    `【身份】你是 repair2 的 asset-sum（素材汇总 + 命令重生成）。`,
    `【工作区】${ROOT}｜run：${RUN}`,
    `【输入】${RUN}/20-shots.json（权威分镜）、${RUN}/30-assets/shot-*.json（14 个分片，刚由 R2a 对齐过两个）、${ASSETS}/config/skills-registry.json、${ASSETS}/references/contract.md §4.4。`,
    `【任务】`,
    `1) 重写 ${RUN}/30-assets/manifest.json：14 镜，shots 顺序与 20-shots.json 一致；status 全 mock；total_cost_cny=0；每镜 prompt_used 必须与 shot-<id>.json 一致。`,
    `2) 重写 ${RUN}/30-assets/commands.md：逐镜一条真实可执行的生成命令（模型/分辨率/时长/首帧/尾帧/输出路径/预估成本），内容不得比上一版缩水——每镜至少包含：镜号、模型档、时长、首帧图来源、尾帧图来源、生成命令、输出路径、验收点。`,
    `3) 自检并打印：镜数、total_cost、每条命令是否含输出路径。`,
    DISCIPLINE,
  ].join('\n'),
  { label: 'R2b 汇总/命令重生成', phase: 'R2_assets_align', schema: { type: 'object', additionalProperties: false, required: ['shots', 'total_cost_cny', 'all_mock'], properties: { shots: { type: 'number' }, total_cost_cny: { type: 'number' }, all_mock: { type: 'boolean' }, commands_bytes: { type: 'number' } } } },
);
rec('R2_assets_align', r2b && r2b.all_mock ? 'done' : 'failed', r2b ? `${r2b.shots} 镜 / ¥${r2b.total_cost_cny} / commands ${r2b.commands_bytes || 0}B` : '汇总失败');

// ---------------------------------------------------------------------------
// R3 复审验证（3 并行）：只验证上轮 blocking 是否关闭，新问题照实报
// ---------------------------------------------------------------------------
phase('R3_review');
const DIMS = ['story', 'visual', 'platform'];
const reports = await parallel(
  DIMS.map((dim) => async () =>
    agent(
      [
        `【身份】你是 repair2 的 qc-${dim}（复审验证轮）。`,
        `【输入】${RUN}/40-review/review.json（上一轮 blocking 全量）、${RUN}/10-script.json、${RUN}/20-shots.json、${RUN}/30-assets/manifest.json、${RUN}/30-assets/commands.md、${ROLES}/qc-reviewer.md。`,
        `【锚点】${ANCHOR}`,
        `【道具约束】${PROP}`,
        `【任务】逐条核对上一轮 ${dim} 维度的 blocking 是否已关闭（给出「已关闭/未关闭」与证据路径），再按评分表重新打分。`,
        `【dry_run 口径】无真实 mp4：只评分镜/提示词/命令/一致性/合规证据，不得以「没有真实视频」为由扣分。`,
        `【新问题】只报**实质性**新材料问题（同一根因的重复表述不算新问题）；无把握的写 low 并标注「待真实生成复核」。`,
        `输出 ${RUN}/40-review/${dim}.md，并结构化返回。严禁放水：未关闭就是未关闭。`,
        DISCIPLINE,
      ].join('\n'),
      {
        label: `R3 复审/${dim}`,
        phase: 'R3_review',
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
              items: { type: 'object', additionalProperties: true, required: ['severity', 'issue', 'fix'], properties: { shot_id: { type: 'string' }, severity: { type: 'string' }, issue: { type: 'string' }, fix: { type: 'string' } } },
            },
          },
        },
      },
    ),
  ),
);

const ok = reports.filter(Boolean);
const scoreOf = (dim) => {
  const r = ok.find((x) => x && x.dimension === dim);
  return r ? Number(r.score) : 0;
};
const scores = { story: scoreOf('story'), visual: scoreOf('visual'), compliance: scoreOf('platform'), publish_ready: scoreOf('platform') };
const issues = ok.flatMap((r) => (Array.isArray(r.issues) ? r.issues : []));
const high = issues.filter((i) => i && i.severity === 'high');
const blocking = ok.flatMap((r) => (Array.isArray(r.blocking) ? r.blocking : []));
const low = Object.entries(scores).filter(([, v]) => Number(v) < 6).map(([k]) => `scores.${k}=${scores[k]} < 6`);
const verdict = high.length > 0 || blocking.length > 0 || low.length > 0 ? 'revise' : 'pass';
const review = { verdict, scores, blocking: [].concat(blocking, low), issues, regen_shots: verdict === 'pass' ? [] : ['S3-03', 'S1-01'], round: 4, reviewer_reports: ok.map((r) => `40-review/${r.dimension}.md`) };

const agg = await agent(
  [
    `【身份】你是 repair2 的 qc-aggregator。只做机械合并。`,
    `【任务】把下面的 review 对象原样写入 ${RUN}/40-review/review.json（合法 JSON，字段名不变）；并写 ${RUN}/40-review/summary.md：verdict、四分数、blocking 摘要、上一轮 blocking 关闭情况、下一步。`,
    `【review 对象】${JSON.stringify(review)}`,
    `【纪律】不许改 verdict；写完用 node -e 读回打印 verdict 自检。`,
  ].join('\n'),
  { label: 'R3 复审汇总', phase: 'R3_review', schema: { type: 'object', additionalProperties: false, required: ['written', 'verdict'], properties: { written: { type: 'boolean' }, verdict: { type: 'string', enum: ['pass', 'revise'] } } } },
);
rec('R3_review', verdict === 'pass' ? 'done' : 'failed', `verdict=${verdict} / story=${scores.story} visual=${scores.visual} compliance=${scores.compliance}`);

// ---------------------------------------------------------------------------
// R4 发布（仅 pass）
// ---------------------------------------------------------------------------
let publishOk = false;
if (verdict === 'pass') {
  phase('R4_publish');
  const pub = await agent(
    [
      `【身份】你是 repair2 的 publisher（发行）。`,
      `【输入】${RUN}/00-brief.json、${RUN}/10-script.json、${RUN}/40-review/review.json、${RUN}/20-shots.json、${ROLES}/publisher.md`,
      `【任务】写 ${RUN}/50-publish/publish.json 与 publish.md：平台 douyin、9:16、时长按 20-shots.json 合计、标题 3 条候选（各 ≤20 字）、80 字内文案、5 个话题、封面提示词+大字、最佳发布时间、checklist 全 ok:true、status="ready"。数字必须与工件一致。`,
      DISCIPLINE,
    ].join('\n'),
    { label: 'R4 发布/publisher', phase: 'R4_publish', schema: { type: 'object', additionalProperties: false, required: ['status', 'checklist_ok', 'title_options'], properties: { status: { type: 'string' }, checklist_ok: { type: 'boolean' }, title_options: { type: 'array', items: { type: 'string' } } } } },
  );
  publishOk = !!(pub && pub.status === 'ready' && pub.checklist_ok === true);
  rec('R4_publish', publishOk ? 'done' : 'failed', pub ? `${pub.title_options.length} 条标题候选` : '发布失败');
} else {
  rec('R4_publish', 'skipped', '复审未通过');
}

// ---------------------------------------------------------------------------
// R5 收尾 + 真实 validate
// ---------------------------------------------------------------------------
phase('R5_finalize');
const fin = await agent(
  [
    `【身份】你是 repair2 的 producer（收尾）。`,
    `【输入】${RUN}/run.json、${RUN}/40-review/review.json、${RUN}/99-summary.json、${RUN}/50-publish/publish.json（可能不存在）`,
    `【最终判定】verdict=${verdict}；publish_ok=${publishOk}`,
    `【任务】`,
    `1) 更新 ${RUN}/run.json：S4_review.status="${verdict === 'pass' ? 'done' : 'failed'}"、gate.G4_review="${verdict}"；S5_publish.status="${publishOk ? 'done' : 'skipped'}"、gate.G5_publish="${publishOk ? 'pass' : 'blocked'}"；finished_at=ISO。`,
    `2) 重写 ${RUN}/99-summary.json：ok=${verdict === 'pass' && publishOk}、verdict、stages、gate、budget、counts、review、artifacts、known_limits。`,
    `3) 真实执行 node "${ASSETS}/scripts/validate-run.mjs" ${RUN}，把退出码与最后 5 行带回（在 ${ROOT} 下执行）。`,
    `【纪律】不许伪造 validate 结果。`,
    DISCIPLINE,
  ].join('\n'),
  { label: 'R5 收尾/producer', phase: 'R5_finalize', schema: { type: 'object', additionalProperties: false, required: ['validate_exit', 'ok'], properties: { validate_exit: { type: 'number' }, ok: { type: 'boolean' }, validate_tail: { type: 'string' } } } },
);
rec('R5_finalize', fin && fin.validate_exit === 0 ? 'done' : 'failed', fin ? `validate_exit=${fin.validate_exit}` : '收尾失败');

return {
  mode: 'repair2',
  runId: RUN_ID,
  stages,
  scores,
  verdict,
  publish: publishOk,
  validate_exit: fin ? fin.validate_exit : null,
  ok: !!(fin && fin.ok && fin.validate_exit === 0),
};
