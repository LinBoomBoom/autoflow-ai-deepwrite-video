// =============================================================================
// workflows/pipeline.workflow.js
// -----------------------------------------------------------------------------
// 这是 DSH `workflow` 工具的 **脚本正文（script body）**，不是独立 node 程序。
// 请勿直接 `node workflows/pipeline.workflow.js` 运行，也别对它用 `node --check`
// （顶层 return/await 会误报）；语法检查用：
//     node scripts/check-workflow.mjs
//
// 执行方式（Workflow 模式）：
//     workflow({
//       meta: { name: "script-video-pipeline", description: "..." },
//       script: <本文件全文>,
//       args: { root, assetRoot, briefPath, dryRun }
//     })
//
// 沙箱事实（决定了代码写法）：
//   - 只有 agent() / parallel() / pipeline() / phase() / log() / args 六个全局
//   - 没有 fs / 网络 / process / console / require；所有落盘由子 Agent 完成
//   - agent(prompt, {label, schema}) 返回 schema 校验后的对象；子 Agent 失败返回 null
//   - parallel(thunks) 每个 thunk 抛错 → 该位置为 null；pipeline(items, ...stages) 每项独立走链
//
// args 约定：args = { root, assetRoot, briefPath, dryRun }
//   runId      string  可选，覆盖 00-brief.json 里的 runId（正式做法：留空，以 brief 为准）
//   briefPath  string  可选，默认 briefs/demo-001.brief.json（相对项目根或绝对路径）
//   dryRun     boolean 可选，覆盖 brief.dry_run（默认跟随 brief；缺省 true 更安全）
//   root       string  可选，项目根（runs/ 与 briefs/ 的输出目录），默认 '.'（当前工作目录）
//   assetRoot  string  可选，技能包根（references/ roles/ config/ schemas/ scripts/ 所在目录），默认 = root
//   parallel   object  可选，{ storyboard:6, assets:6, review:3 } 覆盖并行度（引擎 active child limit=8，assets 上限 6）
//   maxReviewRounds integer 可选，S4 自检最多轮数（默认 2：首轮 + 1 轮回灌）
//   thresholds  object 可选，{ scoreMin:6 } 覆盖评分门禁
//
// 阶段（与 references/contract.md 第 5 节一致）：
//   G0_brief → S1_script → S2_storyboard（按场景扇出）→ S3_assets（按镜头扇出 + manifest 汇总）
//   → S4_review（三维并行 + 汇总，revise 时只回灌 S3 的 regen_shots）→ S5_publish → 收尾
// =============================================================================

// ---------------------------------------------------------------------------
// 0. 入参解析
// ---------------------------------------------------------------------------
const cfg = args && typeof args === 'object' ? args : {};
const ROOT = String(cfg.root || '.').replace(/\\/g, '/').replace(/\/+$/, '');
const ASSETS = String(cfg.assetRoot || ROOT).replace(/\\/g, '/').replace(/\/+$/, '');
const BRIEF_ARG = typeof cfg.briefPath === 'string' && cfg.briefPath ? cfg.briefPath.replace(/\\/g, '/') : 'briefs/demo-001.brief.json';
const BRIEF_PATH = /^([A-Za-z]:\/|\/)/.test(BRIEF_ARG) ? BRIEF_ARG : `${ROOT}/${BRIEF_ARG}`;
const RUN_ID_OVERRIDE = typeof cfg.runId === 'string' ? cfg.runId.trim() : '';
const DRY_OVERRIDE = typeof cfg.dryRun === 'boolean' ? cfg.dryRun : null;

const PARALLEL = {
  storyboard: clampInt(cfg.parallel && cfg.parallel.storyboard, 6, 1, 6),
  assets: clampInt(cfg.parallel && cfg.parallel.assets, 6, 1, 6),
  review: clampInt(cfg.parallel && cfg.parallel.review, 3, 1, 3),
};
const MAX_REVIEW_ROUNDS = clampInt(cfg.maxReviewRounds, 2, 1, 3);
const SCORE_MIN = typeof cfg.thresholds?.scoreMin === 'number' ? cfg.thresholds.scoreMin : 6;
const MAX_SHOT_SEC = typeof cfg.thresholds?.maxShotSec === 'number' ? cfg.thresholds.maxShotSec : 8;
const DURATION_TOLERANCE = typeof cfg.thresholds?.durationTolerance === 'number' ? cfg.thresholds.durationTolerance : 0.15;

const CONTRACT = `${ASSETS}/references/contract.md`;
const DEFAULTS_JSON = `${ASSETS}/config/defaults.json`;
const REGISTRY_JSON = `${ASSETS}/config/skills-registry.json`;
const ROLES = `${ASSETS}/roles`;

// 预算/门禁结果登记处
const stages = [];
const gate = {};
const artifacts = {};
let runId = RUN_ID_OVERRIDE;
let runDir = '';
let dryRun = DRY_OVERRIDE === null ? true : DRY_OVERRIDE;
let budgetCap = 30;
let budgetStopRatio = 0.8;
let allowRegenerate = 1;
let estSpent = 0;
let actualSpent = 0;
let shots = [];
let shotPlan = [];
let skippedShots = [];
let reviewRound = 0;
let reviewVerdict = 'pending';
let reviewScores = {};

// ---------------------------------------------------------------------------
// 1. 小工具（沙箱内纯 JS）
// ---------------------------------------------------------------------------
function clampInt(value, fallback, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function num(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback ?? 0;
}

function round2(value) {
  return Math.round(Number(value) * 100) / 100;
}

function chunk(items, size) {
  const out = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

function pushStage(id, status, agentName, artifact, detail) {
  const entry = { id, status, agent: agentName, artifact, detail: String(detail ?? '').slice(0, 400) };
  const existing = stages.find((stage) => stage.id === id);
  if (existing) Object.assign(existing, entry);
  else stages.push(entry);
}

// 通用纪律块：每个子 Agent 都要看到
function discipline(roleKey, extra) {
  return [
    '【纪律（违反即视为本次交付失败）】',
    `1. 只写你角色允许的文件；roles/、references/、config/、briefs/、其他角色的工件目录一律只读。角色提示词见 ${ROLES}/${roleKey}.md。`,
    '2. 不虚报：没有真实生成的文件不得写成已生成；dry_run=true 时禁止调用任何付费 API，也不得伪造 mp4。',
    '3. JSON 必须是 UTF-8 + 合法 JSON + 字段名与契约 4.x 完全一致（snake_case，不要多造字段）。',
    '4. 中文写作；不要 Hollywood 格式、不要 docx、不要中英双语台词。',
    '5. 允许用 node 22 / pwsh 跑仓库内的 node 脚本；禁止安装第三方依赖、禁止 git 操作、禁止改动他人文件。',
    extra ? `6. ${extra}` : '',
    '完成后用 1-3 句话汇报：写了哪些绝对路径文件 + 关键数字（时长/镜数/成本/分数）。',
  ].filter(Boolean).join('\n');
}

function base(roleKey, roleName) {
  return [
    `【身份】你是「剧本→分镜→视频生产→内容自检→发布」流水线的 ${roleName} 子 Agent。`,
    `【唯一契约】${CONTRACT}（工件 schema / 阶段 / 门禁已冻结，必须逐字段遵守）。`,
    `【角色提示词】先读角色文件 roles/${roleKey}.md（绝对路径：${ROLES}/${roleKey}.md）；若该文件尚不存在，则严格按契约第 4 节对应 schema 执行。`,
    `【工作区根】${ROOT}（项目根，runs/ 与 briefs/ 在这里；Windows；node v22 可用；路径可写正斜杠）。`,
    `【技能包根】${ASSETS}（只读资产：references/ roles/ config/ schemas/ scripts/）。`,
    `【本次 run】${runDir || '待 G0 用 scaffold-run.mjs 生成（见下方步骤）'}`,
  ].join('\n');
}

function readDefaults() {
  return `如果 ${DEFAULTS_JSON} 可读，先读它（预算、并行度、阈值、路径约定以它为准）；读不到就用本 prompt 内给的值。`;
}

// ---------------------------------------------------------------------------
// 2. 结构化输出 schema（只用 type/properties/required/additionalProperties/items/enum）
// ---------------------------------------------------------------------------
const SCHEMA_G0 = {
  type: 'object',
  properties: {
    run_id: { type: 'string' },
    title: { type: 'string' },
    duration_sec: { type: 'number' },
    budget_cny: { type: 'number' },
    budget_stop_ratio: { type: 'number' },
    aspect: { type: 'string' },
    platform: { type: 'string' },
    allow_regenerate: { type: 'integer' },
    dry_run: { type: 'boolean' },
    scene_target: { type: 'integer' },
    scaffold_ok: { type: 'boolean' },
    notes: { type: 'string' },
  },
  required: ['run_id', 'title', 'duration_sec', 'budget_cny', 'budget_stop_ratio', 'aspect', 'platform', 'allow_regenerate', 'dry_run', 'scene_target', 'scaffold_ok', 'notes'],
};

const SCHEMA_S1 = {
  type: 'object',
  properties: {
    logline: { type: 'string' },
    scene_count: { type: 'integer' },
    total_est_sec: { type: 'number' },
    deviation_ratio: { type: 'number' },
    scenes: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          scene_id: { type: 'string' },
          location: { type: 'string' },
          est_sec: { type: 'number' },
        },
        required: ['scene_id', 'location', 'est_sec'],
      },
    },
    notes: { type: 'string' },
  },
  required: ['logline', 'scene_count', 'total_est_sec', 'deviation_ratio', 'scenes', 'notes'],
};

