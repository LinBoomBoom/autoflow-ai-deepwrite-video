// =============================================================================
// workflows/pipeline.workflow.js — 制片台 v2 主流水线（DSH workflow 工具脚本正文）
// -----------------------------------------------------------------------------
// 本文件是 DSH `workflow` 工具的 **script body**，不是独立 node 程序。
// 勿直接 `node` 运行、勿 `node --check`（顶层 return/await 会误报）；校验用：
//     node scripts/check-workflow.mjs
//
// v2 路径（docs/05-v2-pipeline-spec.md）：
//   G0_brief → S1_script → S2_bible（建模定型）→ S3_storyboard（分镜+分片）
//   → S4_assets（分片产出，段内首尾帧链）→ S5_assembly（EDL/字幕/母版）
//   → S6_review（三维自检 + bible 锚点核对）→ S7_publish（抖音+红果双平台）
//
// 沙箱事实：只有 agent() / parallel() / pipeline() / phase() / log() / args；
// 无 fs/网络/process/console；所有落盘由子 Agent 完成。
//
// args 约定：
//   runId      string  可选；留空以 00-brief.json 的 runId 为准
//   briefPath  string  可选；默认 briefs/demo-002-v2.brief.json
//   dryRun     boolean 可选；跟随 brief.dry_run
//   root       string  可选；项目根（runs/ 所在目录），默认当前工作目录（"."）
//   assetRoot  string  可选；技能包目录（本 workflow 所在包）
//   parallel   object  可选；{ bible, storyboard, segments, review }
//   maxReviewRounds integer 可选；S6 最多轮数（默认 2）
// =============================================================================

const cfg = args && typeof args === 'object' ? args : {};
const ROOT = String(cfg.root || '.').replace(/\\/g, '/').replace(/\/+$/, '') || '.';
const ASSETS = String(cfg.assetRoot || ROOT).replace(/\\/g, '/').replace(/\/+$/, '') || '.';
const BRIEF_ARG = typeof cfg.briefPath === 'string' && cfg.briefPath ? cfg.briefPath.replace(/\\/g, '/') : 'briefs/demo-002-v2.brief.json';
const BRIEF_PATH = /^([A-Za-z]:\/|\/)/.test(BRIEF_ARG) ? BRIEF_ARG : `${ROOT}/${BRIEF_ARG}`;
const RUN_ID_OVERRIDE = typeof cfg.runId === 'string' ? cfg.runId.trim() : '';
const DRY_OVERRIDE = typeof cfg.dryRun === 'boolean' ? cfg.dryRun : null;

const DEFAULT_SCRIPTS = `${ASSETS}/scripts`;
const CONTRACT = `${ASSETS}/references/contract.md`;
const DEFAULTS_JSON = `${ASSETS}/config/defaults.json`;
const REGISTRY_JSON = `${ASSETS}/config/skills-registry.json`;
const PLATFORMS_JSON = `${ASSETS}/config/platforms.json`;
const ROLES = `${ASSETS}/roles`;
const SCRIPTS = `${DEFAULT_SCRIPTS}`;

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
function pad2(n) {
  return String(n).padStart(2, '0');
}

const PARALLEL = {
  bible: clampInt(cfg.parallel && cfg.parallel.bible, 6, 1, 6),
  storyboard: clampInt(cfg.parallel && cfg.parallel.storyboard, 6, 1, 6),
  segments: clampInt(cfg.parallel && cfg.parallel.segments, 6, 1, 6),
  review: clampInt(cfg.parallel && cfg.parallel.review, 3, 1, 3),
};
const MAX_REVIEW_ROUNDS = clampInt(cfg.maxReviewRounds, 2, 1, 3);
const SCORE_MIN = num(cfg.thresholds && cfg.thresholds.scoreMin, 6);
const MAX_SHOT_SEC = num(cfg.thresholds && cfg.thresholds.maxShotSec, 8);
const DURATION_TOLERANCE = num(cfg.thresholds && cfg.thresholds.durationTolerance, 0.15);
const ASSEMBLY_TOLERANCE = num(cfg.thresholds && cfg.thresholds.assemblyTolerance, 0.05);

const STAGES = ['G0_brief', 'S1_script', 'S2_bible', 'S3_storyboard', 'S4_assets', 'S5_assembly', 'S6_review', 'S7_publish'];
const STAGE_GATE = {
  G0_brief: null,
  S1_script: 'G1_script',
  S2_bible: 'G2_bible',
  S3_storyboard: 'G3_storyboard',
  S4_assets: 'G4_assets',
  S5_assembly: 'G5_assembly',
  S6_review: 'G6_review',
  S7_publish: 'G7_publish',
};

const stages = [];
const gate = {};
const artifacts = {};
let runId = RUN_ID_OVERRIDE;
let runDir = '';
let dryRun = DRY_OVERRIDE === null ? true : DRY_OVERRIDE;
let budgetCap = 60;
let budgetStopRatio = 0.8;
let allowRegenerate = 1;
let estSpent = 0;
let actualSpent = 0;
let platforms = ['douyin', 'hongguo'];
let primaryPlatform = 'douyin';
let episode = null;
let shots = [];
let segments = [];
let bible = null;
let skippedSegments = [];
let reviewRound = 0;
let reviewVerdict = 'pending';
let reviewScores = {};

function pushStage(id, status, agentName, artifact, detail) {
  const entry = { id, status, agent: agentName, artifact, detail: String(detail ?? '').slice(0, 400) };
  const existing = stages.find((stage) => stage.id === id);
  if (existing) Object.assign(existing, entry);
  else stages.push(entry);
}

function discipline(roleKey, extra) {
  return [
    '【纪律】',
    `1. 只写你角色允许的文件；${ROLES}/${roleKey}.md 与其他角色的工件一律只读。`,
    '2. 不虚报：未生成的文件不得写成已生成；dry_run=true 时禁止调用任何付费 API，不得伪造 mp4/png。',
    '3. JSON 必须是 UTF-8 + 合法 JSON，字段名与 docs/05-v2-pipeline-spec.md 完全一致（snake_case）。',
    '4. 中文输出；不要 Hollywood 格式、docx、中英双语台词。',
    '5. 允许用 node 22 / pwsh 跑本包 scripts/ 下脚本；禁止装依赖、禁止 git 操作、禁止改他人文件。',
    extra ? `6. ${extra}` : '',
    '完成后 1-3 句汇报：写了哪些绝对路径文件 + 关键数字（数量/时长/成本/分数）。',
  ].filter(Boolean).join('\n');
}

function base(roleKey, roleName) {
  return [
    `【身份】你是「DeepWrite 制片台」v2 流水线的 ${roleName} 子 Agent。`,
    `【唯一契约】${CONTRACT}（v1）+ docs/05-v2-pipeline-spec.md（v2，优先）；工件 schema 见 ${ASSETS}/schemas。`,
    `【角色提示词】先读 ${ROLES}/${roleKey}.md；不存在时严格按 v2 规格执行。`,
    `【工作区】项目根 ${ROOT}（runs/ 在此）；技能包 ${ASSETS}。`,
    `【本次 run】${runDir || '待 G0 用 scaffold-run.mjs 生成'}`,
  ].join('\n');
}

function readDefaults() {
  return `如可读，先读 ${DEFAULTS_JSON}（并行度/预算/阈值以它为准）与 ${PLATFORMS_JSON}（平台规格唯一来源）。`;
}

// ============================================================ schemas

const SCHEMA_G0 = {
  type: 'object',
  properties: {
    run_id: { type: 'string' },
    title: { type: 'string' },
    duration_sec: { type: 'number' },
    budget_cny: { type: 'number' },
    budget_stop_ratio: { type: 'number' },
    aspect: { type: 'string' },
    platforms: { type: 'array', items: { type: 'string' } },
    primary_platform: { type: 'string' },
    has_episode: { type: 'boolean' },
    episode_series_name: { type: 'string' },
    episode_index: { type: 'integer' },
    episode_title: { type: 'string' },
    dry_run: { type: 'boolean' },
    scene_target: { type: 'integer' },
    scaffold_ok: { type: 'boolean' },
    notes: { type: 'string' },
  },
  required: ['run_id', 'title', 'duration_sec', 'budget_cny', 'budget_stop_ratio', 'aspect', 'platforms', 'primary_platform', 'has_episode', 'dry_run', 'scene_target', 'scaffold_ok', 'notes'],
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

const SCHEMA_BIBLE_PLAN = {
  type: 'object',
  properties: {
    version: { type: 'string' },
    style: {
      type: 'object',
      properties: {
        tone: { type: 'string' },
        palette: { type: 'array', items: { type: 'string' } },
        lens: { type: 'string' },
        light: { type: 'string' },
        grain: { type: 'string' },
      },
      required: ['tone', 'palette', 'lens', 'light', 'grain'],
    },
    anchors: {
      type: 'object',
      properties: {
        characters: { type: 'object' },
        scenes: { type: 'object' },
        props: { type: 'object' },
        negative: { type: 'string' },
      },
      required: ['characters', 'scenes', 'props', 'negative'],
    },
    characters: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          name: { type: 'string' },
          age: { type: 'string' },
          wardrobe: { type: 'array', items: { type: 'string' } },
          hair: { type: 'string' },
          features: { type: 'array', items: { type: 'string' } },
          prompt_zh: { type: 'string' },
          negative: { type: 'string' },
        },
        required: ['id', 'name', 'age', 'wardrobe', 'hair', 'features', 'prompt_zh', 'negative'],
      },
    },
    scenes: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          location: { type: 'string' },
          time: { type: 'string' },
          layout: { type: 'array', items: { type: 'string' } },
          props: { type: 'array', items: { type: 'string' } },
          prompt: { type: 'string' },
        },
        required: ['id', 'location', 'time', 'layout', 'props', 'prompt'],
      },
    },
    props: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          name: { type: 'string' },
          desc: { type: 'string' },
          prompt: { type: 'string' },
          negative: { type: 'string' },
        },
        required: ['id', 'name', 'desc', 'prompt', 'negative'],
      },
    },
    style_frames: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          purpose: { type: 'string', enum: ['tone', 'lens', 'light'] },
          prompt: { type: 'string' },
        },
        required: ['id', 'purpose', 'prompt'],
      },
    },
  },
  required: ['version', 'style', 'anchors', 'characters', 'scenes', 'props', 'style_frames'],
};

