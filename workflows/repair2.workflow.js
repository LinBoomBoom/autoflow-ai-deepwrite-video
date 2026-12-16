// =============================================================================
// workflows/repair2.workflow.js — 制片台 v2「片段链感知」定向修复（DSH workflow 脚本正文）
// -----------------------------------------------------------------------------
// 本文件是 DSH `workflow` 工具的脚本正文，不是独立 node 程序；勿直接 node 运行。
// 语法/结构校验：node scripts/check-workflow.mjs workflows/repair2.workflow.js
//
// 用途：工作台/自检给出 regen_shots（要重出的镜头）后：
//   1) 找出这些镜头所属的片段（25-segments/<segId>.json）；
//   2) 片段内从「第一个要重出的镜头」起，把该镜及其下游镜头全部重出（链重新接）；
//   3) 重写这些镜头的 30-assets/shot-*.json、所属片段的 30-assets/segments/<segId>.json，
//      再重写 manifest.json / commands.md；
//   4) 重跑 editor：edl.json / subtitles.srt / master.json（时长可能变化）；
//   5) producer 回写 run.json 的 S4/S5 明细并跑 validate-run.mjs。
//
// args：{ runId, dryRun, root, assetRoot, regen_shots: string[], reason }
// =============================================================================

const cfg = args && typeof args === 'object' ? args : {};
const ROOT = String(cfg.root || '.').replace(/\\/g, '/').replace(/\/+$/, '') || '.';
const ASSETS = String(cfg.assetRoot || ROOT).replace(/\\/g, '/').replace(/\/+$/, '') || '.';
const RUN_ID = typeof cfg.runId === 'string' ? cfg.runId.trim() : '';
const REGEN_SHOTS = Array.isArray(cfg.regen_shots) ? cfg.regen_shots.filter((id) => typeof id === 'string' && id) : [];
const DRY = cfg.dryRun !== false;
const REASON = typeof cfg.reason === 'string' ? cfg.reason : '';

const RUN_DIR = RUN_ID ? `${ROOT}/runs/${RUN_ID}` : '';
const SCRIPTS = `${ASSETS}/scripts`;
const CONTRACT = `${ASSETS}/references/contract.md`;
const DEFAULTS_JSON = `${ASSETS}/config/defaults.json`;
const REGISTRY_JSON = `${ASSETS}/config/skills-registry.json`;
const PLATFORMS_JSON = `${ASSETS}/config/platforms.json`;
const ROLES = `${ASSETS}/roles`;
const PARALLEL = Math.min(6, Math.max(1, Number(cfg.parallel) || 6));

const stages = [];
const artifacts = {};
if (!RUN_DIR) return { run_id: '', pipeline_version: '2.0', stages: [{ id: 'R1_segments', status: 'failed', detail: '缺少 args.runId' }], gate: {}, artifacts: {}, ok: false };
if (REGEN_SHOTS.length === 0) return { run_id: RUN_ID, pipeline_version: '2.0', stages: [{ id: 'R1_segments', status: 'failed', detail: '缺少 args.regen_shots（要重出的镜头 id）' }], gate: {}, artifacts: {}, ok: false };

function pushStage(id, status, agentName, artifact, detail) {
  const entry = { id, status, agent: agentName, artifact, detail: String(detail ?? '').slice(0, 300) };
  const existing = stages.find((stage) => stage.id === id);
  if (existing) Object.assign(existing, entry);
  else stages.push(entry);
}
function chunk(items, size) {
  const out = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
function num(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback ?? 0;
}
function base(roleKey, roleName) {
  return [
    `【身份】你是「DeepWrite 制片台」v2 定向修复流水线的 ${roleName}。`,
    `【契约】${CONTRACT} + v2 规格（docs/05-v2-pipeline-spec.md）；角色提示词 ${ROLES}/${roleKey}.md。`,
    `【run】${RUN_DIR}；【dry_run】${DRY}。`,
  ].join('\n');
}
function discipline(roleKey, extra) {
  return [
    '【纪律】只写本角色负责的文件；不虚报；dry_run 不调付费 API、不伪造 mp4；JSON 必须合法且字段与 v2 规格一致。',
    extra || '',
    '完成后 1-3 句汇报：改了哪些绝对路径 + 关键数字。',
  ].filter(Boolean).join('\n');
}

// ---------------------------------------------------------------- schemas

const SCHEMA_LOAD = {
  type: 'object',
  properties: {
    run_id: { type: 'string' },
    dirty_segments: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          segment_id: { type: 'string' },
          scene_id: { type: 'string' },
          shots: { type: 'array', items: { type: 'string' } },
          regen_from_index: { type: 'integer' },
          regen_shots: { type: 'array', items: { type: 'string' } },
          downstream_shots: { type: 'array', items: { type: 'string' } },
        },
        required: ['segment_id', 'scene_id', 'shots', 'regen_from_index', 'regen_shots', 'downstream_shots'],
      },
    },
    clean_segments: { type: 'integer' },
    notes: { type: 'string' },
  },
  required: ['run_id', 'dirty_segments', 'clean_segments', 'notes'],
};