const SCHEMA_S2_SCENE = {
  type: 'object',
  properties: {
    scene_id: { type: 'string' },
    shot_count: { type: 'integer' },
    shots: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          shot_id: { type: 'string' },
          order: { type: 'integer' },
          duration_sec: { type: 'number' },
          est_cost_cny: { type: 'number' },
          model_hint: { type: 'string' },
        },
        required: ['shot_id', 'order', 'duration_sec', 'est_cost_cny', 'model_hint'],
      },
    },
    notes: { type: 'string' },
  },
  required: ['scene_id', 'shot_count', 'shots', 'notes'],
};

const SCHEMA_S2_FIX = {
  type: 'object',
  properties: {
    scenes: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          scene_id: { type: 'string' },
          shots: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                shot_id: { type: 'string' },
                order: { type: 'integer' },
                duration_sec: { type: 'number' },
                est_cost_cny: { type: 'number' },
                model_hint: { type: 'string' },
              },
              required: ['shot_id', 'order', 'duration_sec', 'est_cost_cny', 'model_hint'],
            },
          },
        },
        required: ['scene_id', 'shots'],
      },
    },
    fixed: { type: 'array', items: { type: 'string' } },
    notes: { type: 'string' },
  },
  required: ['scenes', 'fixed', 'notes'],
};

const SCHEMA_S2_MERGE = {
  type: 'object',
  properties: {
    merged_ok: { type: 'boolean' },
    shot_count: { type: 'integer' },
    total_duration_sec: { type: 'number' },
    total_est_cost_cny: { type: 'number' },
    output_path: { type: 'string' },
  },
  required: ['merged_ok', 'shot_count', 'total_duration_sec', 'total_est_cost_cny', 'output_path'],
};

const SCHEMA_S3_SHOT = {
  type: 'object',
  properties: {
    shot_id: { type: 'string' },
    status: { type: 'string', enum: ['ok', 'mock', 'failed'] },
    cost_cny: { type: 'number' },
    model: { type: 'string' },
    resolution: { type: 'string' },
    attempts: { type: 'integer' },
    output_path: { type: 'string' },
    command_present: { type: 'boolean' },
    error: { type: 'string' },
  },
  required: ['shot_id', 'status', 'cost_cny', 'model', 'resolution', 'attempts', 'output_path', 'command_present'],
};

const SCHEMA_S3_MERGE = {
  type: 'object',
  properties: {
    manifest_path: { type: 'string' },
    commands_path: { type: 'string' },
    shot_count: { type: 'integer' },
    ok_count: { type: 'integer' },
    mock_count: { type: 'integer' },
    failed_count: { type: 'integer' },
    total_cost_cny: { type: 'number' },
  },
  required: ['manifest_path', 'commands_path', 'shot_count', 'ok_count', 'mock_count', 'failed_count', 'total_cost_cny'],
};

const SCHEMA_REVIEW = {
  type: 'object',
  properties: {
    dimension: { type: 'string', enum: ['story', 'visual', 'platform'] },
    score: { type: 'number' },
    pass: { type: 'boolean' },
    publish_ready: { type: 'number' },
    issues: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          shot_id: { type: 'string' },
          severity: { type: 'string', enum: ['high', 'medium', 'low'] },
          issue: { type: 'string' },
          fix: { type: 'string' },
        },
        required: ['shot_id', 'severity', 'issue', 'fix'],
      },
    },
    blocking: { type: 'array', items: { type: 'string' } },
    notes: { type: 'string' },
  },
  required: ['dimension', 'score', 'pass', 'issues', 'blocking', 'notes'],
};

const SCHEMA_REVIEW_AGG = {
  type: 'object',
  properties: {
    verdict: { type: 'string', enum: ['pass', 'revise'] },
    story: { type: 'number' },
    visual: { type: 'number' },
    compliance: { type: 'number' },
    publish_ready: { type: 'number' },
    issues_count: { type: 'integer' },
    blocking_count: { type: 'integer' },
    review_path: { type: 'string' },
  },
  required: ['verdict', 'story', 'visual', 'compliance', 'publish_ready', 'issues_count', 'blocking_count', 'review_path'],
};

const SCHEMA_PUBLISH = {
  type: 'object',
  properties: {
    status: { type: 'string', enum: ['ready', 'blocked'] },
    title: { type: 'string' },
    platform: { type: 'string' },
    checklist_ok: { type: 'boolean' },
    duration_sec: { type: 'number' },
    notes: { type: 'string' },
  },
  required: ['status', 'title', 'platform', 'checklist_ok', 'duration_sec', 'notes'],
};

const SCHEMA_FINAL = {
  type: 'object',
  properties: {
    run_json_ok: { type: 'boolean' },
    summary_ok: { type: 'boolean' },
    validate_exit_code: { type: 'integer' },
    validate_ok: { type: 'boolean' },
    validate_tail: { type: 'string' },
    files: { type: 'array', items: { type: 'string' } },
  },
  required: ['run_json_ok', 'summary_ok', 'validate_exit_code', 'validate_ok', 'validate_tail', 'files'],
};

// ---------------------------------------------------------------------------
// 3. 汇总返回（失败/提前结束也返回同结构，保证可机读）
// ---------------------------------------------------------------------------
function finish() {
  const passedStages = stages.filter((s) => s.status === 'done').length;
  return {
    run_id: runId,
    mode: 'workflow',
    dry_run: dryRun,
    run_dir: runDir || `${ROOT}/runs/<runId>`,
    stages,
    gate,
    artifacts,
    budget: {
      cap_cny: budgetCap,
      stop_line_cny: round2(budgetCap * budgetStopRatio),
      est_spent_cny: round2(estSpent),
      spent_cny: round2(actualSpent),
    },
    counts: {
      stages_done: passedStages,
      stages_total: stages.length,
      scenes: artifacts.scene_count ?? 0,
      shots_planned: shotPlan.length || shots.length,
      shots_generated: shots.length,
      shots_failed: shots.filter((s) => s.status === 'failed').length,
      shots_skipped_by_budget: skippedShots.length,
      review_rounds: reviewRound,
    },
    review: {
      verdict: reviewVerdict,
      scores: reviewScores,
      regen_shots: artifacts.regen_shots ?? [],
    },
    summary: artifacts.finalize ?? null,
    known_limits: [
      dryRun ? 'dry_run=true：素材阶段只产出 mock manifest + 真实可执行命令，没有真实视频文件，画面审查基于提示词与首帧要求。' : 'dry_run=false：素材阶段真实调用视频 API，受密钥/额度/平台风控影响。',
      'S2/S3 的扇出并发由脚本按 chunk 串行批处理实现（storyboard≤6 / assets≤6），不依赖引擎全局并发。',
      '发布动作（剪映/平台上传）不在本流水线自动执行，只产出发布包与人工清单。',
    ],
  };
}