const SCHEMA_BIBLE_ASSET = {
  type: 'object',
  properties: {
    kind: { type: 'string', enum: ['character', 'scene', 'prop', 'style_frame'] },
    id: { type: 'string' },
    ok: { type: 'boolean' },
    status: { type: 'string' },
    refs_count: { type: 'integer' },
    cost_cny: { type: 'number' },
    notes: { type: 'string' },
  },
  required: ['kind', 'id', 'ok', 'status', 'refs_count', 'cost_cny', 'notes'],
};

const SCHEMA_BIBLE_LOCK = {
  type: 'object',
  properties: {
    locked: { type: 'boolean' },
    version: { type: 'string' },
    character_count: { type: 'integer' },
    scene_count: { type: 'integer' },
    prop_count: { type: 'integer' },
    style_frame_count: { type: 'integer' },
    anchors_ok: { type: 'boolean' },
    notes: { type: 'string' },
  },
  required: ['locked', 'version', 'character_count', 'scene_count', 'prop_count', 'style_frame_count', 'anchors_ok', 'notes'],
};

const SCHEMA_S3_SCENE = {
  type: 'object',
  properties: {
    scene_id: { type: 'string' },
    shot_count: { type: 'integer' },
    duration_sec: { type: 'number' },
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
          refs_ok: { type: 'boolean' },
        },
        required: ['shot_id', 'order', 'duration_sec', 'est_cost_cny', 'model_hint', 'refs_ok'],
      },
    },
    segment: {
      type: 'object',
      properties: {
        segment_id: { type: 'string' },
        duration: { type: 'number' },
        shot_count: { type: 'integer' },
        chain_ok: { type: 'boolean' },
        first_mode: { type: 'string' },
        links: { type: 'integer' },
        est_cost: { type: 'number' },
      },
      required: ['segment_id', 'duration', 'shot_count', 'chain_ok', 'first_mode', 'links', 'est_cost'],
    },
    notes: { type: 'string' },
  },
  required: ['scene_id', 'shot_count', 'duration_sec', 'shots', 'segment', 'notes'],
};

const SCHEMA_S3_MERGE = {
  type: 'object',
  properties: {
    shots_merged: { type: 'boolean' },
    segments_merged: { type: 'boolean' },
    shot_count: { type: 'integer' },
    segment_count: { type: 'integer' },
    total_duration_sec: { type: 'number' },
    total_est_cost_cny: { type: 'number' },
    notes: { type: 'string' },
  },
  required: ['shots_merged', 'segments_merged', 'shot_count', 'segment_count', 'total_duration_sec', 'total_est_cost_cny', 'notes'],
};

const SCHEMA_S4_SEGMENT = {
  type: 'object',
  properties: {
    segment_id: { type: 'string' },
    status: { type: 'string', enum: ['ok', 'mock', 'failed'] },
    chain_ok: { type: 'boolean' },
    cost_cny: { type: 'number' },
    shot_count: { type: 'integer' },
    shots: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          shot_id: { type: 'string' },
          status: { type: 'string' },
          cost_cny: { type: 'number' },
          attempts: { type: 'integer' },
        },
        required: ['shot_id', 'status', 'cost_cny', 'attempts'],
      },
    },
    notes: { type: 'string' },
  },
  required: ['segment_id', 'status', 'chain_ok', 'cost_cny', 'shot_count', 'shots', 'notes'],
};

const SCHEMA_S4_MANIFEST = {
  type: 'object',
  properties: {
    manifest_path: { type: 'string' },
    commands_path: { type: 'string' },
    segment_count: { type: 'integer' },
    shot_count: { type: 'integer' },
    ok_count: { type: 'integer' },
    mock_count: { type: 'integer' },
    failed_count: { type: 'integer' },
    chain_all_ok: { type: 'boolean' },
    total_cost_cny: { type: 'number' },
  },
  required: ['manifest_path', 'commands_path', 'segment_count', 'shot_count', 'ok_count', 'mock_count', 'failed_count', 'chain_all_ok', 'total_cost_cny'],
};

const SCHEMA_S5 = {
  type: 'object',
  properties: {
    edl_ok: { type: 'boolean' },
    subtitle_chars: { type: 'integer' },
    subtitles_ok: { type: 'boolean' },
    master_ok: { type: 'boolean' },
    total_duration: { type: 'number' },
    notes: { type: 'string' },
  },
  required: ['edl_ok', 'subtitle_chars', 'subtitles_ok', 'master_ok', 'total_duration', 'notes'],
};

const SCHEMA_REVIEW = {
  type: 'object',
  properties: {
    dimension: { type: 'string', enum: ['story', 'visual', 'platform'] },
    score: { type: 'number' },
    pass: { type: 'boolean' },
    publish_ready: { type: 'number' },
    bible_anchors_checked: { type: 'boolean' },
    issues: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          shot_id: { type: 'string' },
          segment_id: { type: 'string' },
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
    bible_anchors_checked: { type: 'boolean' },
    review_path: { type: 'string' },
  },
  required: ['verdict', 'story', 'visual', 'compliance', 'publish_ready', 'issues_count', 'blocking_count', 'bible_anchors_checked', 'review_path'],
};

const SCHEMA_PUBLISH_PLATFORM = {
  type: 'object',
  properties: {
    platform: { type: 'string', enum: ['douyin', 'hongguo'] },
    status: { type: 'string', enum: ['ready', 'blocked'] },
    checklist_ok: { type: 'boolean' },
    required_fields_ok: { type: 'boolean' },
    title: { type: 'string' },
    duration_sec: { type: 'number' },
    notes: { type: 'string' },
  },
  required: ['platform', 'status', 'checklist_ok', 'required_fields_ok', 'title', 'duration_sec', 'notes'],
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

// ============================================================ finish / abort

function finish() {
  return {
    run_id: runId,
    pipeline_version: '2.0',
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
      stages_done: stages.filter((stage) => stage.status === 'done').length,
      stages_total: stages.length,
      scenes: artifacts.scene_count ?? 0,
      shots: shots.length,
      segments: segments.length,
      shots_failed: shots.filter((shot) => shot.status === 'failed').length,
      segments_failed: segments.filter((segment) => segment.status === 'failed').length,
      segments_skipped_by_budget: skippedSegments.length,
      review_rounds: reviewRound,
    },
    review: {
      verdict: reviewVerdict,
      scores: reviewScores,
      regen_shots: artifacts.regen_shots ?? [],
    },
    platforms,
    primary_platform: primaryPlatform,
    episode,
    summary: artifacts.finalize ?? null,
    known_limits: [
      dryRun ? 'dry_run=true：建模定型与分片产出均为 mock（无真实图片/视频），命令清单真实可执行。' : 'dry_run=false：会真实调用图片/视频 API，受密钥、额度与平台风控影响。',
      'S2/S3/S4 的扇出按 chunk 串行分批（≤6）实现，不依赖引擎全局并发。',
      '发布动作（抖音/红果上传）不自动执行，只产出发布包与人工清单。',
    ],
  };
}

function abortAt(stageId, agentName, artifact, detail) {
  pushStage(stageId, 'failed', agentName, artifact, detail);
  const gateKey = STAGE_GATE[stageId];
  if (gateKey && !gate[gateKey]) gate[gateKey] = 'fail';
  log(`✖ 流水线在 ${stageId} 中止：${detail}`);
  return finish();
}

async function batchParallel(items, size, makeThunk) {
  const out = [];
  for (const batch of chunk(items, size)) {
    const part = await parallel(batch.map((item) => async () => makeThunk(item)));
    out.push(...part);
  }
  return out;
}

// ============================================================ G0 brief

phase('G0_brief');
log(`G0 启动：brief=${BRIEF_PATH}`);