const SCHEMA_SEGMENT_FIX = {
  type: 'object',
  properties: {
    segment_id: { type: 'string' },
    status: { type: 'string', enum: ['ok', 'mock', 'failed'] },
    chain_ok: { type: 'boolean' },
    cost_cny: { type: 'number' },
    shot_count: { type: 'integer' },
    regen_count: { type: 'integer' },
    notes: { type: 'string' },
  },
  required: ['segment_id', 'status', 'chain_ok', 'cost_cny', 'shot_count', 'regen_count', 'notes'],
};

const SCHEMA_MERGE = {
  type: 'object',
  properties: {
    manifest_ok: { type: 'boolean' },
    segments_merged_ok: { type: 'boolean' },
    edl_ok: { type: 'boolean' },
    master_ok: { type: 'boolean' },
    subtitles_ok: { type: 'boolean' },
    total_duration: { type: 'number' },
    total_cost_cny: { type: 'number' },
    notes: { type: 'string' },
  },
  required: ['manifest_ok', 'segments_merged_ok', 'edl_ok', 'master_ok', 'subtitles_ok', 'total_duration', 'total_cost_cny', 'notes'],
};

const SCHEMA_FINAL = {
  type: 'object',
  properties: {
    ok: { type: 'boolean' },
    validate_ok: { type: 'boolean' },
    validate_exit_code: { type: 'integer' },
    validate_tail: { type: 'string' },
    notes: { type: 'string' },
  },
  required: ['ok', 'validate_ok', 'validate_exit_code', 'validate_tail', 'notes'],
};

function finish(ok, error) {
  return {
    run_id: RUN_ID,
    pipeline_version: '2.0',
    mode: 'repair2',
    dry_run: DRY,
    run_dir: RUN_DIR,
    ok: ok === true,
    error: error || '',
    regen_shots: REGEN_SHOTS,
    reason: REASON,
    stages,
    artifacts,
  };
}

// ---------------------------------------------------------------- R1 定位

phase('R1_locate');
log(`R1 启动：${REGEN_SHOTS.join(', ')} → 定位所属片段并标记下游镜头`);

const loadPrompt = [
  base('editor', 'R1 片段链定位（editor · 只读分析）'),
  '',
  '【任务】读分片计划与 manifest，找出需要重出的片段，并算出「片段内下游镜头」范围（用于重接首尾帧链）。',
  '',
  '【输入】',
  `- 分片汇总：${RUN_DIR}/25-segments.json`,
  `- 分片文件：${RUN_DIR}/25-segments/seg-*.json`,
  `- 素材 manifest：${RUN_DIR}/30-assets/manifest.json`,
  `- 要重出的镜头：${JSON.stringify(REGEN_SHOTS)}`,
  '',
  '【规则】',
  '1. 对每个 regen 镜头，找到包含它的片段（25-segments.json 的 segments[].shots）。',
  '2. 该片段内：regen_from_index = 第一个 regen 镜头在 shots 中的下标；',
  '   regen_shots = 该下标起、且属于本次 regen 集合的镜头；',
  '   downstream_shots = 该下标之后的所有镜头（含非 regen 的）——它们必须一起重出，因为首尾帧链要重新接。',
  '3. 其余片段记为 clean_segments 计数。',
  '4. 只读，不修改任何文件。',
  '',
  '【结构化返回】run_id/dirty_segments[{segment_id,scene_id,shots,regen_from_index,regen_shots,downstream_shots}]/clean_segments/notes。',
  '',
  discipline('editor'),
].join('\n');