const STAGE_GATE = {
  G0_brief: 'G0_brief',
  S1_script: 'G1_script',
  S2_storyboard: 'G2_storyboard',
  S3_assets: 'G3_assets',
  S4_review: 'G4_review',
  S5_publish: 'G5_publish',
};

function abortAt(stageId, agentName, artifact, detail) {
  pushStage(stageId, 'failed', agentName, artifact, detail);
  const gateKey = STAGE_GATE[stageId] || stageId;
  if (!gate[gateKey]) gate[gateKey] = 'fail';
  log(`✖ 流水线在 ${stageId} 中止：${detail}`);
  return finish();
}

// ---------------------------------------------------------------------------
// G0 · brief 门禁 + 建 run 骨架
// ---------------------------------------------------------------------------
phase('G0_brief');
log(`G0 启动：brief=${BRIEF_PATH}`);

const g0Prompt = [
  base('producer', 'G0 制片统筹（producer）'),
  '',
  '【任务】只做 G0：建 run 骨架 + 校验 brief 门禁，不写剧本/分镜/素材/自检/发布。',
  '',
  '步骤：',
  `1. 在 ${ROOT} 下运行（pwsh 或 bash 均可）：`,
  `   node "${ASSETS}/scripts/scaffold-run.mjs" --brief "${BRIEF_PATH}" --force`,
  `   该脚本会创建 ${ROOT}/runs/<brief.runId>/ 及 20-shots、30-assets、40-review、50-publish 子目录，`,
  `   并写 00-brief.json、run.json（stages 全 pending）、README.md。它只覆盖这三个脚手架文件，不删已有工件。`,
  `   如果脚本报 runId 格式或 brief 字段错误，先如实记录，不要绕过。`,
  `2. 读 ${BRIEF_PATH}、生成的 00-brief.json、${DEFAULTS_JSON}。`,
  '3. 核对 G0 门禁：duration_sec 在 15-180s；title/topic/aspect/platform/budget_cny/dry_run 齐全。',
  '4. scene_target 建议值 = clamp(round(duration_sec / 15), 3, 6)（54s → 3 场，60s → 4 场；demo 明确要 3 场，若 brief 为 54s 用 3）。',
  '',
  '【结构化返回】scaffold_ok=脚本退出码为 0；run_id 必须等于 00-brief.json 的 runId；',
  'budget_stop_ratio 取 defaults.json 的 budget_stop_ratio（默认 0.8）；dry_run 取 brief.dry_run。',
  `【写入范围】只允许 runs/<runId>/ 下由 scaffold 生成的 00-brief.json / run.json / README.md 与目录。`,
  '',
  discipline('producer'),
].join('\n');

const g0 = await agent(g0Prompt, { label: 'G0 brief/producer', phase: 'G0_brief', schema: SCHEMA_G0 });
if (!g0 || !g0.run_id) return abortAt('G0_brief', 'producer', '00-brief.json', 'G0 子 Agent 未返回结构化结果（brief 未建成或 schema 不符）');

runId = RUN_ID_OVERRIDE || g0.run_id;
runDir = `${ROOT}/runs/${runId}`;
dryRun = DRY_OVERRIDE === null ? g0.dry_run !== false : DRY_OVERRIDE;
budgetCap = num(g0.budget_cny, 30);
budgetStopRatio = num(g0.budget_stop_ratio, 0.8);
allowRegenerate = clampInt(g0.allow_regenerate, 1, 0, 3);

artifacts.run_dir = runDir;
artifacts.brief = `${runDir}/00-brief.json`;
artifacts.run_json = `${runDir}/run.json`;
artifacts.script = `${runDir}/10-script.json`;
artifacts.script_md = `${runDir}/10-script.md`;
artifacts.shots_merged = `${runDir}/20-shots.json`;
artifacts.manifest = `${runDir}/30-assets/manifest.json`;
artifacts.commands = `${runDir}/30-assets/commands.md`;
artifacts.review = `${runDir}/40-review/review.json`;
artifacts.publish = `${runDir}/50-publish/publish.json`;
artifacts.summary = `${runDir}/99-summary.json`;

const briefOk = g0.scaffold_ok === true && num(g0.duration_sec, 0) >= 15 && num(g0.duration_sec, 0) <= 180;
gate.G0_brief = briefOk ? 'pass' : 'fail';
pushStage('G0_brief', briefOk ? 'done' : 'failed', 'producer', '00-brief.json',
  `runId=${runId} / ${g0.title} / ${g0.duration_sec}s / 预算 ¥${budgetCap} / dry_run=${dryRun} / scene_target=${g0.scene_target}`);
if (!briefOk) return abortAt('G0_brief', 'producer', '00-brief.json', 'G0 门禁未通过（scaffold 失败或 duration_sec 越界）');
log(`✔ G0 通过：${runId}（${g0.duration_sec}s，预算 ¥${budgetCap}，dry_run=${dryRun}）`);

// ---------------------------------------------------------------------------
// S1 · 剧本
// ---------------------------------------------------------------------------
phase('S1_script');
log('S1 启动：screenwriter 写 10-script.json / 10-script.md');

const sceneTarget = clampInt(g0.scene_target, 3, 3, 6);
const durationSec = num(g0.duration_sec, 54);
const lowBound = round2(durationSec * (1 - DURATION_TOLERANCE));
const highBound = round2(durationSec * (1 + DURATION_TOLERANCE));

function s1Prompt(kind) {
  const repair = kind === 'repair';
  return [
    base('screenwriter', 'S1 编剧（screenwriter）'),
    '',
    repair ? '【本次是指定修复轮】上一轮 10-script.json 未过 S1 门禁，只做定向修复，不要推翻整体创意。' : '【任务】把 brief 写成可拍的分场剧本，并落盘两个文件。',
    '',
    '【输入】',
    `- brief：${artifacts.brief}（必读）`,
    `- 契约：${CONTRACT} 第 4.2 节（10-script.json 字段冻结）`,
    '- 技能：按 references/screenwriting/ 的引擎执行（shanyin-engine.md + screenwriter-engine.md + scorecards.md）。',
    `  ${ASSETS}/references/screenwriting/ 引擎目录（含 original-skill.md 原文与 templates/ 模板）；中文、视听化、可拍优先。`,
    '',
    '【输出（绝对路径，只写这两个文件）】',
    `- ${artifacts.script}`,
    `- ${artifacts.script_md}`,
    '',
    '【硬约束】',
    `1. 场景数 = ${sceneTarget}（不少于 3 场）；scene_id 依次为 S1、S2、S3…`,
    `2. sum(est_sec) 必须落在 [${lowBound}, ${highBound}] 秒（brief=${durationSec}s，允许偏差 ±${Math.round(DURATION_TOLERANCE * 100)}%）。`,
    '3. 每场必须有明确 value_shift（价值转变）与可拍的 beats（动作/画面），台词必须口语、短、能拍出来。',
    '4. 主角有 want / need / arc；反转信息要藏在画面里，不靠台词解释。',
    '5. 10-script.json 字段严格按契约 4.2：logline / synopsis / genre / tone / characters[] / scenes[]（scene_id、location、time、goal、conflict、value_shift、est_sec、beats[]、dialogue[{speaker,line}]）/ screenwriter_notes。',
    '6. 10-script.md 是可读剧本：标题、一句话故事、人物、逐场动作与台词（中文，Markdown）。',
    '',
    '【结构化返回】scene_count 为 scenes 长度，total_est_sec 为 sum(est_sec)，deviation_ratio 为 |total-brief|/brief。',
    '',
    readDefaults(),
    '',
    discipline('screenwriter'),
  ].join('\n');
}