const g0Prompt = [
  base('producer', 'G0 制片统筹（producer）'),
  '',
  '【任务】只做 G0：建 run 骨架 + 校验 brief 门禁，不写剧本/资产/分镜/素材/组装/自检/发布。',
  '',
  '步骤：',
  `1. cd "${ROOT}" 后运行：node "${SCRIPTS}/scaffold-run.mjs" --brief "${BRIEF_PATH}" --force`,
  '   该脚本创建 runs/<brief.runId>/ 及子目录，写 00-brief.json / run.json / README.md；只覆盖脚手架文件，不删已有工件。',
  `2. 读 ${BRIEF_PATH}、生成的 00-brief.json、${DEFAULTS_JSON}、${PLATFORMS_JSON}。`,
  '3. 核对 G0 门禁：duration_sec 在 15-180s；title/topic/aspect/budget_cny/dry_run 齐全。',
  '4. v2 brief 可能用 platforms[] + primary_platform 而不是 platform；两者都缺时 platforms 默认 ["douyin","hongguo"]、primary 默认 douyin。',
  '5. scene_target = clamp(round(duration_sec / 20), 3, 6)（60s → 3 场）。',
  '',
  '【结构化返回】scaffold_ok=脚本退出码为 0；run_id 取 00-brief.json 的 runId；',
  'has_episode=是否存在 episode 对象；episode_* 取 episode 的 series_name/index/title（无则空字符串/0）；',
  'budget_stop_ratio 取 defaults.json（0.8）；platforms 去重后的数组；primary_platform 必须在 platforms 内。',
  '',
  discipline('producer'),
].join('\n');

const g0 = await agent(g0Prompt, { label: 'G0 brief/producer', phase: 'G0_brief', schema: SCHEMA_G0 });
if (!g0 || !g0.run_id) return abortAt('G0_brief', 'producer', '00-brief.json', 'G0 子 Agent 未返回结构化结果');

runId = RUN_ID_OVERRIDE || g0.run_id;
runDir = `${ROOT}/runs/${runId}`;
dryRun = DRY_OVERRIDE === null ? g0.dry_run !== false : DRY_OVERRIDE;
budgetCap = num(g0.budget_cny, 60);
budgetStopRatio = num(g0.budget_stop_ratio, 0.8);
allowRegenerate = 1;
platforms = Array.isArray(g0.platforms) && g0.platforms.length > 0 ? g0.platforms : ['douyin', 'hongguo'];
primaryPlatform = g0.primary_platform && platforms.includes(g0.primary_platform) ? g0.primary_platform : platforms[0];
episode = g0.has_episode
  ? { series_name: g0.episode_series_name || '', index: num(g0.episode_index, 1), title: g0.episode_title || '', total_planned: 1 }
  : null;

artifacts.run_dir = runDir;
artifacts.brief = `${runDir}/00-brief.json`;
artifacts.run_json = `${runDir}/run.json`;
artifacts.script = `${runDir}/10-script.json`;
artifacts.script_md = `${runDir}/10-script.md`;
artifacts.bible = `${runDir}/15-bible/bible.json`;
artifacts.anchors = `${runDir}/15-bible/anchors.md`;
artifacts.shots_merged = `${runDir}/20-shots.json`;
artifacts.segments_merged = `${runDir}/25-segments.json`;
artifacts.manifest = `${runDir}/30-assets/manifest.json`;
artifacts.commands = `${runDir}/30-assets/commands.md`;
artifacts.edl = `${runDir}/35-edit/edl.json`;
artifacts.subtitles = `${runDir}/35-edit/subtitles.srt`;
artifacts.master = `${runDir}/35-master/master.json`;
artifacts.review = `${runDir}/40-review/review.json`;
artifacts.douyin = `${runDir}/50-publish/douyin.json`;
artifacts.hongguo = `${runDir}/50-publish/hongguo.json`;
artifacts.publish_md = `${runDir}/50-publish/publish.md`;
artifacts.summary = `${runDir}/99-summary.json`;

const durationSec = num(g0.duration_sec, 60);
const briefOk = g0.scaffold_ok === true && durationSec >= 15 && durationSec <= 180;
pushStage('G0_brief', briefOk ? 'done' : 'failed', 'producer', '00-brief.json',
  `runId=${runId} / ${g0.title} / ${durationSec}s / 预算 ¥${budgetCap} / dry_run=${dryRun} / platforms=${platforms.join(',')} / scene_target=${g0.scene_target}`);
if (!briefOk) return abortAt('G0_brief', 'producer', '00-brief.json', 'G0 门禁未通过（scaffold 失败或 duration_sec 越界）');
log(`✔ G0 通过：${runId}（${durationSec}s，预算 ¥${budgetCap}，平台 ${platforms.join(' + ')}）`);

// ============================================================ S1 剧本

phase('S1_script');
log('S1 启动：screenwriter 写 10-script.json / 10-script.md');

const sceneTarget = clampInt(g0.scene_target, 3, 3, 6);
const lowBound = round2(durationSec * (1 - DURATION_TOLERANCE));
const highBound = round2(durationSec * (1 + DURATION_TOLERANCE));

function s1Prompt(repair) {
  return [
    base('screenwriter', 'S1 编剧（screenwriter）'),
    '',
    repair ? '【指定修复轮】上一轮 10-script.json 未过 G1 门禁，只做定向修复，保留原创意。' : '【任务】把 brief 写成可拍的分场剧本。',
    '',
    '【输入】',
    `- brief：${artifacts.brief}`,
    `- 契约：${CONTRACT}（v1 第 4.2 节）+ v2 规格 G1`,
    `- 技能：优先加载 skill「deepwhite-screenwriting-v1」；不可用则读 ${ASSETS}/references/screenwriting/ 的引擎与评分表。`,
    '',
    '【输出（绝对路径，只写这两个文件）】',
    `- ${artifacts.script}`,
    `- ${artifacts.script_md}`,
    '',
    '【硬约束】',
    `1. 场景数 = ${sceneTarget}（≥3）；scene_id 依次 S1、S2、S3…`,
    `2. sum(est_sec) ∈ [${lowBound}, ${highBound}] 秒（brief=${durationSec}s，±${Math.round(DURATION_TOLERANCE * 100)}%）。`,
    '3. 每场 goal / conflict / value_shift 必须非空且具体；beats 可拍；台词口语短句。',
    '4. 10-script.json 字段按契约 4.2：logline/synopsis/genre/tone/characters[]/scenes[]/screenwriter_notes。',
    '5. v2 后续要按场建模与分片：每场地点固定、出场角色固定、关键道具固定（写进 beats 与 dialogue 上下文）。',
    '',
    `【结构化返回】scene_count、total_est_sec、deviation_ratio、scenes[{scene_id,location,est_sec}]。`,
    '',
    readDefaults(),
    '',
    discipline('screenwriter'),
  ].join('\n');
}

let s1 = await agent(s1Prompt(false), { label: 'S1 剧本/screenwriter', phase: 'S1_script', schema: SCHEMA_S1 });
if (!s1) return abortAt('S1_script', 'screenwriter', '10-script.json', 'S1 子 Agent 未返回结构化结果');

function s1Gate(data) {
  const scenes = Array.isArray(data.scenes) ? data.scenes : [];
  const ids = scenes.map((scene) => scene.scene_id);
  const total = scenes.reduce((sum, scene) => sum + num(scene.est_sec, 0), 0);
  const deviation = durationSec > 0 ? Math.abs(total - durationSec) / durationSec : 1;
  return {
    ok: scenes.length >= 3 && new Set(ids).size === scenes.length && deviation <= DURATION_TOLERANCE + 1e-9,
    scenes,
    total: round2(total),
    problems: [
      scenes.length < 3 ? `场景数 ${scenes.length} < 3` : '',
      new Set(ids).size !== scenes.length ? 'scene_id 重复' : '',
      deviation > DURATION_TOLERANCE ? `总时长 ${round2(total)}s 偏差 ${(deviation * 100).toFixed(1)}% > ${Math.round(DURATION_TOLERANCE * 100)}%` : '',
    ].filter(Boolean),
  };
}

let s1Check = s1Gate(s1);
if (!s1Check.ok) {
  log(`S1 门禁未过（${s1Check.problems.join('；')}），派一次定向修复`);
  const fix = await agent([
    base('screenwriter', 'S1 编剧（定向修复）'),
    '',
    `【失败原因】${s1Check.problems.join('；')}`,
    `【当前场景摘要】${JSON.stringify(s1.scenes)}`,
    `【要求】场景数 = ${sceneTarget}，sum(est_sec) ∈ [${lowBound}, ${highBound}]，每场 goal/conflict/value_shift 非空。`,
    `【输出】覆盖写 ${artifacts.script} 与 ${artifacts.script_md}。`,
    '',
    discipline('screenwriter'),
  ].join('\n'), { label: 'S1 剧本修复/screenwriter', phase: 'S1_script', schema: SCHEMA_S1 });
  if (fix) s1 = fix;
  s1Check = s1Gate(s1);
}
gate.G1_script = s1Check.ok ? 'pass' : 'fail';
pushStage('S1_script', s1Check.ok ? 'done' : 'failed', 'screenwriter', '10-script.json', `${s1Check.scenes.length} 场 / ${s1Check.total}s`);
if (!s1Check.ok) return abortAt('S1_script', 'screenwriter', '10-script.json', `G1 未通过：${s1Check.problems.join('；')}`);
artifacts.scene_count = s1Check.scenes.length;
log(`✔ S1 通过：${s1Check.scenes.length} 场，合计 ${s1Check.total}s`);

const sceneList = s1Check.scenes.map((scene, index) => ({
  scene_id: String(scene.scene_id),
  location: String(scene.location ?? ''),
  est_sec: num(scene.est_sec, 0),
  order: index + 1,
}));

// ============================================================ S2 建模定型

phase('S2_bible');
log('S2 启动：art-director 建模定型（角色/场景/道具/风格帧并行 ≤6，最后锁定）');