const load = await agent(loadPrompt, { label: 'R1 片段定位/editor', phase: 'R1_locate', schema: SCHEMA_LOAD });
if (!load || !Array.isArray(load.dirty_segments)) return (pushStage('R1_locate', 'failed', 'editor', '25-segments.json', 'R1 定位失败'), finish(false, 'R1 未返回结构化结果'));
artifacts.dirty = load.dirty_segments.map((item) => ({ segment_id: item.segment_id, scene_id: item.scene_id, regen_shots: item.regen_shots, downstream_shots: item.downstream_shots }));
pushStage('R1_locate', 'done', 'editor', '25-segments.json', `${load.dirty_segments.length} 个片段受影响 / ${load.clean_segments} 个片段不动`);
log(`✔ R1 定位：${load.dirty_segments.map((item) => `${item.segment_id}(${item.regen_shots.length}+${item.downstream_shots.length})`).join(', ')}`);

// ---------------------------------------------------------------- R2 重出片段

phase('R2_regen');
log(`R2 启动：${load.dirty_segments.length} 个片段重出（含下游镜头重接链）`);

function regenPrompt(dirty) {
  const regenAll = [...new Set([...(dirty.regen_shots || []), ...(dirty.downstream_shots || [])])];
  return [
    base('asset-director', `R2 片段重出（asset-director · ${dirty.segment_id}）`),
    '',
    `【本次只修复片段 ${dirty.segment_id}（场景 ${dirty.scene_id}）】`,
    '',
    '【任务】从片段内第一个要重出的镜头起，把该镜及其下游镜头按新的首尾帧链接重新产出，并重写片段记录。',
    '',
    '【输入】',
    `- 片段计划：${RUN_DIR}/25-segments/${dirty.segment_id}.json（shots 顺序：${JSON.stringify(dirty.shots)}）`,
    `- 本场分镜：${RUN_DIR}/20-shots/scene-${dirty.scene_id}.json`,
    `- bible：${RUN_DIR}/15-bible/bible.json（refs 与锚点串唯一来源）`,
    `- 模型/单价：${REGISTRY_JSON}；dry_run=${DRY}`,
    '',
    '【要重出的镜头（含下游重接）】',
    ...regenAll.map((shotId) => `- ${shotId}`),
    '',
    '【输出（绝对路径）】',
    ...regenAll.map((shotId) => `- 覆盖写 ${RUN_DIR}/30-assets/shot-${shotId}.json（字段同契约 4.4，attempts 在原值 +1，dry_run 下 status=mock、cost=0）`),
    `- 覆盖写 ${RUN_DIR}/30-assets/segments/${dirty.segment_id}.json：{segment_id,scene_id,shots[],mode_chain:[{shot_id,mode,input_ref}],chain_ok,cost,attempts}`,
    '',
    '【规则】',
    '1. 片段内首镜仍为 ref2v（参考 bible 三视图/场布板）；被重出链的起点镜头用 fl2v 接「上一镜尾帧」，后续依次 fl2v；',
    '2. 未在重出清单里的镜头文件不要动；',
    '3. 片段记录里的 chain_ok 只有在「首镜 ref2v + 相邻镜头首尾帧相接」成立时才为 true；',
    '4. dry_run 下不得伪造 mp4；command 写真实可执行命令。',
    '',
    '【结构化返回】segment_id/status/chain_ok/cost_cny/shot_count/regen_count/notes。',
    '',
    discipline('asset-director'),
  ].join('\n');
}

const regenResults = [];
for (const batch of chunk(load.dirty_segments, PARALLEL)) {
  const part = await parallel(batch.map((dirty) => async () =>
    agent(regenPrompt(dirty), { label: `R2 ${dirty.segment_id}/asset`, phase: 'R2_regen', schema: SCHEMA_SEGMENT_FIX })));
  regenResults.push(...part);
}
const failedRegen = load.dirty_segments.filter((dirty, index) => !regenResults[index] || regenResults[index].status === 'failed');
if (failedRegen.length > 0) return (pushStage('R2_regen', 'failed', 'asset-director', '30-assets/', `片段重出失败：${failedRegen.map((item) => item.segment_id).join(', ')}`), finish(false, 'R2 片段重出失败'));
pushStage('R2_regen', 'done', 'asset-director', '30-assets/segments/', `${load.dirty_segments.length} 片段重出完成`);
log(`✔ R2 完成：${regenResults.map((item) => item.segment_id).join(', ')}`);