let s1 = await agent(s1Prompt('write'), { label: 'S1 剧本/screenwriter', phase: 'S1_script', schema: SCHEMA_S1 });
if (!s1) return abortAt('S1_script', 'screenwriter', '10-script.json', 'S1 子 Agent 未返回结构化结果');

function s1Gate(data) {
  const scenes = Array.isArray(data.scenes) ? data.scenes : [];
  const ids = scenes.map((s) => s.scene_id);
  const total = scenes.reduce((sum, s) => sum + num(s.est_sec, 0), 0);
  const deviation = durationSec > 0 ? Math.abs(total - durationSec) / durationSec : 1;
  return {
    ok: scenes.length >= 3 && new Set(ids).size === scenes.length && deviation <= DURATION_TOLERANCE + 1e-9,
    scenes, total: round2(total), deviation: round2(deviation),
    problems: [
      scenes.length < 3 ? `场景数 ${scenes.length} < 3` : '',
      new Set(ids).size !== scenes.length ? 'scene_id 有重复' : '',
      deviation > DURATION_TOLERANCE ? `总时长 ${round2(total)}s 与 brief ${durationSec}s 偏差 ${(deviation * 100).toFixed(1)}% > ${Math.round(DURATION_TOLERANCE * 100)}%` : '',
    ].filter(Boolean),
  };
}

let s1Check = s1Gate(s1);
if (!s1Check.ok) {
  log(`S1 门禁未过（${s1Check.problems.join('；')}），派一次定向修复`);
  const s1Fix = await agent([
    base('screenwriter', 'S1 编剧（定向修复）'),
    '',
    `【失败原因】${s1Check.problems.join('；')}`,
    `【当前结构化摘要】${JSON.stringify(s1.scenes)}`,
    '【要求】保留原创意与人物，只调整场次划分/单场时长，使：场景数 ≥3 且 = ' + sceneTarget + `，sum(est_sec) ∈ [${lowBound}, ${highBound}]。`,
    `【输出】覆盖写 ${artifacts.script} 与 ${artifacts.script_md}（字段仍按契约 4.2）。`,
    '',
    discipline('screenwriter'),
  ].join('\n'), { label: 'S1 剧本修复/screenwriter', phase: 'S1_script', schema: SCHEMA_S1 });
  if (s1Fix) s1 = s1Fix;
  s1Check = s1Gate(s1);
}
gate.G1_script = s1Check.ok ? 'pass' : 'fail';
pushStage('S1_script', s1Check.ok ? 'done' : 'failed', 'screenwriter', '10-script.json',
  `${s1Check.scenes.length} 场 / 合计 ${s1Check.total}s / 偏差 ${(s1Check.deviation * 100).toFixed(1)}%`);
if (!s1Check.ok) return abortAt('S1_script', 'screenwriter', '10-script.json', `S1 门禁未通过：${s1Check.problems.join('；')}`);
artifacts.scene_count = s1Check.scenes.length;
artifacts.script_total_sec = s1Check.total;
log(`✔ S1 通过：${s1Check.scenes.length} 场，合计 ${s1Check.total}s`);

const sceneList = s1Check.scenes.map((scene, index) => ({
  scene_id: String(scene.scene_id),
  location: String(scene.location ?? ''),
  est_sec: num(scene.est_sec, 0),
  order: index + 1,
}));
// ---------------------------------------------------------------------------
// S2 · 分镜（按场景扇出，≤6 并发）
// ---------------------------------------------------------------------------
phase('S2_storyboard');
log(`S2 启动：${sceneList.length} 场分镜并行（每批 ≤${PARALLEL.storyboard}）`);

function s2Prompt(scene) {
  return [
    base('storyboard', `S2 分镜/提示词（storyboard · ${scene.scene_id}）`),
    '',
    `【本次只负责场景 ${scene.scene_id}（${scene.location}，剧本标注 ${scene.est_sec}s）】`,
    '',
    '【输入】',
    `- 剧本：${artifacts.script}（读 scenes 里 scene_id=${scene.scene_id} 那一场）`,
    `- brief：${artifacts.brief}（画幅、风格、平台、语言）`,
    `- 模型单价：${REGISTRY_JSON}（读 pricing 字段估算成本；读不到用 ${DEFAULTS_JSON} 的 pricing_fallback）`,
    `- 契约：${CONTRACT} 第 4.3 节（shot 字段冻结）`,
    '',
    '【输出（绝对路径，只写这一个文件）】',
    `- ${runDir}/20-shots/scene-${scene.scene_id}.json`,
    '',
    '【硬约束】',
    `1. 本场镜头数 ≥ 2，且 sum(duration_sec) 接近 ${scene.est_sec}s（±25%）。`,
    `2. 单镜 duration_sec ≤ ${MAX_SHOT_SEC}s，建议 3-6s；shot_id = ${scene.scene_id}-01、${scene.scene_id}-02…（顺序递增）。`,
    '3. 每镜必须写全：shot_id / order / duration_sec / shot_size / camera / prompt_zh / prompt_en / negative_prompt / first_frame{required,prompt} / last_frame{required,prompt} / dialogue / sfx / bgm_mood / model_hint / est_cost_cny。',
    '4. prompt_zh 只写「镜头里能拍到的东西」（景别/主体/动作/光线/环境/质感），禁止心理描写（不得出现「他心里」「感到」这类词）。',
    '5. prompt_en 是给视频模型的英文提示词，包含 cinematic、9:16、风格词；negative_prompt 固定含：文字水印, 畸形手指, 廉价滤镜, 多余肢体, 闪烁。',
    '6. 人物/情绪/反转镜头 model_hint=primary，空镜/转场 model_hint=cheap。',
    '7. est_cost_cny = 该镜预估成本（按 registry 草稿 720p 单价 × duration/5；dry_run 也要算，用于预算守卫）。',
    '8. 首帧要求：人物出场/情绪镜头 first_frame.required=true，并写首帧提示词；纯环境建立镜头可为 false。',
    '',
    '【结构化返回】shots 数组（shot_id/order/duration_sec/est_cost_cny/model_hint），shot_count 为长度。',
    '',
    discipline('storyboard'),
  ].join('\n');
}

const s2Results = [];
for (const batch of chunk(sceneList, PARALLEL.storyboard)) {
  const part = await parallel(batch.map((scene) => async () =>
    agent(s2Prompt(scene), { label: `S2 ${scene.scene_id}/storyboard`, phase: 'S2_storyboard', schema: SCHEMA_S2_SCENE })));
  s2Results.push(...part.map((result, index) => ({ scene: batch[index], data: result })));
}

function collectScenes(entries) {
  const map = new Map();
  for (const entry of entries) {
    if (!entry.data || !Array.isArray(entry.data.shots)) continue;
    map.set(String(entry.data.scene_id || entry.scene.scene_id), entry.data.shots.map((shot) => ({
      shot_id: String(shot.shot_id),
      order: num(shot.order, 0),
      duration_sec: num(shot.duration_sec, 0),
      est_cost_cny: num(shot.est_cost_cny, 0),
      model_hint: String(shot.model_hint || 'primary'),
    })));
  }
  return map;
}