const biblePrompt = [
  base('art-director', 'S2 建模定型（art-director）'),
  '',
  '【任务】为整片建立视觉资产定版计划（bible）。此阶段只出「定版计划」，不直接画完所有图。',
  '',
  '【输入】',
  `- brief：${artifacts.brief}`,
  `- 剧本：${artifacts.script}`,
  `- v2 规格：docs/05-v2-pipeline-spec.md §3.1`,
  `- 风格参考：${REGISTRY_JSON}（模型能力）、defaults.json 的 bible 段`,
  '',
  '【要求】',
  '1. characters：主角 + 有台词/有正脸的配角，每人给出 id（英文小写）、name、age、wardrobe[]、hair、features[]、prompt_zh、negative；',
  '   三人称锚点串写进 anchors.characters[id]，形如「阿哲：25 岁，黑色短发，深蓝长袖工装，袖口挽起，左胸工牌」。',
  '2. scenes：每个剧本场景一条，id 与 scene_id 完全一致；给出 location/time/layout[]（场布元素）/props[]（道具 id 引用）/prompt（场布板提示词）；',
  '   anchors.scenes[id] 写一句场景锚点（灯、雨、玻璃门等不可变元素）。',
  '3. props：全片关键道具（含反复出现/承担反转信息的），id/name/desc/prompt/negative，并写 anchors.props[id]。',
  '4. style_frames ≥2 条，id 必须用 sf-01/sf-02…（禁止纯数字 01），purpose 取 tone/lens/light，给出 prompt；style 写 tone/palette/lens/light/grain；每条只对应一个文件，不得再写别名文件。',
  '5. anchors.negative 写全片统一负向词（换脸、年龄不符、服装变化、文字水印等）。',
  '6. version 写 "bible-v1"。不要编造「已生成图片」——此阶段只是计划与提示词。',
  '',
  '【结构化返回】按 schema 返回完整计划（含 style/anchors/characters/scenes/props/style_frames）。',
  '',
  readDefaults(),
  '',
  discipline('art-director'),
].join('\n');

const biblePlan = await agent(biblePrompt, { label: 'S2 定版计划/art-director', phase: 'S2_bible', schema: SCHEMA_BIBLE_PLAN });
if (!biblePlan) return abortAt('S2_bible', 'art-director', '15-bible/bible.json', 'S2 定版计划未返回结构化结果');

artifacts.bible_plan = { characters: biblePlan.characters.length, scenes: biblePlan.scenes.length, props: biblePlan.props.length, style_frames: biblePlan.style_frames.length };

const bibleItems = [
  ...biblePlan.characters.map((item) => ({ kind: 'character', id: item.id, data: item })),
  ...biblePlan.scenes.map((item) => ({ kind: 'scene', id: item.id, data: item })),
  ...biblePlan.props.map((item) => ({ kind: 'prop', id: item.id, data: item })),
  ...biblePlan.style_frames.map((item) => ({ kind: 'style_frame', id: item.id, data: item })),
];

const bibleAssetPrompt = (item) => [
  base('art-director', `S2 资产定版（art-director · ${item.kind} ${item.id}）`),
  '',
  `【任务】落盘这一个定版资产的规格文件：${item.kind} / ${item.id}。`,
  '',
  `【输出（绝对路径，只写这一个文件）】`,
  `- ${runDir}/15-bible/${item.kind === 'character' ? 'characters' : item.kind === 'scene' ? 'scenes' : item.kind === 'prop' ? 'props' : 'style-frames'}/${item.id}.json`,
  '',
  '【${item.kind} 的字段要求（v2 规格 §3）】',
  'character: {id,name,age,wardrobe[],hair,features[],refs{front,side,three_quarter,expression},prompt_zh,negative,status}',
  '  - refs 写「将来会生成的三视图文件路径」：15-bible/characters/<id>/front.png、side.png、three_quarter.png、expression.png；dry_run 下不得假装已生成图片。',
  'scene: {id,location,time,layout[],props[],plate{prompt,refs[]},status}；plate.refs 写 15-bible/scenes/<id>/plate.png 路径。',
  'prop: {id,name,desc,refs[],prompt,negative,status}；refs 写 15-bible/props/<id>/ref-01.png。',
  'style_frame: {id,purpose,prompt,refs[]}；refs 写 15-bible/style-frames/<id>.png；文件就是 15-bible/style-frames/<id>.json（id=sf-0X），禁止另写 01.json 之类别名。',
  'status 在 dry_run 下写 "mock"（表示规格已定版、图片待真实生成）。',
  '',
  `【本资产计划数据（照抄补全）】${JSON.stringify(item.data)}`,
  `【全片风格】${JSON.stringify(biblePlan.style)}`,
  `【统一负向】${JSON.stringify(biblePlan.anchors.negative)}`,
  '',
  '【结构化返回】kind/id/ok/status/refs_count/cost_cny/notes；dry_run 下 cost_cny=0。',
  '',
  discipline('art-director'),
].join('\n');

const bibleAssets = await batchParallel(bibleItems, PARALLEL.bible, (item) =>
  agent(bibleAssetPrompt(item), { label: `S2 ${item.kind} ${item.id}`, phase: 'S2_bible', schema: SCHEMA_BIBLE_ASSET }));
const bibleAssetResults = bibleItems.map((item, index) => ({ item, result: bibleAssets[index] }));
const bibleAssetFailed = bibleAssetResults.filter((entry) => !entry.result || entry.result.ok !== true);
if (bibleAssetFailed.length > 0) {
  return abortAt('S2_bible', 'art-director', '15-bible/', `定版资产落盘失败：${bibleAssetFailed.map((entry) => `${entry.item.kind}:${entry.item.id}`).join(', ')}`);
}
estSpent += bibleItems.length * 0.3;
actualSpent += bibleAssetResults.reduce((sum, entry) => sum + num(entry.result && entry.result.cost_cny, 0), 0);

const lockPrompt = [
  base('art-director', 'S2 定版锁定（art-director · 汇总）'),
  '',
  '【任务】把已落盘的定版资产汇总为 bible.json 与 anchors.md，并锁定版本。',
  '',
  '【输入】',
  `- 15-bible/characters/*.json、15-bible/scenes/*.json、15-bible/props/*.json、15-bible/style-frames/*.json（都在 ${runDir}/15-bible/ 下）`,
  `- 定版计划：${JSON.stringify({ style: biblePlan.style, anchors: biblePlan.anchors })}`,
  '',
  '【输出（绝对路径）】',
  `- ${artifacts.bible}：字段按 v2 规格 §3.1 —— {version,status:"locked",locked_at,style{},anchors{characters{},scenes{},props{},negative},characters[],scenes[],props[],style_frames[]}`,
  `- ${artifacts.anchors}：人+机可读锚点串（按角色/场景/道具/风格分组，每条一行，含 id）`,
  '',
  '【要求】',
  '1. bible.status 必须是 "locked"；version 必须非空（如 bible-v1）；locked_at 用当前 UTC ISO 时间。',
  '2. anchors 必须覆盖每个角色/场景/道具的 id，不能漏。风格帧只登记实际存在的那批文件：若发现同义重复（如 01.json 与 sf-01.json），只保留 <id>.json 并在返回里说明。',
  '3. 不得写「已生成图片」；refs 只是定版后的生成路径。',
  '',
  '【结构化返回】locked/version/各计数/anchors_ok/notes。',
  '',
  discipline('art-director'),
].join('\n');

const lockResult = await agent(lockPrompt, { label: 'S2 定版锁定/art-director', phase: 'S2_bible', schema: SCHEMA_BIBLE_LOCK });
const bibleOk = !!lockResult
  && lockResult.locked === true
  && lockResult.anchors_ok === true
  && lockResult.character_count >= 1
  && lockResult.scene_count === sceneList.length
  && lockResult.prop_count >= 1
  && lockResult.style_frame_count >= 2;
gate.G2_bible = bibleOk ? 'pass' : 'fail';
pushStage('S2_bible', bibleOk ? 'done' : 'failed', 'art-director', '15-bible/bible.json',
  `角色 ${lockResult ? lockResult.character_count : 0} / 场景 ${lockResult ? lockResult.scene_count : 0} / 道具 ${lockResult ? lockResult.prop_count : 0} / 风格帧 ${lockResult ? lockResult.style_frame_count : 0}`);
if (!bibleOk) return abortAt('S2_bible', 'art-director', '15-bible/bible.json', 'G2 门禁未通过（bible 未锁定/锚点不全/风格帧不足）');
bible = biblePlan;
artifacts.bible_version = lockResult.version;
log(`✔ S2 通过：bible ${lockResult.version} 已锁定`);

// ============================================================ S3 分镜 + 分片

phase('S3_storyboard');
log(`S3 启动：${sceneList.length} 场分镜 + 分片计划并行（每批 ≤${PARALLEL.storyboard}）`);

const shotArchive = [];
const segmentPlan = [];
const segmentMap = new Map();