// ---------------------------------------------------------------- R3 重写汇总/EDL/母版

phase('R3_rewrite');
log('R3 启动：重写 manifest / 25-segments / edl / subtitles / master');

const merge = await agent([
  base('editor', 'R3 汇总重写（editor）'),
  '',
  '【任务】片段重出后，重算所有汇总与组装产物（不要改分镜与剧本）。',
  '',
  '步骤：',
  `1. cd "${ROOT}"；运行 node "${SCRIPTS}/merge-segments.mjs" "${RUN_DIR}"（重写 25-segments.json）。`,
  `2. 重写 ${RUN_DIR}/30-assets/manifest.json：读全部 30-assets/shot-*.json 与 30-assets/segments/*.json，`,
  '   {run_id, pipeline_version:"2.0", dry_run, generated_at, shots:[...], segments:[{segment_id,scene_id,shots[],chain_ok,cost,attempts}], total_cost_cny}。',
  `3. 更新 ${RUN_DIR}/30-assets/commands.md（重出镜头的命令）。`,
  `4. 重写 ${RUN_DIR}/35-edit/edl.json：覆盖全部片段，时间轴按新时长重新累加；total_duration 与 brief.duration_sec 偏差 ≤5%。`,
  `5. 重写 ${RUN_DIR}/35-edit/subtitles.srt（按新时间轴）。`,
  `6. 重写 ${RUN_DIR}/35-master/master.json：含 douyin/hongguo 两套规格（字段以 ${PLATFORMS_JSON} 为准）。`,
  '',
  '【结构化返回】manifest_ok/segments_merged_ok/edl_ok/master_ok/subtitles_ok/total_duration/total_cost_cny/notes。',
  '',
  discipline('editor'),
].join('\n'), { label: 'R3 汇总重写/editor', phase: 'R3_rewrite', schema: SCHEMA_MERGE });

const rewriteOk = !!merge && merge.manifest_ok === true && merge.segments_merged_ok === true && merge.edl_ok === true && merge.master_ok === true && merge.subtitles_ok === true;
pushStage('R3_rewrite', rewriteOk ? 'done' : 'failed', 'editor', '35-edit/edl.json', merge ? `manifest=${merge.manifest_ok} edl=${merge.edl_ok} master=${merge.master_ok} 总时长=${merge.total_duration}s` : '未返回');
if (!rewriteOk) return finish(false, 'R3 汇总/EDL/母版重写失败');
artifacts.total_duration = merge.total_duration;
artifacts.total_cost_cny = merge.total_cost_cny;
log(`✔ R3 完成：总时长 ${merge.total_duration}s，成本 ¥${merge.total_cost_cny}`);

// ---------------------------------------------------------------- R4 收尾

phase('R4_finalize');
const final = await agent([
  base('producer', 'R4 收尾（producer）'),
  '',
  '【任务】把本次修复写回 run.json 的阶段明细与门禁，并跑校验。',
  `1. 更新 ${RUN_DIR}/run.json：S4_assets / S5_assembly 阶段的 detail 追加「repair2: 片段 ${load.dirty_segments.map((item) => item.segment_id).join(',')} 已重出（含下游重接）」；`,
  '   budget.spent_cny 用 manifest.total_cost_cny；gate.G4_assets / G5_assembly 依据 manifest.chain_all_ok 与 edl/master 结果决定 pass；pipeline_version 保持 "2.0"。',
  '2. 在 run.json 追加 repair 记录字段（可选）：{repairs:[{at, reason, regen_shots, segments}]}。',
  `3. 运行：cd "${ROOT}" ; node "${SCRIPTS}/validate-run.mjs" "${RUN_DIR}"，把真实退出码与最后 5 行带回。`,
  '不要为了让校验通过而删除文件或改数据。',
  '',
  '【结构化返回】ok/validate_ok/validate_exit_code/validate_tail/notes。',
  '',
  discipline('producer'),
].join('\n'), { label: 'R4 收尾/producer', phase: 'R4_finalize', schema: SCHEMA_FINAL });

artifacts.finalize = final || null;
pushStage('R4_finalize', final && final.ok ? 'done' : 'failed', 'producer', 'run.json', final ? `validate_exit=${final.validate_exit_code}` : '未返回');
return finish(!!(final && final.ok), final ? '' : 'R4 收尾返回失败');