let sceneShots = collectScenes(s2Results);
function s2Problems() {
  const problems = [];
  for (const scene of sceneList) {
    const list = sceneShots.get(scene.scene_id);
    if (!list) { problems.push(`${scene.scene_id} 未产出分镜`); continue; }
    if (list.length < 2) problems.push(`${scene.scene_id} 只有 ${list.length} 镜（<2）`);
    for (const shot of list) {
      if (!(shot.duration_sec > 0) || shot.duration_sec > MAX_SHOT_SEC) {
        problems.push(`${shot.shot_id} duration_sec=${shot.duration_sec} 不在 (0,${MAX_SHOT_SEC}]`);
      }
    }
    const sceneTotal = list.reduce((sum, shot) => sum + shot.duration_sec, 0);
    if (scene.est_sec > 0 && Math.abs(sceneTotal - scene.est_sec) / scene.est_sec > 0.25) {
      problems.push(`${scene.scene_id} 分镜 ${round2(sceneTotal)}s 与剧本 ${scene.est_sec}s 偏差 >25%`);
    }
  }
  return problems;
}
let s2Issue = s2Problems();
if (s2Issue.length > 0) {
  log(`S2 门禁未过（${s2Issue.slice(0, 4).join('；')}…），派一次定向修复`);
  const fixed = await agent([
    base('storyboard', 'S2 分镜（定向修复）'),
    '',
    '【失败清单】',
    ...s2Issue.map((item) => `- ${item}`),
    '【要求】只改不达标的场景文件，保留其他镜头。重写后每个 scene 文件必须满足：镜头数≥2、单镜 ≤' + MAX_SHOT_SEC + 's、分镜总时长≈剧本 est_sec（±25%）。',
    `【输出】覆盖写 ${runDir}/20-shots/scene-<sceneId>.json（只改上面点名的场景）。`,
    `【结构化返回】scenes 里给出你改过的每个场景的 shots 摘要；fixed 列出实际改动过的 scene_id。`,
    '',
    discipline('storyboard'),
  ].join('\n'), { label: 'S2 分镜修复/storyboard', phase: 'S2_storyboard', schema: SCHEMA_S2_FIX });
  if (fixed && Array.isArray(fixed.scenes)) {
    const map = new Map();
    for (const scene of fixed.scenes) {
      map.set(String(scene.scene_id), (Array.isArray(scene.shots) ? scene.shots : []).map((shot) => ({
        shot_id: String(shot.shot_id), order: num(shot.order, 0), duration_sec: num(shot.duration_sec, 0),
        est_cost_cny: num(shot.est_cost_cny, 0), model_hint: String(shot.model_hint || 'primary'),
      })));
    }
    for (const [sceneId, list] of map) if (list.length > 0) sceneShots.set(sceneId, list);
  }
  s2Issue = s2Problems();
}

// 合并分镜（必须由子 Agent 跑脚本，脚本沙箱无文件系统）
const s2Merge = await agent([
  base('storyboard', 'S2 分镜合并（storyboard · 汇总）'),
  '',
  '【任务】把按场景的分镜文件合并成总表。不新增/改写镜头内容，只做合并与自检。',
  '1. 运行：',
  `   cd "${ROOT}" ; node "${ASSETS}/scripts/merge-shots.mjs" "${runDir}"`,
  `   该脚本读 ${runDir}/20-shots/scene-*.json，写 ${artifacts.shots_merged}（shots 平铺 + scene_count/shot_count/total_duration_sec/total_est_cost_cny）。`,
  '2. 读回 20-shots.json，核对：shot_count == 平铺镜头数；total_duration_sec 与各镜合计一致（±0.5s）。',
  `3. 若合并报错（JSON 损坏 / shot_id 重复 / 缺 scene_id），如实返回 merged_ok=false 并在字段里写清错误，不要手改分镜文件。`,
  '',
  discipline('storyboard'),
].join('\n'), { label: 'S2 合并/merge-shots', phase: 'S2_storyboard', schema: SCHEMA_S2_MERGE });

if (!s2Merge || s2Merge.merged_ok !== true) {
  return abortAt('S2_storyboard', 'storyboard', '20-shots.json', '分镜合并失败（merge-shots.mjs 报错或 20-shots.json 不一致）');
}

const flatShots = [];
for (const scene of sceneList) {
  const list = sceneShots.get(scene.scene_id) || [];
  for (const shot of list.sort((a, b) => a.order - b.order)) flatShots.push({ ...shot, scene_id: scene.scene_id });
}
shots = flatShots;
shotPlan = flatShots;
const s2Ok = s2Issue.length === 0;
gate.G2_storyboard = s2Ok ? 'pass' : 'fail';
pushStage('S2_storyboard', s2Ok ? 'done' : 'failed', 'storyboard', '20-shots.json',
  `${sceneList.length} 场 / ${flatShots.length} 镜 / 合计 ${s2Merge.total_duration_sec}s / 预估 ¥${s2Merge.total_est_cost_cny}`);
if (!s2Ok) return abortAt('S2_storyboard', 'storyboard', '20-shots.json', `S2 门禁未通过：${s2Issue.slice(0, 5).join('；')}`);
artifacts.shot_count = flatShots.length;
artifacts.shots_total_sec = num(s2Merge.total_duration_sec, 0);
log(`✔ S2 通过：${flatShots.length} 镜，合计 ${s2Merge.total_duration_sec}s，预估 ¥${s2Merge.total_est_cost_cny}`);

// ---------------------------------------------------------------------------
// S3 · 素材（按镜头扇出 + 分片文件 + manifest 汇总）
// ---------------------------------------------------------------------------
phase('S3_assets');
const stopLine = round2(budgetCap * budgetStopRatio);
const planned = [];
const skipped = [];
let estAcc = 0;
let estAll = 0;
for (const shot of flatShots) {
  const cost = num(shot.est_cost_cny, 0);
  estAll += cost;
  const wouldExceed = estAcc + cost > stopLine;
  // 预算守卫只拦「真实花钱」的生成：dry_run 实际消耗为 0，预估超线只告警不跳过，
  // 否则 demo 会因为 registry 的真实牌价预估而跑不完。
  if (wouldExceed && !dryRun) { skipped.push(shot); continue; }
  estAcc += cost;
  planned.push(shot);
}
estSpent = estAll;
skippedShots = skipped;
log(`S3 启动：${planned.length} 镜并行（每批 ≤${PARALLEL.assets}，预估 ¥${round2(estAll)} / 熔断线 ¥${stopLine}）`
  + (skipped.length ? `；${skipped.length} 镜因预算熔断跳过` : '')
  + (dryRun && estAll > stopLine ? '；dry_run 实际成本 0，预估超线仅告警，全部按 mock 出片' : ''));

function s3Prompt(shot, attempt) {
  return [
    base('asset-director', `S3 素材生成（asset-director · ${shot.shot_id}）`),
    '',
    `【本次只负责镜头 ${shot.shot_id}（场景 ${shot.scene_id}，${shot.duration_sec}s，model_hint=${shot.model_hint}）】`,
    `【第 ${attempt} 次尝试】`,
    '',
    '【输入】',
    `- 本镜完整分镜：${runDir}/20-shots/scene-${shot.scene_id}.json（取 shots 里 shot_id=${shot.shot_id} 那条）`,
    `- 模型/单价：${REGISTRY_JSON}（primary / cheap / pricing；读不到用 ${DEFAULTS_JSON} 的 pricing_fallback）`,
    `- dry_run=${dryRun}`,
    '',
    '【输出（绝对路径，只写这一个文件，禁止写 manifest.json）】',
    `- ${runDir}/30-assets/shot-${shot.shot_id}.json`,
    '',
    '【单镜结果字段（严格按契约 4.4 的 manifest 单条字段）】',
    '{ shot_id, status, model, resolution, attempts, cost_cny, output_path, prompt_used, command, duration_sec, error? }',
    '',
    dryRun
      ? '【dry_run=true 的硬规则】'
      : '【dry_run=false 的硬规则】',
    dryRun
      ? [
        '1. status 必须是 mock；cost_cny 必须是 0；attempts 按实际尝试次数（至少 1）。',
        '2. 禁止调用任何付费 API，禁止联网生成；禁止创建或伪造任何 .mp4 / .png 文件。',
        `3. output_path 写将来会生成的位置：${runDir}/30-assets/${shot.shot_id}.mp4，并在字段里体现它尚未生成（不要谎称文件已存在）。`,
        '4. command 必须写「真实可执行」的命令：按 registry 的 endpoint_or_cli 拼出 curl/npx 命令，API key 用环境变量占位（例如 $env:MINIMAX_API_KEY），绝不明文写 key。',
        '5. prompt_used 写本镜最终使用的英文提示词（来自分镜的 prompt_en + 风格 + 首帧信息）。',
      ].join('\n')
      : [
        '1. 只有 registry 的 endpoint_or_cli 可用且环境变量密钥存在时才真实调用；否则 status=failed 并在 error 写清缺什么，禁止假装成功。',
        '2. 真实调用成功后 status=ok、cost_cny=按 registry 单价 × 时长估算、attempts=本次尝试次数、output_path=真实生成文件路径。',
        '3. 失败最多重试 ' + allowRegenerate + ' 次（本次是第 ' + attempt + ' 次尝试），仍失败则 status=failed 并写 error。',
        '4. command 写实际执行的命令（密钥用环境变量占位）。',
      ].join('\n'),
    '',
    `【结构化返回】shot_id / status / cost_cny / model / resolution / attempts / output_path / command_present（command 非空=true）。`,
    '',
    discipline('asset-director'),
  ].join('\n');
}