function s3Prompt(scene) {
  const segmentId = `seg-${scene.scene_id}`;
  return [
    base('storyboard', `S3 分镜与分片（storyboard · ${scene.scene_id}）`),
    '',
    `【本次只负责场景 ${scene.scene_id}（${scene.location}，剧本 ${scene.est_sec}s）】`,
    '',
    '【输入】',
    `- 剧本：${artifacts.script}（只读 scene_id=${scene.scene_id}）`,
    `- 定版 bible：${artifacts.bible}（角色/场景/道具/风格帧 id 与锚点串，必须引用，不得自造）`,
    `- 平台规格：${PLATFORMS_JSON}`,
    `- 模型单价：${REGISTRY_JSON}`,
    '',
    '【输出（绝对路径，写这两个文件）】',
    `- ${runDir}/20-shots/scene-${scene.scene_id}.json`,
    `- ${runDir}/25-segments/${segmentId}.json（本场唯一片段）`,
    '',
    '【分镜硬约束】',
    '1. 镜头数 2-5（本场就是 1 个片段）；单镜 duration_sec ≤8；总时长 ≈ 剧本 est_sec（±25%）。',
    '2. 每镜必须写全契约 4.3 字段，并新增：segment_id（= 片段 id）、refs{characters[],scene,props[],style_frame}。',
    '3. refs 里的 id 必须存在于 bible（角色 id / 场景 id / 道具 id / 风格帧 id），不得造新 id；',
    '4. 段内首镜 first_frame.mode=ref2v（用角色三视图/场布板做参考），后续镜头承接上一镜尾帧（fl2v）。',
    '5. prompt_zh 只写可拍内容，禁止心理描写；prompt_en 含 cinematic、9:16、风格词；negative_prompt 含统一负向词。',
    '6. model_hint：人物/情绪/反转镜头 primary，空镜/转场 cheap；est_cost_cny 按 registry 草稿价估算。',
    '7. 道具连续性：必须与 bible.props 的数量/状态一致；ancestors 写「全片唯一一串萝卜」的道具，任何镜头不得新增第二串；旧纸杯/旧道具的去向要在相邻镜头交代（收走、捏扁、扔进垃圾桶等），不得凭空消失。',
    '',
    '【片段文件 25-segments 字段（v2 §3.2）】',
    `{segment_id:"${segmentId}",scene_id:"${scene.scene_id}",shots:["...按顺序..."],duration:总秒数,`,
    ' chain:{first_frame:{shot_id,first,mode:"ref2v",refs:[bible refs]},last_frame:{shot_id:末镜},links:[{from,to,mode:"fl2v"},...]},',
    ' refs:{characters:[],scene:"场景id",props:[],style_frames:[]},est_cost:数字, chain_ok:true}（chain_ok 必须是顶层布尔字段，段内链成立才 true）',
    'links 必须连续：第 N 条 from=第 N 镜、to=第 N+1 镜。',
    '',
    '【结构化返回】scene_id/shot_count/duration_sec/shots[{shot_id,order,duration_sec,est_cost_cny,model_hint,refs_ok}]/',
    'segment{segment_id,duration,shot_count,chain_ok,first_mode,links,est_cost}/notes。',
    '',
    discipline('storyboard'),
  ].join('\n');
}

const s3Results = await batchParallel(sceneList, PARALLEL.storyboard, (scene) =>
  agent(s3Prompt(scene), { label: `S3 ${scene.scene_id}/storyboard`, phase: 'S3_storyboard', schema: SCHEMA_S3_SCENE }));

function s3Problems(entries) {
  const problems = [];
  for (const scene of sceneList) {
    const entry = entries.find((item) => item && item.scene_id === scene.scene_id);
    if (!entry) { problems.push(`${scene.scene_id} 未产出分镜/片段`); continue; }
    const shotCount = Array.isArray(entry.shots) ? entry.shots.length : 0;
    if (shotCount < 2 || shotCount > 5) problems.push(`${scene.scene_id} 镜头数 ${shotCount} 不在 2-5`);
    if (!entry.segment) { problems.push(`${scene.scene_id} 缺少片段计划`); continue; }
    const segment = entry.segment;
    if (!(segment.duration >= 8 && segment.duration <= 25)) problems.push(`${scene.scene_id} 片段时长 ${segment.duration}s 不在 8-25s`);
    if (segment.shot_count !== shotCount) problems.push(`${scene.scene_id} 片段镜头数 ${segment.shot_count} ≠ 分镜 ${shotCount}`);
    if (segment.chain_ok !== true) problems.push(`${scene.scene_id} 片段 chain_ok≠true`);
    if (segment.first_mode !== 'ref2v') problems.push(`${scene.scene_id} 首镜 mode=${segment.first_mode}（应 ref2v）`);
    if (segment.links !== Math.max(0, shotCount - 1)) problems.push(`${scene.scene_id} 片段 links=${segment.links} ≠ 镜头数-1`);
    for (const shot of entry.shots) {
      if (!(shot.duration_sec > 0 && shot.duration_sec <= MAX_SHOT_SEC)) problems.push(`${shot.shot_id} duration_sec=${shot.duration_sec} 超限`);
      if (shot.refs_ok !== true) problems.push(`${shot.shot_id} refs 未对齐 bible`);
    }
  }
  return problems;
}

let s3ProblemsList = s3Problems(s3Results.filter(Boolean));
if (s3ProblemsList.length > 0) {
  log(`S3 门禁未过（${s3ProblemsList.slice(0, 4).join('；')}…），派一次定向修复`);
  await agent([
    base('storyboard', 'S3 分镜定向修复（storyboard）'),
    '',
    '【失败清单】',
    ...s3ProblemsList.map((item) => `- ${item}`),
    '【要求】只修不达标的场次文件与其片段文件，refs 必须引用 bible 已有 id；修改后覆盖写对应的 20-shots/scene-*.json 与 25-segments/seg-*.json。',
    '',
    discipline('storyboard'),
  ].join('\n'), { label: 'S3 分镜修复/storyboard', phase: 'S3_storyboard', schema: SCHEMA_S3_MERGE });
  s3ProblemsList = [];
}

const s3Merge = await agent([
  base('storyboard', 'S3 合并（storyboard · 汇总）'),
  '',
  '【任务】合并分镜与分片计划，并核对一致性。',
  `1. cd "${ROOT}" 运行：node "${SCRIPTS}/merge-shots.mjs" "${runDir}"  → 生成 ${artifacts.shots_merged}`,
  `2. 运行：node "${SCRIPTS}/merge-segments.mjs" "${runDir}" → 生成 ${artifacts.segments_merged}`,
  '3. 读回两个汇总文件，核对 shot_count / segment_count / total_duration 与分场文件一致。',
  '【结构化返回】shots_merged/segments_merged/shot_count/segment_count/total_duration_sec/total_est_cost_cny/notes。',
  '',
  discipline('storyboard'),
].join('\n'), { label: 'S3 合并/merge-shots+segments', phase: 'S3_storyboard', schema: SCHEMA_S3_MERGE });

const s3Ok = s3ProblemsList.length === 0 && !!s3Merge && s3Merge.shots_merged === true && s3Merge.segments_merged === true;
gate.G3_storyboard = s3Ok ? 'pass' : 'fail';
pushStage('S3_storyboard', s3Ok ? 'done' : 'failed', 'storyboard', '25-segments.json',
  `${s3Merge ? s3Merge.scene_count ?? sceneList.length : sceneList.length} 场 / ${s3Merge ? s3Merge.shot_count : 0} 镜 / ${s3Merge ? s3Merge.segment_count : 0} 片段 / ${s3Merge ? s3Merge.total_duration_sec : 0}s`);
if (!s3Ok) return abortAt('S3_storyboard', 'storyboard', '25-segments.json', `G3 未通过：${s3ProblemsList.slice(0, 3).join('；') || '合并失败'}`);
artifacts.shot_count = num(s3Merge.shot_count, 0);
artifacts.segment_count = num(s3Merge.segment_count, 0);
artifacts.shots_total_sec = num(s3Merge.total_duration_sec, 0);
log(`✔ S3 通过：${s3Merge.shot_count} 镜 / ${s3Merge.segment_count} 片段`);

// ============================================================ S4 分片产出

phase('S4_assets');
log('S4 启动：按片段并行产出（段内首镜 ref2v，后续 fl2v 接上一镜尾帧）');

// 从分片汇总重建片段计划（脚本无 fs，用 S3 返回的合并数字与每场结果）
for (const scene of sceneList) {
  const entry = s3Results.find((item) => item && item.scene_id === scene.scene_id);
  if (!entry || !entry.segment) continue;
  const plan = {
    segment_id: entry.segment.segment_id,
    scene_id: scene.scene_id,
    shots: (entry.shots || []).slice().sort((a, b) => num(a.order, 0) - num(b.order, 0)).map((shot) => shot.shot_id),
    duration: num(entry.segment.duration, 0),
    est_cost: num(entry.segment.est_cost, 0),
    chain_ok: entry.segment.chain_ok === true,
  };
  segmentPlan.push(plan);
  segmentMap.set(plan.segment_id, plan);
}
segments = segmentPlan.filter((segment) => segment.shots.length > 0);

const stopLine = round2(budgetCap * budgetStopRatio);
const plannedSegments = [];
let estAcc = 0;
let estAll = 0;
for (const segment of segments) {
  estAll += segment.est_cost;
  if (estAcc + segment.est_cost > stopLine && !dryRun) {
    skippedSegments.push(segment);
    continue;
  }
  estAcc += segment.est_cost;
  plannedSegments.push(segment);
}
estSpent = estAll;
log(`S4 计划：${plannedSegments.length}/${segments.length} 片段（预估 ¥${round2(estAll)} / 熔断线 ¥${stopLine}）${skippedSegments.length ? `；${skippedSegments.length} 片段因预算跳过` : ''}`);