function normalizeShot(result, shot, attempt) {
  if (!result) {
    return {
      shot_id: shot.shot_id, scene_id: shot.scene_id, status: 'failed', cost_cny: 0,
      model: 'unknown', resolution: dryRun ? '720p' : '1080p', attempts: attempt,
      output_path: `${runDir}/30-assets/${shot.shot_id}.mp4`, command_present: false,
      error: '子 Agent 未返回结构化结果（可能超时或被中断）', duration_sec: shot.duration_sec,
    };
  }
  return {
    shot_id: String(result.shot_id || shot.shot_id), scene_id: shot.scene_id,
    status: result.status, cost_cny: num(result.cost_cny, 0), model: String(result.model || 'unknown'),
    resolution: String(result.resolution || (dryRun ? '720p' : '1080p')), attempts: clampInt(result.attempts, attempt, 1, 9),
    output_path: String(result.output_path || ''), command_present: result.command_present === true,
    error: typeof result.error === 'string' ? result.error : '', duration_sec: shot.duration_sec,
  };
}

async function generateShots(list, attempt) {
  const results = [];
  for (const batch of chunk(list, PARALLEL.assets)) {
    const part = await pipeline(
      batch,
      async (shot) => agent(s3Prompt(shot, attempt), { label: `S3 ${shot.shot_id}/asset`, phase: 'S3_assets', schema: SCHEMA_S3_SHOT }),
      async (result, shot) => normalizeShot(result, shot, attempt),
    );
    results.push(...part);
  }
  return results;
}

let assetResults = await generateShots(planned, 1);
// 失败重试：最多 allowRegenerate 轮（S3 单镜失败重试，不是全链路重跑）
for (let retry = 1; retry <= allowRegenerate; retry += 1) {
  const failed = assetResults.filter((item) => item.status === 'failed').map((item) => item.shot_id);
  if (failed.length === 0) break;
  const retryList = planned.filter((shot) => failed.includes(shot.shot_id));
  log(`S3 第 ${retry} 轮重试：${retryList.length} 镜（${retryList.map((s) => s.shot_id).join(', ')}）`);
  const again = await generateShots(retryList, retry + 1);
  const map = new Map(again.map((item) => [item.shot_id, item]));
  assetResults = assetResults.map((item) => (map.has(item.shot_id) && map.get(item.shot_id).status !== 'failed' ? map.get(item.shot_id) : item));
}

shots = assetResults;
actualSpent = assetResults.reduce((sum, item) => sum + num(item.cost_cny, 0), 0);

// manifest 汇总（唯一写 manifest 的 Agent，避免并发写冲突）
const skippedJson = JSON.stringify(skipped.map((shot) => ({
  shot_id: shot.shot_id, scene_id: shot.scene_id, duration_sec: shot.duration_sec, est_cost_cny: shot.est_cost_cny,
})));
const s3Merge = await agent([
  base('asset-director', 'S3 素材汇总（asset-director · manifest）'),
  '',
  '【任务】把每镜的分片结果合并成 manifest.json 与 commands.md（只有你写这两个文件，避免并发冲突）。',
  '',
  '1. 读本 run 下全部：',
  `   ${runDir}/30-assets/shot-<shotId>.json`,
  `   以及分镜总表 ${artifacts.shots_merged}（用于镜头顺序）。`,
  `2. 写 ${artifacts.manifest}，字段严格按契约 4.4：`,
  '   { run_id, dry_run, generated_at, shots: [每镜一条，含 shot_id/status/model/resolution/attempts/cost_cny/output_path/prompt_used/command/duration_sec/error?], total_cost_cny }',
  `   - run_id 必须等于 ${runId}；dry_run 必须等于 ${dryRun}。`,
  `   - shots 顺序与 ${artifacts.shots_merged} 的 shots 顺序一致。`,
  '   - total_cost_cny = 逐镜 cost_cny 之和（保留 2 位）。',
  dryRun
    ? '   - dry_run=true 时所有 status 必须是 mock、cost_cny 必须是 0；任何一条不符就如实报告 failed 并说明是哪条，禁止改数迎合。'
    : '   - status 只能是 ok|mock|failed，不得出现其他值。',
  `3. 额外写入被预算熔断跳过的镜头（不要把它们的 status 写成 ok/mock）：`,
  `   跳过清单：${skippedJson}`,
  '   每条写成 { shot_id, status: "failed", model: "budget-guard", resolution: "", attempts: 0, cost_cny: 0, output_path: "", prompt_used: "", command: "", duration_sec, error: "budget_guard_stop: 预估成本将超过预算熔断线，未发起生成" }。',
  `4. 写 ${artifacts.commands}：真实可执行的命令清单（每镜一条：命令 / 输入首帧 / 输出路径 / 预估成本），供 dry_run 结束后人工或脚本真实出片。`,
  '   命令必须可直接复制执行（密钥用环境变量占位）。',
  '',
  '【结构化返回】各计数与 total_cost_cny。',
  '',
  discipline('asset-director'),
].join('\n'), { label: 'S3 manifest 汇总', phase: 'S3_assets', schema: SCHEMA_S3_MERGE });

if (!s3Merge) return abortAt('S3_assets', 'asset-director', '30-assets/manifest.json', 'S3 manifest 汇总 Agent 未返回结构化结果');
actualSpent = num(s3Merge.total_cost_cny, actualSpent);
const failedShots = shots.filter((item) => item.status === 'failed');
const s3Ok = failedShots.length === 0 && actualSpent <= stopLine && (dryRun || skipped.length === 0);
gate.G3_assets = s3Ok ? 'pass' : 'fail';
pushStage('S3_assets', s3Ok ? 'done' : 'failed', 'asset-director', '30-assets/manifest.json',
  `${s3Merge.shot_count} 镜：ok=${s3Merge.ok_count} mock=${s3Merge.mock_count} failed=${s3Merge.failed_count}；成本 ¥${s3Merge.total_cost_cny}/${stopLine} 熔断线；跳过 ${skipped.length} 镜`);
if (!s3Ok) {
  return abortAt('S3_assets', 'asset-director', '30-assets/manifest.json',
    `S3 门禁未通过：failed=${s3Merge.failed_count} 镜${skipped.length ? `，预算熔断跳过 ${skipped.length} 镜` : ''}${actualSpent > stopLine ? `，成本 ¥${actualSpent} 超过熔断线 ¥${stopLine}` : ''}`);
}
log(`✔ S3 通过：${s3Merge.shot_count} 镜（ok=${s3Merge.ok_count} / mock=${s3Merge.mock_count}），成本 ¥${s3Merge.total_cost_cny}`);

// ---------------------------------------------------------------------------
// S4 · 内容自检（三维并行 + 汇总；revise 时只回灌 regen_shots）
// ---------------------------------------------------------------------------
phase('S4_review');
log('S4 启动：story / visual / platform 三维并行自检');

function reviewPrompt(dimension) {
  const names = { story: '故事/剧本维度', visual: '画面/视觉维度', platform: '平台/合规维度' };
  const focus = {
    story: '人物动机是否成立、反转是否有铺垫、节奏是否拖、台词是否口语、情绪曲线是否完整（对照 10-script.json 与 20-shots.json）',
    visual: '镜头语言是否连贯、景别/运镜是否服务叙事、人物与服装/光线是否前后一致、首帧提示词是否足够具体、是否有不可拍的抽象描述（对照 20-shots/*.json 与 manifest）',
    platform: '竖屏 9:16、时长、开头 3 秒钩子、标题与文案合规（无违规词/绝对化用语/医疗金融误导）、字幕与配音可行性、平台算法友好度（对照 publish 前的素材与 brief.platform）',
  };
  return [
    base('qc-reviewer', `S4 内容自检（qc-reviewer · ${names[dimension]}）`),
    '',
    `【本次只审查一个维度：${dimension}】${focus[dimension]}`,
    `【这是第 ${reviewRound} 轮自检】`,
    '',
    '【输入（全部必读）】',
    `- 契约：${CONTRACT} 第 4.5 节（review.json 字段与 pass/revise 规则）`,
    `- brief：${artifacts.brief}`,
    `- 剧本：${artifacts.script}`,
    `- 分镜总表：${artifacts.shots_merged}；分场文件目录：${runDir}/20-shots/`,
    `- 素材 manifest：${artifacts.manifest}（注意 status：dry_run 下全是 mock，**没有真实视频文件**）`,
    '',
    '【输出（绝对路径，只写这一个文件）】',
    `- ${runDir}/40-review/${dimension}.md（中文审查报告：结论、评分理由、问题清单、修改建议）`,
    '',
    '【打分规则（0-10，整数或半分）】',
    `- ≥${SCORE_MIN} = 通过该维度；任何 <${SCORE_MIN} 必须 verdict=revise。`,
    '- 问题分级：high=必须改（人物/剧情崩塌、不可拍、平台违规、事实错误）；medium=建议改；low=锦上添花。',
    '- 每条 issue 必须能给到 shot_id（无法定位到镜头时写 "global"）；fix 必须可执行（改提示词/改镜头/改台词）。',
    '',
    dryRun
      ? '【dry_run 诚实性要求】素材是 mock，没有真实视频。画面维度只能基于分镜提示词、首帧要求、镜头参数做「可拍性审查」，并必须在报告里写明「未生成真实视频，画面结论为提示词级审查」。严禁声称看过画面/看过成片。'
      : '【真实素材审查】先核对 manifest 中 status=ok 的镜头文件是否真实存在（用 pwsh/read 检查 output_path），不存在的按 high issue 记。',
    '',
    `【结构化返回】dimension="${dimension}"、score、pass、issues[{shot_id,severity,issue,fix}]、blocking（high issue 的一句话清单）、notes。`,
    `platform 维度额外返回 publish_ready（0-10，对发布包可行性的评分）。`,
    '',
    discipline('qc-reviewer'),
  ].join('\n');
}

function aggregateReview(reports) {
  const get = (dim) => reports.find((item) => item && item.dimension === dim) || null;
  const story = get('story');
  const visual = get('visual');
  const platform = get('platform');
  const scores = {
    story: num(story?.score, 0),
    visual: num(visual?.score, 0),
    compliance: num(platform?.score, 0),
    publish_ready: num(platform?.publish_ready, num(platform?.score, 0)),
  };
  const issues = [];
  for (const report of [story, visual, platform]) {
    if (!report) continue;
    for (const issue of Array.isArray(report.issues) ? report.issues : []) {
      issues.push({
        shot_id: String(issue.shot_id || 'global'),
        severity: issue.severity === 'high' ? 'high' : issue.severity === 'medium' ? 'medium' : 'low',
        issue: String(issue.issue || ''),
        fix: String(issue.fix || ''),
      });
    }
  }
  const blocking = [];
  for (const report of [story, visual, platform]) {
    if (!report) continue;
    for (const item of Array.isArray(report.blocking) ? report.blocking : []) blocking.push(String(item));
  }
  const high = issues.filter((issue) => issue.severity === 'high');
  const low = ['story', 'visual', 'compliance', 'publish_ready'].filter((key) => scores[key] < SCORE_MIN);
  const verdict = high.length > 0 || low.length > 0 || !story || !visual || !platform ? 'revise' : 'pass';
  const regen = [];
  for (const issue of high) {
    if (issue.shot_id && issue.shot_id !== 'global' && !regen.includes(issue.shot_id)) regen.push(issue.shot_id);
  }
  return { verdict, scores, issues, blocking, high, regen, low };
}

async function runReviewRound() {
  reviewRound += 1;
  const dims = ['story', 'visual', 'platform'];
  const reports = await parallel(dims.map((dim) => async () =>
    agent(reviewPrompt(dim), { label: `S4 ${dim}/qc`, phase: 'S4_review', schema: SCHEMA_REVIEW })));
  const agg = aggregateReview(reports);
  const reviewJson = {
    verdict: agg.verdict,
    scores: agg.scores,
    blocking: agg.blocking,
    issues: agg.issues,
    regen_shots: agg.regen,
    reviewed_at: null,
    review_round: reviewRound,
    mode: dryRun ? 'prompt-level-review (dry_run)' : 'frame-level-review',
  };
  const aggAgent = await agent([
    base('qc-reviewer', 'S4 自检汇总（qc-reviewer · 汇总）'),
    '',
    '【任务】把三个维度的审查报告合并成 review.json。**verdict 与 scores 由流水线核算并已给出，你必须原样写入，不得改写**。',
    '',
    `【已核算结论（原样写入）】${JSON.stringify(reviewJson)}`,
    `【三维结构化结果（供你整理 issues 用）】${JSON.stringify(reports.filter(Boolean))}`,
    '',
    '【输出（绝对路径，只写这两个文件）】',
    `- ${artifacts.review}（字段严格按契约 4.5：verdict/scores/blocking/issues/regen_shots；可加 reviewed_at、review_round、mode）`,
    `- ${runDir}/40-review/summary.md（中文汇总：三维结论、评分表、blocking 项、regen_shots、下一步建议）`,
    '',
    '【规则】',
    `- verdict=revise 当且仅当：存在 high issue，或任一分数 <${SCORE_MIN}。你不得把 revise 改成 pass。`,
    '- issues 合并三维全部问题（去重），保留 shot_id/severity/issue/fix。',
    '- regen_shots = 有 high issue 的镜头 shot_id（global 不计入）。',
    `- reviewed_at 用当前 UTC 时间 ISO 字符串。`,
    '',
    discipline('qc-reviewer'),
  ].join('\n'), { label: 'S4 汇总/qc-aggregate', phase: 'S4_review', schema: SCHEMA_REVIEW_AGG });
  return { agg, aggAgent };
}

let reviewOut = await runReviewRound();
reviewVerdict = reviewOut.agg.verdict;
reviewScores = reviewOut.agg.scores;
artifacts.regen_shots = reviewOut.agg.regen;

// revise → 只回灌 regen_shots 到 S3，不重跑全链路
while (reviewVerdict === 'revise' && reviewOut.agg.regen.length > 0 && reviewRound < MAX_REVIEW_ROUNDS) {
  const regenIds = reviewOut.agg.regen.filter((id) => flatShots.some((shot) => shot.shot_id === id));
  log(`S4 判 revise，回灌 S3 重出 ${regenIds.length} 镜：${regenIds.join(', ')}`);
  const regenList = flatShots.filter((shot) => regenIds.includes(shot.shot_id));
  const regenerated = await generateShots(regenList, 2);
  const map = new Map(regenerated.map((item) => [item.shot_id, item]));
  shots = shots.map((item) => (map.has(item.shot_id) ? map.get(item.shot_id) : item));
  const regenMerge = await agent([
    base('asset-director', 'S3 素材汇总（回灌重出后合并）'),
    '',
    `【任务】重出镜头已更新：${regenIds.join(', ')}。重新生成 manifest.json（读全部 shot-*.json，不要漏掉未重出的镜头）。`,
    `- 写 ${artifacts.manifest}（字段同前，run_id=${runId}，dry_run=${dryRun}）`,
    `- 同时更新 ${artifacts.commands} 中这些镜头的命令与输出路径。`,
    '【结构化返回】各计数与 total_cost_cny。',
    '',
    discipline('asset-director'),
  ].join('\n'), { label: 'S3 回灌后 manifest 汇总', phase: 'S3_assets', schema: SCHEMA_S3_MERGE });
  if (regenMerge) actualSpent = num(regenMerge.total_cost_cny, actualSpent);
  reviewOut = await runReviewRound();
  reviewVerdict = reviewOut.agg.verdict;
  reviewScores = reviewOut.agg.scores;
  artifacts.regen_shots = reviewOut.agg.regen;
}