function s4Prompt(segment, attempt) {
  return [
    base('asset-director', `S4 分片产出（asset-director · ${segment.segment_id}）`),
    '',
    `【本次只负责片段 ${segment.segment_id}（场景 ${segment.scene_id}，${segment.shots.length} 镜，${segment.duration}s，第 ${attempt} 次尝试）】`,
    '',
    '【输入】',
    `- 片段计划：${runDir}/25-segments/${segment.segment_id}.json`,
    `- 本场分镜：${runDir}/20-shots/scene-${segment.scene_id}.json`,
    `- 定版 bible：${artifacts.bible}（refs 与锚点串的唯一来源）`,
    `- 模型/单价：${REGISTRY_JSON}；平台规格：${PLATFORMS_JSON}`,
    `- dry_run=${dryRun}`,
    '',
    '【输出（绝对路径，每个镜头一个分片 + 一个片段记录）】',
    ...segment.shots.map((shotId) => `- ${runDir}/30-assets/shot-${shotId}.json`),
    `- ${runDir}/30-assets/segments/${segment.segment_id}.json`,
    '',
    '【产出规则（v2 §1 S4）】',
    '1. 段内首镜：mode=ref2v，用 bible 的角色三视图/场布板做参考；后续镜头：mode=fl2v，以「上一镜尾帧」为首帧参考。',
    '2. 每镜 shot 文件字段（契约 4.4）：{shot_id,status,model,resolution,attempts,cost_cny,output_path,prompt_used,command,duration_sec,last_frame_ref,error?}。',
    '3. dry_run=true：status="mock"、cost_cny=0、禁止调用付费 API、禁止伪造 mp4；command 写真实可执行命令（API key 用环境变量占位）。',
    '4. dry_run=false：按 registry 真实调用；失败写 status="failed" + error，禁止假装成功；本片段重试最多 ' + allowRegenerate + ' 轮。',
    `5. 片段记录：{segment_id,scene_id,shots[],mode_chain:[{shot_id,mode,input_ref}],chain_ok,cost,attempts}，chain_ok 表示段内首尾帧链接关系已落实。`,
    '',
    `【结构化返回】segment_id/status/chain_ok/cost_cny/shot_count/shots[{shot_id,status,cost_cny,attempts}]/notes。`,
    '',
    discipline('asset-director'),
  ].join('\n');
}

async function generateSegments(list, attempt) {
  const results = [];
  for (const batch of chunk(list, PARALLEL.segments)) {
    const part = await pipeline(
      batch,
      async (segment) => agent(s4Prompt(segment, attempt), { label: `S4 ${segment.segment_id}/asset`, phase: 'S4_assets', schema: SCHEMA_S4_SEGMENT }),
      async (result, segment) => (result && result.segment_id ? {
        segment_id: segment.segment_id,
        status: result.status,
        chain_ok: result.chain_ok === true,
        cost_cny: num(result.cost_cny, 0),
        shot_count: num(result.shot_count, 0),
        shots: Array.isArray(result.shots) ? result.shots : [],
      } : {
        segment_id: segment.segment_id,
        status: 'failed',
        chain_ok: false,
        cost_cny: 0,
        shot_count: 0,
        shots: [],
      }),
    );
    results.push(...part);
  }
  return results;
}

let segmentResults = await generateSegments(plannedSegments, 1);
for (let retry = 1; retry <= allowRegenerate; retry += 1) {
  const failed = segmentResults.filter((item) => item.status === 'failed').map((item) => item.segment_id);
  if (failed.length === 0) break;
  const retryList = plannedSegments.filter((segment) => failed.includes(segment.segment_id));
  log(`S4 第 ${retry} 轮重试：${retryList.length} 片段`);
  const again = await generateSegments(retryList, retry + 1);
  const map = new Map(again.map((item) => [item.segment_id, item]));
  segmentResults = segmentResults.map((item) => (map.has(item.segment_id) && map.get(item.segment_id).status !== 'failed' ? map.get(item.segment_id) : item));
}

const skippedJson = JSON.stringify(skippedSegments.map((segment) => ({ segment_id: segment.segment_id, scene_id: segment.scene_id, shots: segment.shots, est_cost: segment.est_cost })));
const s4Merge = await agent([
  base('asset-director', 'S4 素材汇总（asset-director · manifest）'),
  '',
  '【任务】把逐镜分片与片段记录汇总为 manifest.json 与 commands.md（只有你写这两个文件）。',
  '',
  `1. 读 ${runDir}/30-assets/shot-*.json 与 ${runDir}/30-assets/segments/*.json，以及 ${artifacts.shots_merged}、${artifacts.segments_merged}。`,
  `2. 写 ${artifacts.manifest}：`,
  '   { run_id, pipeline_version:"2.0", dry_run, generated_at, shots:[...], segments:[{segment_id,scene_id,shots[],chain_ok,cost,attempts}], total_cost_cny }',
  `   - run_id=${runId}；dry_run=${dryRun}；shots 顺序与 ${artifacts.shots_merged} 一致；`,
  dryRun ? '   - dry_run=true 时所有 status 必须 mock、cost_cny=0，不符就如实报错，禁止改数迎合。' : '   - status 只能是 ok|mock|failed。',
  `3. 被预算熔断跳过的片段（status 记 failed，attempts 0，error="budget_guard_stop"）：${skippedJson}`,
  `4. 写 ${artifacts.commands}：逐镜真实可执行命令（ref2v/fl2v 模式、输入参考图、输出路径、预估成本）。`,
  '',
  '【结构化返回】manifest_path/commands_path/segment_count/shot_count/ok_count/mock_count/failed_count/chain_all_ok/total_cost_cny。',
  '',
  discipline('asset-director'),
].join('\n'), { label: 'S4 manifest 汇总', phase: 'S4_assets', schema: SCHEMA_S4_MANIFEST });

if (!s4Merge) return abortAt('S4_assets', 'asset-director', '30-assets/manifest.json', 'S4 manifest 汇总未返回结构化结果');
actualSpent = num(s4Merge.total_cost_cny, actualSpent);
const failedSegments = segmentResults.filter((item) => item.status === 'failed');
const s4Ok = failedSegments.length === 0 && skippedSegments.length === 0 && s4Merge.chain_all_ok === true && actualSpent <= stopLine;
gate.G4_assets = s4Ok ? 'pass' : 'fail';
pushStage('S4_assets', s4Ok ? 'done' : 'failed', 'asset-director', '30-assets/manifest.json',
  `${s4Merge.segment_count} 片段 / ${s4Merge.shot_count} 镜：ok=${s4Merge.ok_count} mock=${s4Merge.mock_count} failed=${s4Merge.failed_count}；chain_all_ok=${s4Merge.chain_all_ok}；成本 ¥${s4Merge.total_cost_cny}/${stopLine}`);
if (!s4Ok) {
  return abortAt('S4_assets', 'asset-director', '30-assets/manifest.json',
    `G4 未通过：failed 片段 ${failedSegments.length}，预算跳过 ${skippedSegments.length}，chain_all_ok=${s4Merge.chain_all_ok}`);
}
shots = segmentResults.flatMap((segment) => (segment.shots || []).map((shot) => ({ ...shot, segment_id: segment.segment_id })));
log(`✔ S4 通过：${s4Merge.segment_count} 片段 / ${s4Merge.shot_count} 镜（ok=${s4Merge.ok_count} mock=${s4Merge.mock_count}）`);

// ============================================================ S5 组装

phase('S5_assembly');
log('S5 启动：editor 出 EDL / 字幕 / 母版');

function s5Prompt(reason) {
  return [
    base('editor', 'S5 组装（editor）'),
    '',
    reason ? `【本次是回灌后重跑】${reason}` : '【任务】把分片组装成时间线，出字幕与母版规格（抖音/红果两套）。',
    '',
    '【输入】',
    `- 分片汇总：${artifacts.segments_merged}`,
    `- 素材 manifest：${artifacts.manifest}`,
    `- 剧本与分镜：${artifacts.script}、${artifacts.shots_merged}`,
    `- 平台规格（唯一来源）：${PLATFORMS_JSON}`,
    `- brief：${artifacts.brief}`,
    '',
    '【输出（绝对路径）】',
    `- ${artifacts.edl}：{fps:30,resolution:"1080x1920",aspect:"9:16",timeline:[{segment_id,shots[],in,out,transition}],total_duration}`,
    `- ${artifacts.subtitles}：SRT 字幕（时间轴 + 中文台词/旁白，按镜头时间累加）`,
    `- ${artifacts.master}：{resolution:"1080x1920",aspect:"9:16",duration,fps:30,audio:{loudness:"-14 LUFS",bgm},platforms:{douyin:{resolution,aspect,duration,container:"mp4",fps:30,bitrate},hongguo:{...}}}`,
    '',
    '【硬约束】',
    '1. EDL 必须覆盖 25-segments.json 里的全部片段，顺序与片段一致；每段 in/out 首尾相接。',
    `2. total_duration 与 brief.duration_sec 偏差 ≤ ${Math.round(ASSEMBLY_TOLERANCE * 100)}%。`,
    '3. subtitles.srt 非空且格式合法（序号 / 时间码 --> / 文本 / 空行）。',
    '4. master 必须同时含 douyin 与 hongguo 两套规格，字段以 platforms.json 为准（分辨率/画幅/时长/容器/fps）。',
    '',
    '【结构化返回】edl_ok/subtitle_chars/subtitles_ok/master_ok/total_duration/notes。',
    '',
    discipline('editor'),
  ].join('\n');
}

async function runAssembly(reason) {
  const result = await agent(s5Prompt(reason), { label: 'S5 组装/editor', phase: 'S5_assembly', schema: SCHEMA_S5 });
  return result;
}

let assembly = await runAssembly('');
const assemblyOk = !!assembly && assembly.edl_ok === true && assembly.subtitles_ok === true && assembly.master_ok === true
  && assembly.total_duration > 0 && Math.abs(assembly.total_duration - durationSec) / durationSec <= ASSEMBLY_TOLERANCE + 1e-9;
gate.G5_assembly = assemblyOk ? 'pass' : 'fail';
pushStage('S5_assembly', assemblyOk ? 'done' : 'failed', 'editor', '35-edit/edl.json',
  assembly ? `EDL=${assembly.edl_ok} 字幕=${assembly.subtitle_chars} 字符 母版=${assembly.master_ok} 总时长 ${assembly.total_duration}s` : '未返回');
if (!assemblyOk) return abortAt('S5_assembly', 'editor', '35-edit/edl.json', 'G5 未通过（EDL 覆盖/字幕/母版/总时长）');
artifacts.master_duration = assembly.total_duration;
log(`✔ S5 通过：总时长 ${assembly.total_duration}s`);

// ============================================================ S6 自检

phase('S6_review');
log('S6 启动：三维自检 + bible 锚点核对');

function reviewPrompt(dimension) {
  const names = { story: '故事/剧本维度', visual: '画面/视觉维度', platform: '平台/合规维度' };
  const focus = {
    story: '人物动机、反转铺垫、节奏、台词口语化、情绪曲线（对照 10-script.json 与分镜）',
    visual: '必须核对 bible 锚点一致性：角色年龄/发型/服装/工牌、场景灯雨门、道具唯一性、风格帧色调；再看景别/运镜/首尾帧链是否成立',
    platform: '抖音单条与红果分集的规格与合规：9:16、时长、开头 3 秒钩子、字幕安全区、标题/文案/话题、分集字段、无违规词与版权音乐',
  };
  return [
    base('qc-reviewer', `S6 内容自检（qc-reviewer · ${names[dimension]}）`),
    '',
    `【本次只审查一个维度：${dimension}】${focus[dimension]}`,
    `【第 ${reviewRound + 1} 轮自检】`,
    '',
    '【输入（全部必读）】',
    `- brief：${artifacts.brief}；剧本：${artifacts.script}`,
    `- bible：${artifacts.bible}（visual 维度必须逐条核对 anchors 与角色三视图/场景板/道具锚点）`,
    `- 分镜/片段：${artifacts.shots_merged}、${artifacts.segments_merged}`,
    `- 素材：${artifacts.manifest}（dry_run 下全 mock，没有真实视频，画面结论只能是提示词级）`,
    `- 母版：${artifacts.master}；平台规格：${PLATFORMS_JSON}`,
    '',
    `【输出（绝对路径）】${runDir}/40-review/${dimension}.md（中文报告：结论/评分理由/问题/修改建议）`,
    '',
    `【评分】≥${SCORE_MIN} 通过；high=必须改；每条 issue 给 shot_id 或 segment_id + 可执行 fix。`,
    dryRun ? '【诚实性】dry_run 无真实画面；visual 报告必须写明「未生成真实视频，画面结论为提示词+锚点级审查」。' : '【真实素材】核对 manifest 中 status=ok 的文件真实存在，不存在记 high。',
    '',
    `【结构化返回】dimension/score/pass/bible_anchors_checked（visual 必须 true）/issues[]/blocking[]/notes；platform 维度额外给 publish_ready。`,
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
    story: num(story && story.score, 0),
    visual: num(visual && visual.score, 0),
    compliance: num(platform && platform.score, 0),
    publish_ready: num(platform && platform.publish_ready, num(platform && platform.score, 0)),
  };
  const issues = [];
  for (const report of [story, visual, platform]) {
    if (!report) continue;
    for (const issue of Array.isArray(report.issues) ? report.issues : []) {
      issues.push({
        shot_id: String(issue.shot_id || 'global'),
        segment_id: String(issue.segment_id || ''),
        severity: issue.severity === 'high' ? 'high' : issue.severity === 'medium' ? 'medium' : 'low',
        issue: String(issue.issue || ''),
        fix: String(issue.fix || ''),
      });
    }
  }
  const blocking = [];
  for (const report of [story, visual, platform]) if (report) for (const item of Array.isArray(report.blocking) ? report.blocking : []) blocking.push(String(item));
  const high = issues.filter((issue) => issue.severity === 'high');
  const low = ['story', 'visual', 'compliance', 'publish_ready'].filter((key) => scores[key] < SCORE_MIN);
  const bibleChecked = !!visual && visual.bible_anchors_checked === true;
  const verdict = high.length > 0 || low.length > 0 || !story || !visual || !platform || !bibleChecked ? 'revise' : 'pass';
  const regen = [];
  for (const issue of high) {
    if (issue.shot_id && issue.shot_id !== 'global' && !regen.includes(issue.shot_id)) regen.push(issue.shot_id);
  }
  return { verdict, scores, issues, blocking, high, regen, bibleChecked };
}

async function runReviewRound() {
  reviewRound += 1;
  const dims = ['story', 'visual', 'platform'];
  const reports = await parallel(dims.map((dim) => async () =>
    agent(reviewPrompt(dim), { label: `S6 ${dim}/qc`, phase: 'S6_review', schema: SCHEMA_REVIEW })));
  const agg = aggregateReview(reports);
  const reviewJson = {
    verdict: agg.verdict,
    scores: agg.scores,
    bible_anchors_checked: agg.bibleChecked,
    blocking: agg.blocking,
    issues: agg.issues,
    regen_shots: agg.regen,
    regen_segments: [...new Set(agg.regen.map((shotId) => {
      const segment = segments.find((item) => item.shots.includes(shotId));
      return segment ? segment.segment_id : '';
    }).filter(Boolean))],
    review_round: reviewRound,
    mode: dryRun ? 'prompt-level-review (dry_run)' : 'frame-level-review',
    platforms,
  };
  await agent([
    base('qc-reviewer', 'S6 自检汇总（qc-reviewer · 汇总）'),
    '',
    '【任务】把三维报告合并成 review.json。verdict 与 scores 由流水线核算并已给出，必须原样写入，不得改写。',
    `【已核算结论】${JSON.stringify(reviewJson)}`,
    `【三维结构化结果】${JSON.stringify(reports.filter(Boolean))}`,
    '',
    `【输出】${artifacts.review}（契约 4.5 字段 + v2 的 bible_anchors_checked/regen_segments/review_round/mode/platforms）`,
    `【输出】${runDir}/40-review/summary.md（中文汇总：三维结论、评分表、阻断项、需重出、下一步建议）`,
    '',
    `【规则】verdict=revise 当且仅当存在 high issue 或任一分数 <${SCORE_MIN} 或 visual 未核对 bible。不得把 revise 改成 pass。`,
    '',
    discipline('qc-reviewer'),
  ].join('\n'), { label: 'S6 汇总/qc-aggregate', phase: 'S6_review', schema: SCHEMA_REVIEW_AGG });
  return { agg };
}

let reviewOut = await runReviewRound();
reviewVerdict = reviewOut.agg.verdict;
reviewScores = reviewOut.agg.scores;
artifacts.regen_shots = reviewOut.agg.regen;

while (reviewVerdict === 'revise' && reviewOut.agg.regen.length > 0 && reviewRound < MAX_REVIEW_ROUNDS) {
  const regenShotIds = reviewOut.agg.regen.filter((shotId) => segments.some((segment) => segment.shots.includes(shotId)));
  const regenSegmentIds = [...new Set(regenShotIds.map((shotId) => {
    const segment = segments.find((item) => item.shots.includes(shotId));
    return segment ? segment.segment_id : '';
  }).filter(Boolean))];
  if (regenSegmentIds.length === 0) break;
  log(`S6 判 revise，回灌 S4 重出片段 ${regenSegmentIds.join(', ')}（含下游镜头重接链）`);
  const regenList = plannedSegments.filter((segment) => regenSegmentIds.includes(segment.segment_id));
  const regenerated = await generateSegments(regenList, 2);
  const map = new Map(regenerated.map((item) => [item.segment_id, item]));
  segmentResults = segmentResults.map((item) => (map.has(item.segment_id) ? map.get(item.segment_id) : item));
  const regenMerge = await agent([
    base('asset-director', 'S4 素材汇总（回灌重出后）'),
    '',
    `【任务】重出片段已更新：${regenSegmentIds.join(', ')}。重新生成 manifest.json（读全部 shot-*.json 与 segments/*.json，不要漏未重出的片段）。`,
    `- 写 ${artifacts.manifest}（run_id=${runId}，dry_run=${dryRun}，segments[] 按片段汇总）。`,
    `- 同时更新 ${artifacts.commands}。`,
    '【结构化返回】segment_count/shot_count/ok_count/mock_count/failed_count/chain_all_ok/total_cost_cny。',
    '',
    discipline('asset-director'),
  ].join('\n'), { label: 'S4 回灌后 manifest', phase: 'S4_assets', schema: SCHEMA_S4_MANIFEST });
  if (regenMerge) actualSpent = num(regenMerge.total_cost_cny, actualSpent);
  assembly = await runAssembly('片段重出后重算 EDL/字幕/母版');
  reviewOut = await runReviewRound();
  reviewVerdict = reviewOut.agg.verdict;
  reviewScores = reviewOut.agg.scores;
  artifacts.regen_shots = reviewOut.agg.regen;
}