const reviewOk = reviewVerdict === 'pass';
gate.G4_review = reviewVerdict;
pushStage('S4_review', reviewOk ? 'done' : 'failed', 'qc-reviewer', '40-review/review.json',
  `第 ${reviewRound} 轮 verdict=${reviewVerdict} / story=${reviewScores.story} visual=${reviewScores.visual} compliance=${reviewScores.compliance} publish_ready=${reviewScores.publish_ready}`);
if (!reviewOk) {
  log(`S4 判 revise（regen_shots=${JSON.stringify(artifacts.regen_shots)}）→ 不进入 S5`);
  pushStage('S5_publish', 'skipped', 'publisher', '50-publish/publish.json', 'S4 门禁未通过（revise），发布阶段不执行');
  gate.G5_publish = 'blocked';
  await finalize(false);
  return finish();
}
log(`✔ S4 通过：story=${reviewScores.story} visual=${reviewScores.visual} compliance=${reviewScores.compliance} publish_ready=${reviewScores.publish_ready}`);

// ---------------------------------------------------------------------------
// S5 · 发布
// ---------------------------------------------------------------------------
phase('S5_publish');
log('S5 启动：publisher 写发布包');

const publishOut = await agent([
  base('publisher', 'S5 发行（publisher）'),
  '',
  '【前置】S4 自检已 pass（verdict=pass），可以产出发布包。',
  '',
  '【输入】',
  `- brief：${artifacts.brief}（平台、画幅、时长、受众）`,
  `- 剧本：${artifacts.script}；分镜：${artifacts.shots_merged}`,
  `- 自检结论：${artifacts.review}`,
  `- manifest：${artifacts.manifest}（dry_run=${dryRun}，素材为 mock：发布包里不得写「已生成成片」）`,
  `- 契约：${CONTRACT} 第 4.6 节`,
  '',
  '【输出（绝对路径）】',
  `- ${artifacts.publish}（字段严格按契约 4.6：platform/title_options/description/hashtags/cover{prompt,text}/best_time/duration_sec/checklist[{item,ok}]/status）`,
  `- ${runDir}/50-publish/publish.md（发布包：标题候选 3 个、80 字内文案、话题标签、封面提示词与封面大字、发布时间建议、发布前人工清单）`,
  '',
  '【硬约束】',
  '1. title_options 至少 1 个，每个 ≤ 20 字（越短越好，前 3 字要有钩子）。',
  '2. description ≤ 80 字，口语，不剧透反转。',
  '3. hashtags 3-6 个，与平台调性一致，不带违规词。',
  '4. checklist 至少 4 项，且每项必须真实成立才写 ok:true：竖屏 9:16、开头 3 秒钩子、字幕/配音对齐方案、无违规词与无版权音乐。',
  '   dry_run 下「成片文件」尚未生成 —— 清单里请写「素材交付方式（dry_run 命令清单已就绪）」并如实 ok，不要声称成片已存在。',
  '5. status：checklist 全 true → "ready"；否则 "blocked"。',
  `6. duration_sec 用 brief 的 ${durationSec}（与 final 成片目标一致）。`,
  '',
  '【结构化返回】status/title/platform/checklist_ok/duration_sec/notes。',
  '',
  readDefaults(),
  '',
  discipline('publisher'),
].join('\n'), { label: 'S5 发布/publisher', phase: 'S5_publish', schema: SCHEMA_PUBLISH });

const publishOk = !!publishOut && publishOut.status === 'ready' && publishOut.checklist_ok === true;
gate.G5_publish = publishOk ? 'pass' : 'fail';
pushStage('S5_publish', publishOk ? 'done' : 'failed', 'publisher', '50-publish/publish.json',
  publishOut ? `status=${publishOut.status} / title=${publishOut.title} / checklist_ok=${publishOut.checklist_ok}` : 'publisher 未返回结构化结果');
if (publishOk) log(`✔ S5 通过：${publishOut.title}`);

// ---------------------------------------------------------------------------
// 收尾 · producer 写 run.json / 99-summary.json + 跑 validate-run.mjs
// ---------------------------------------------------------------------------
async function finalize(ok) {
  const finalStages = stages.map((stage) => ({
    id: stage.id,
    status: stage.status,
    agent: stage.agent,
    artifact: stage.artifact,
    detail: stage.detail,
  }));
  const stagePayload = JSON.stringify(finalStages);
  const gatePayload = JSON.stringify(gate);
  const summaryPrompt = [
    base('producer', '收尾制片（producer · run.json / 99-summary.json）'),
    '',
    '【任务】把本次 run 的终态写入 run.json 与 99-summary.json，然后跑校验脚本。只写这两个文件 + 允许执行 validate 脚本。',
    '',
    `【run 目录】${runDir}`,
    `【runId】${runId}　【dry_run】${dryRun}　【预算】cap=¥${budgetCap} / 熔断线=¥${stopLine} / 预估消耗=¥${round2(estSpent)} / 实际消耗=¥${round2(actualSpent)}`,
    `【阶段终态（原样写入）】${stagePayload}`,
    `【门禁（原样写入）】${gatePayload}`,
    `【S4 自检】verdict=${reviewVerdict}，scores=${JSON.stringify(reviewScores)}，轮数=${reviewRound}，regen_shots=${JSON.stringify(artifacts.regen_shots ?? [])}`,
    `【镜头统计】计划 ${shotPlan.length} 镜 / 已处理 ${shots.length} 镜 / 预算熔断跳过 ${skippedShots.length} 镜`,
    '',
    '步骤：',
    '1. 写 run.json（契约 4.7）：{ run_id, mode:"workflow", dry_run, started_at, finished_at, stages:[{id,status,agent,artifact,detail}], budget:{cap_cny,spent_cny,est_cny}, gate }。',
    '   - started_at/finished_at 用 ISO 时间；spent_cny 用上面「实际消耗」，est_cny 用「预估消耗」。',
    '2. 写 99-summary.json：{ run_id, mode:"workflow", dry_run, ok, verdict, title, duration_target_sec, stages, gate, budget, counts:{scenes,shots,shots_failed,shots_skipped_by_budget}, review:{verdict,scores,rounds,regen_shots}, artifacts:{各工件绝对路径}, skipped_shots, known_limits, finished_at }。',
    `   - ok=${ok === true}；verdict="${reviewVerdict}"；标题用 ${artifacts.brief} 的 title。`,
    '   - known_limits 至少写：dry_run 下无真实视频；发布动作未自动执行；S2/S3 扇出为分批并行。',
    '3. 运行校验并原样带回结果（不要修改工件来迎合校验）：',
    `   cd "${ROOT}" ; node "${ASSETS}/scripts/validate-run.mjs" "${runDir}"`,
    '   把退出码写入 validate_exit_code，最后 5 行输出写入 validate_tail，退出码为 0 则 validate_ok=true；',
    '   如果 FAIL，如实记录，不要为了让校验通过而删除文件或改数据。',
    '',
    discipline('producer'),
  ].join('\n');

  const finalResult = await agent(summaryPrompt, { label: 'FIN 收尾/producer', phase: 'S5_publish', schema: SCHEMA_FINAL });
  artifacts.finalize = finalResult
    ? { run_json_ok: finalResult.run_json_ok, summary_ok: finalResult.summary_ok, validate_ok: finalResult.validate_ok, validate_exit_code: finalResult.validate_exit_code, validate_tail: String(finalResult.validate_tail || '').slice(-1200) }
    : null;
  return finalResult;
}

const final = await finalize(reviewVerdict === 'pass' && gate.G5_publish !== 'fail');
log(final && final.validate_ok ? '✔ 收尾完成：validate-run PASS' : '⚠ 收尾完成，但 validate-run 未 PASS（详见返回摘要与 99-summary.json）');

// ---------------------------------------------------------------------------
// 返回结构化摘要
// ---------------------------------------------------------------------------
return finish();