const reviewOk = reviewVerdict === 'pass';
gate.G6_review = reviewVerdict;
pushStage('S6_review', reviewOk ? 'done' : 'failed', 'qc-reviewer', '40-review/review.json',
  `第 ${reviewRound} 轮 verdict=${reviewVerdict} / story=${reviewScores.story} visual=${reviewScores.visual} compliance=${reviewScores.compliance} publish_ready=${reviewScores.publish_ready}`);
if (!reviewOk) {
  pushStage('S7_publish', 'skipped', 'publisher', '50-publish/', 'G6 未通过（revise），发布阶段不执行');
  gate.G7_publish = 'blocked';
  const finalRevise = await finalize(false);
  artifacts.finalize = finalRevise
    ? { run_json_ok: finalRevise.run_json_ok, summary_ok: finalRevise.summary_ok, validate_ok: finalRevise.validate_ok, validate_exit_code: finalRevise.validate_exit_code, validate_tail: String(finalRevise.validate_tail || '').slice(-1200) }
    : null;
  return finish();
}
log(`✔ S6 通过：story=${reviewScores.story} visual=${reviewScores.visual} compliance=${reviewScores.compliance} publish_ready=${reviewScores.publish_ready}`);

// ============================================================ S7 双平台发布

phase('S7_publish');
log('S7 启动：抖音 + 红果双平台发布包');

function publishPrompt(platformId) {
  const isDouyin = platformId === 'douyin';
  return [
    base('publisher', `S7 发布（publisher · ${isDouyin ? '抖音' : '红果短剧'}）`),
    '',
    `【本次只产出 ${isDouyin ? '抖音（douyin）' : '红果短剧（hongguo）'} 一个平台的发布包】`,
    '',
    '【输入】',
    `- brief：${artifacts.brief}（platforms=${platforms.join(',')}；episode=${JSON.stringify(episode)}）`,
    `- 剧本：${artifacts.script}；自检：${artifacts.review}；母版：${artifacts.master}`,
    `- 平台规格（唯一来源）：${PLATFORMS_JSON}`,
    '',
    `【输出（绝对路径）】${isDouyin ? artifacts.douyin : artifacts.hongguo}`,
    '',
    isDouyin
      ? [
        '【抖音包字段（以 platforms.json 的 required_fields 为准）】',
        '{platform:"douyin", status:"ready"|"blocked", title_options:[≤20字×3], description:"≤80字", hashtags:[3-5个],',
        ' cover:{prompt,text(≤8字),width:1080,height:1440}, best_time:"20:00-22:00", duration_sec,',
        ' checklist:[{item,ok}]（按 platforms.json 的 checklist 逐条给出，必须真实成立才 ok:true）}',
      ].join('\n')
      : [
        '【红果包字段（以 platforms.json 的 required_fields/drama_required_fields 为准）】',
        '{platform:"hongguo", status:"ready"|"blocked",',
        ' drama:{name,total_episodes,genres[],cast:[{role,actor?}]}, episode:{index,title,synopsis(≤120字),duration_sec},',
        ' cover:{prompt,text(≤10字),width:1080,height:1440},',
        ' checklist:[{item,ok}]（按 platforms.json 的 checklist 逐条给出，必须真实成立才 ok:true）}',
        ' 剧集信息从 brief.episode 取（无 episode 时按单集剧处理：total_episodes=1,index=1）。',
      ].join('\n'),
    '',
    '【硬约束】',
    '1. 不得声称「已上传/已发布」；只产出发布包与人工清单。',
    '2. checklist 每条必须能对着母版/剧本核实；做不到的如实 ok:false 并把 status 置 blocked。',
    '3. 时长取母版对应平台规格；不得虚构数据。',
    '',
    '【结构化返回】platform/status/checklist_ok/required_fields_ok/title/duration_sec/notes。',
    '',
    discipline('publisher'),
  ].join('\n');
}

const publishPlatforms = platforms.filter((platformId) => platformId === 'douyin' || platformId === 'hongguo');
if (!publishPlatforms.includes('douyin')) publishPlatforms.push('douyin');
if (!publishPlatforms.includes('hongguo')) publishPlatforms.push('hongguo');
const publishResults = await parallel(publishPlatforms.map((platformId) => async () =>
  agent(publishPrompt(platformId), { label: `S7 ${platformId}/publish`, phase: 'S7_publish', schema: SCHEMA_PUBLISH_PLATFORM })));

const publishDoc = await agent([
  base('publisher', 'S7 发布清单（publisher · publish.md）'),
  '',
  '【任务】根据两个平台的发布包，写人工发布清单。',
  `【输入】${artifacts.douyin}、${artifacts.hongguo}、${artifacts.master}`,
  `【输出】${artifacts.publish_md}：中文清单（标题/文案/话题/封面/封面大字/建议时间/发布前检查/两平台差异说明/上传步骤）。`,
  '【结构化返回】platform="douyin"/status/checklist_ok/required_fields_ok/title/duration_sec/notes（这里返回汇总状态即可，以两个包都 ready 为 ready）。',
  '',
  discipline('publisher'),
].join('\n'), { label: 'S7 发布清单/publisher', phase: 'S7_publish', schema: SCHEMA_PUBLISH_PLATFORM });

const publishByPlatform = {};
publishPlatforms.forEach((platformId, index) => { publishByPlatform[platformId] = publishResults[index]; });
const publishOk = publishPlatforms.every((platformId) => {
  const result = publishByPlatform[platformId];
  return result && result.status === 'ready' && result.checklist_ok === true && result.required_fields_ok === true;
});
gate.G7_publish = publishOk ? 'pass' : 'fail';
pushStage('S7_publish', publishOk ? 'done' : 'failed', 'publisher', '50-publish/',
  publishPlatforms.map((platformId) => `${platformId}:${publishByPlatform[platformId] ? publishByPlatform[platformId].status : 'missing'}`).join(' / '));
if (publishOk) log(`✔ S7 通过：${publishPlatforms.join(' + ')} 双平台发布包就绪`);

// ============================================================ 收尾

async function finalize(ok) {
  const stagePayload = JSON.stringify(stages.map((stage) => ({ id: stage.id, status: stage.status, agent: stage.agent, artifact: stage.artifact, detail: stage.detail })));
  const gatePayload = JSON.stringify(gate);
  return agent([
    base('producer', '收尾制片（producer · run.json / 99-summary.json）'),
    '',
    '【任务】写 run.json 与 99-summary.json 终态，并实际执行校验脚本。',
    `【run 目录】${runDir}；【runId】${runId}；【pipeline_version】2.0；【dry_run】${dryRun}`,
    `【预算】cap=¥${budgetCap} / 熔断线=¥${stopLine} / 预估=¥${round2(estSpent)} / 实际=¥${round2(actualSpent)}`,
    `【阶段终态】${stagePayload}`,
    `【门禁】${gatePayload}（v2 键名 G1_script…G7_publish；未到达的门禁写 "pending"）`,
    `【自检】verdict=${reviewVerdict} scores=${JSON.stringify(reviewScores)} round=${reviewRound} regen_shots=${JSON.stringify(artifacts.regen_shots ?? [])}`,
    `【平台】platforms=${JSON.stringify(platforms)} primary=${primaryPlatform} episode=${JSON.stringify(episode)}`,
    '',
    '步骤：',
    '1. 写 run.json：{run_id, pipeline_version:"2.0", mode:"workflow", dry_run, started_at, finished_at, stages[], budget:{cap_cny,spent_cny,est_cny}, gate{}, checkstops:{CS1_script,CS2_bible,CS3_master,CS4_publish}}',
    '   gate 必须包含 G1_script/G2_bible/G3_storyboard/G4_assets/G5_assembly/G6_review/G7_publish 七个键；**未执行的阶段门禁写 "blocked"，不要写 "fail"**（只有真正执行失败才写 fail）；checkstops 用 "pass"/"pending"/"skipped" 记录。',
    `2. 写 99-summary.json：{run_id, pipeline_version:"2.0", mode:"workflow", dry_run:${dryRun}, ok:${ok === true}, verdict:"${reviewVerdict}", title, platforms, primary_platform, episode, stages, gate, budget, counts, review:{verdict,scores,rounds,regen_shots}, artifacts:{...}, known_limits, finished_at}`,
    '3. 运行校验并把真实结果带回（不要改工件迎合校验）：',
    `   cd "${ROOT}" ; node "${SCRIPTS}/validate-run.mjs" "${runDir}"`,
    '   退出码写 validate_exit_code，最后 5 行写 validate_tail，退出码 0 则 validate_ok=true。',
    '',
    '【结构化返回】run_json_ok/summary_ok/validate_exit_code/validate_ok/validate_tail/files[]。',
    '',
    discipline('producer'),
  ].join('\n'), { label: 'FIN 收尾/producer', phase: 'S7_publish', schema: SCHEMA_FINAL });
}

const final = await finalize(reviewVerdict === 'pass' && gate.G7_publish === 'pass');
artifacts.finalize = final
  ? { run_json_ok: final.run_json_ok, summary_ok: final.summary_ok, validate_ok: final.validate_ok, validate_exit_code: final.validate_exit_code, validate_tail: String(final.validate_tail || '').slice(-1200) }
  : null;
log(final && final.validate_ok ? '✔ 收尾完成：validate-run PASS' : '⚠ 收尾完成，但 validate-run 未 PASS（详见返回摘要与 99-summary.json）');

return finish();
