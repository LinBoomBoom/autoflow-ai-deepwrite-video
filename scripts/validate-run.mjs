#!/usr/bin/env node
// scripts/validate-run.mjs
// 校验一次 run 的完整性：必需文件 / JSON 可解析 / schema 必填字段 / 门禁条件 / 预算自洽。
//
// v1（pipeline_version 缺省）：6 阶段 G0…S5 + G1…G4 规则（剧本→分镜→素材→自检→发布）。
// v2（pipeline_version="2.0"）：8 阶段 G0…S7 + G1…G7 规则（含建模定型/分片/组装/双平台发布）。
//
// 用法：node scripts/validate-run.mjs <runDir>
// 输出逐项 ✅/⚠️/❌，最后一行 PASS 或 FAIL: N 项；退出码 0/1。

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateJson, loadSchema, readJson, isDir } from './lib/schema-lite.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCHEMA_DIR = path.resolve(HERE, '..', 'schemas');
const DEFAULTS_FILE = path.resolve(HERE, '..', 'config', 'defaults.json');
const PLATFORMS_FILE = path.resolve(HERE, '..', 'config', 'platforms.json');

const log = (...args) => console.log(...args);
const results = [];
const ok = (msg) => results.push({ level: 'ok', msg });
const warn = (msg) => results.push({ level: 'warn', msg });
const bad = (msg) => results.push({ level: 'fail', msg });

const V1_FILES = [
  '00-brief.json', 'run.json', '10-script.json', '10-script.md', '20-shots.json',
  '30-assets/manifest.json', '30-assets/commands.md',
  '40-review/story.md', '40-review/visual.md', '40-review/platform.md', '40-review/review.json',
  '50-publish/publish.json', '50-publish/publish.md', '99-summary.json',
];
const V2_FILES = [
  '00-brief.json', 'run.json', '10-script.json', '10-script.md',
  '15-bible/bible.json', '15-bible/anchors.md',
  '20-shots.json', '25-segments.json',
  '30-assets/manifest.json', '30-assets/commands.md',
  '35-edit/edl.json', '35-edit/subtitles.srt',
  '35-master/master.json',
  '40-review/story.md', '40-review/visual.md', '40-review/platform.md', '40-review/review.json',
  '50-publish/douyin.json', '50-publish/hongguo.json', '50-publish/publish.md', '99-summary.json',
];
const V1_STAGES = ['G0_brief', 'S1_script', 'S2_storyboard', 'S3_assets', 'S4_review', 'S5_publish'];
const V2_STAGES = ['G0_brief', 'S1_script', 'S2_bible', 'S3_storyboard', 'S4_assets', 'S5_assembly', 'S6_review', 'S7_publish'];
const V2_GATES = ['G1_script', 'G2_bible', 'G3_storyboard', 'G4_assets', 'G5_assembly', 'G6_review', 'G7_publish'];

function loadDefaults() {
  const parsed = readJson(DEFAULTS_FILE);
  const d = parsed.ok ? parsed.value : {};
  return {
    min_scenes: d?.thresholds?.min_scenes ?? 3,
    min_shots_per_scene: d?.thresholds?.min_shots_per_scene ?? 2,
    max_shot_sec: d?.thresholds?.max_shot_sec ?? 8,
    duration_tolerance: d?.thresholds?.duration_tolerance ?? 0.15,
    assembly_tolerance: d?.thresholds?.assembly_duration_tolerance ?? 0.05,
    score_min: d?.thresholds?.story ?? 6,
    budget_stop_ratio: d?.budget_stop_ratio ?? 0.8,
    publish_title_max: d?.thresholds?.publish_title_max ?? 20,
    segment_min_shots: d?.segments?.min_shots ?? 2,
    segment_max_shots: d?.segments?.max_shots ?? 5,
    segment_min_sec: d?.segments?.min_sec ?? 8,
    segment_max_sec: d?.segments?.max_sec ?? 25,
    min_views: d?.bible?.min_views_per_character ?? 3,
    min_style_frames: d?.bible?.min_style_frames ?? 2,
  };
}

function pct(actual, expected) {
  return expected === 0 ? '0.0%' : `${(Math.abs(actual - expected) / expected * 100).toFixed(1)}%`;
}

function schemaCheck(name, value, label) {
  const schema = loadSchema(SCHEMA_DIR, name);
  if (schema === null) {
    warn(`schema 缺失：${name}.schema.json（跳过 ${label} 结构校验）`);
    return;
  }
  const errors = validateJson(value, schema);
  if (errors.length === 0) ok(`${label} 符合 ${name}.schema.json`);
  else for (const error of errors.slice(0, 15)) bad(`${label} schema 不符：${error}`);
}

function dirFiles(dir, re) {
  if (!isDir(dir)) return [];
  try {
    return fs.readdirSync(dir).filter((name) => re.test(name)).sort();
  } catch {
    return [];
  }
}

function main() {
  const runDirArg = process.argv[2];
  if (!runDirArg || runDirArg === '--help' || runDirArg === '-h') {
    log('用法: node scripts/validate-run.mjs <runDir>');
    process.exit(runDirArg ? 0 : 1);
  }
  const runDir = path.resolve(runDirArg);
  const defaults = loadDefaults();
  const rel = (p) => path.join(runDir, p);
  log(`📋 校验 run：${runDir}`);

  if (!isDir(runDir)) {
    log(`❌ FAIL: run 目录不存在：${runDir}`);
    process.exit(1);
  }

  // 先读 run.json 判定版本
  const runProbe = readJson(rel('run.json'));
  const version = runProbe.ok && runProbe.value && runProbe.value.pipeline_version === '2.0' ? '2.0' : '1.0';
  log(`   管线版本：${version === '2.0' ? 'v2（8 阶段 / G1–G7）' : 'v1（6 阶段，缺省）'}`);
  log('');

  if (version === '2.0') validateV2(runDir, defaults);
  else validateV1(runDir, defaults);

  for (const result of results) log(`${result.level === 'ok' ? '✅' : result.level === 'warn' ? '⚠️' : '❌'} ${result.msg}`);
  const failures = results.filter((r) => r.level === 'fail');
  const warnings = results.filter((r) => r.level === 'warn');
  const passed = results.filter((r) => r.level === 'ok').length;
  log('');
  if (failures.length === 0) {
    log(`PASS: ${passed} 项通过，${warnings.length} 项警告，0 项失败`);
    log(`结论：v${version} run 工件齐全、schema 合规、门禁全部通过`);
    process.exit(0);
  }
  log(`FAIL: ${failures.length} 项失败（另有 ${warnings.length} 项警告）`);
  for (const failure of failures) log(`  - ${failure.msg}`);
  process.exit(1);
}

/* ============================================================ v1 校验 */

function validateV1(runDir, defaults) {
  const rel = (p) => path.join(runDir, p);
  for (const file of V1_FILES) {
    if (fs.existsSync(rel(file))) ok(`存在 ${file}`);
    else bad(`缺少文件 ${file}`);
  }
  const sceneFiles = dirFiles(rel('20-shots'), /^scene-.+\.json$/i);
  if (sceneFiles.length > 0) ok(`存在 ${sceneFiles.length} 个分镜文件（20-shots/）`);
  else bad('缺少分镜文件（20-shots/scene-*.json）');

  const json = {};
  for (const file of ['00-brief.json', 'run.json', '10-script.json', '20-shots.json', '30-assets/manifest.json', '40-review/review.json', '50-publish/publish.json', '99-summary.json']) {
    const parsed = readJson(rel(file));
    if (parsed.ok) { json[file] = parsed.value; ok(`${file} JSON 可解析`); }
    else bad(`${file} JSON 解析失败：${parsed.error}`);
  }
  const brief = json['00-brief.json'];
  const runJson = json['run.json'];
  const script = json['10-script.json'];
  const merged = json['20-shots.json'];
  const manifest = json['30-assets/manifest.json'];
  const review = json['40-review/review.json'];
  const publish = json['50-publish/publish.json'];
  const summary = json['99-summary.json'];

  if (brief) schemaCheck('brief', brief, '00-brief.json');
  if (runJson) schemaCheck('run', runJson, 'run.json');
  if (script) schemaCheck('script', script, '10-script.json');
  if (manifest) schemaCheck('manifest', manifest, '30-assets/manifest.json');
  if (review) schemaCheck('review', review, '40-review/review.json');
  if (publish) schemaCheck('publish', publish, '50-publish/publish.json');

  if (brief) {
    if (typeof brief.duration_sec === 'number' && brief.duration_sec >= 15 && brief.duration_sec <= 180) ok(`brief.duration_sec=${brief.duration_sec}s 在 15-180s 内`);
    else bad(`brief.duration_sec=${brief.duration_sec} 超出 15-180s`);
    if (typeof brief.runId === 'string' && /^\d{8}-\d{4}-[A-Za-z0-9._-]+$/.test(brief.runId)) ok(`brief.runId 格式合法：${brief.runId}`);
    else bad(`brief.runId 格式不合法：${brief.runId}`);
  }

  const sceneIds = [];
  if (script) {
    const scenes = Array.isArray(script.scenes) ? script.scenes : [];
    if (scenes.length >= defaults.min_scenes) ok(`剧本场景数 ${scenes.length} ≥ ${defaults.min_scenes}`);
    else bad(`剧本场景数 ${scenes.length} < ${defaults.min_scenes}`);
    let sumEst = 0;
    const seen = new Set();
    scenes.forEach((scene, index) => {
      const id = scene?.scene_id;
      if (typeof id !== 'string' || id === '') bad(`scenes[${index}] 缺少 scene_id`);
      else if (seen.has(id)) bad(`scenes[${index}] scene_id 重复：${id}`);
      else { seen.add(id); sceneIds.push(id); }
      if (typeof scene?.est_sec === 'number') sumEst += scene.est_sec;
      else bad(`scenes[${index}].est_sec 不是数字`);
      if (!Array.isArray(scene?.beats) || scene.beats.length === 0) bad(`scenes[${index}] beats 为空`);
      if (!Array.isArray(scene?.dialogue)) bad(`scenes[${index}] 缺少 dialogue 数组`);
    });
    if (typeof brief?.duration_sec === 'number' && scenes.length > 0) {
      if (Math.abs(sumEst - brief.duration_sec) / brief.duration_sec <= defaults.duration_tolerance) ok(`剧本总时长 ${sumEst}s 与 brief ${brief.duration_sec}s 偏差 ${pct(sumEst, brief.duration_sec)} ≤ ${defaults.duration_tolerance * 100}%`);
      else bad(`剧本总时长 ${sumEst}s 与 brief ${brief.duration_sec}s 偏差 ${pct(sumEst, brief.duration_sec)} 超过 ${defaults.duration_tolerance * 100}%`);
    }
  }

  const allShots = [];
  for (const file of sceneFiles) {
    const parsed = readJson(rel(`20-shots/${file}`));
    if (!parsed.ok) { bad(`20-shots/${file} JSON 解析失败`); continue; }
    schemaCheck('shot', parsed.value, `20-shots/${file}`);
    const scene = parsed.value;
    const sceneId = scene?.scene_id;
    const shots = Array.isArray(scene?.shots) ? scene.shots : [];
    if (!String(file).includes(String(sceneId ?? ''))) warn(`20-shots/${file} 的 scene_id=${sceneId} 与文件名不一致`);
    if (shots.length < defaults.min_shots_per_scene) bad(`${file} 镜头数 ${shots.length} < ${defaults.min_shots_per_scene}`);
    else ok(`${file} 镜头数 ${shots.length} ≥ ${defaults.min_shots_per_scene}`);
    for (const shot of shots) {
      allShots.push({ ...shot, scene_id: sceneId });
      if (typeof shot?.duration_sec === 'number' && shot.duration_sec > defaults.max_shot_sec) bad(`镜头 ${shot?.shot_id} duration_sec=${shot.duration_sec}s 超过 ${defaults.max_shot_sec}s`);
      if (typeof shot?.prompt_zh === 'string' && /(心里|心想|内心|觉得|感到|意识到)/.test(shot.prompt_zh)) warn(`镜头 ${shot?.shot_id} 的 prompt_zh 可能含心理描写`);
      if (typeof shot?.est_cost_cny !== 'number') bad(`镜头 ${shot?.shot_id} 缺少数字型 est_cost_cny`);
    }
  }
  if (sceneIds.length > 0) for (const sceneId of sceneIds) {
    if (!sceneFiles.includes(`scene-${sceneId}.json`)) bad(`20-shots/ 缺少 scene-${sceneId}.json`);
  }
  const shotIds = allShots.map((shot) => shot.shot_id);
  const dup = shotIds.filter((id, index) => shotIds.indexOf(id) !== index);
  if (dup.length > 0) bad(`shot_id 重复：${[...new Set(dup)].join(', ')}`);
  else ok(`shot_id 唯一（共 ${allShots.length} 镜）`);
  const shotsTotal = allShots.reduce((sum, shot) => sum + Number(shot?.duration_sec ?? 0), 0);
  if (typeof brief?.duration_sec === 'number' && allShots.length > 0) {
    if (Math.abs(shotsTotal - brief.duration_sec) / brief.duration_sec <= defaults.duration_tolerance) ok(`分镜总时长 ${shotsTotal.toFixed(2)}s 偏差 ${pct(shotsTotal, brief.duration_sec)} ≤ ${defaults.duration_tolerance * 100}%`);
    else if (Math.abs(shotsTotal - brief.duration_sec) / brief.duration_sec <= 0.25) warn(`分镜总时长 ${shotsTotal.toFixed(2)}s 偏差 ${pct(shotsTotal, brief.duration_sec)}`);
    else bad(`分镜总时长 ${shotsTotal.toFixed(2)}s 偏差 ${pct(shotsTotal, brief.duration_sec)} 超过 25%`);
  }

  if (merged) {
    if (brief && merged.run_id !== brief.runId) bad(`20-shots.json run_id=${merged.run_id} 与 brief.runId=${brief.runId} 不一致`);
    if (allShots.length > 0 && Array.isArray(merged.shots)) {
      if (merged.shots.length !== allShots.length) bad(`20-shots.json 镜头数 ${merged.shots.length} ≠ 场景文件合计 ${allShots.length}`);
      else ok(`20-shots.json 镜头数 ${merged.shots.length} 与场景文件一致`);
    }
  }

  if (manifest) {
    if (brief && manifest.run_id !== brief.runId) bad(`manifest.run_id 与 brief.runId 不一致`);
    if (brief && typeof brief.dry_run === 'boolean' && manifest.dry_run !== brief.dry_run) bad(`manifest.dry_run 与 brief.dry_run 不一致`);
    const entries = Array.isArray(manifest.shots) ? manifest.shots : [];
    const statusCount = { ok: 0, mock: 0, failed: 0 };
    for (const entry of entries) {
      if (Object.hasOwn(statusCount, entry?.status)) statusCount[entry.status] += 1;
      else bad(`manifest 镜头 ${entry?.shot_id} 的 status=${entry?.status} 不在 ok|mock|failed`);
      if (entry?.status === 'failed') bad(`manifest 镜头 ${entry?.shot_id} status=failed：${entry.error ?? ''}`);
      if (typeof entry?.attempts !== 'number' || entry.attempts < 0) bad(`manifest 镜头 ${entry?.shot_id} attempts 缺失`);
      if (brief?.dry_run === true && entry?.status !== 'mock') bad(`dry_run=true 时镜头 ${entry?.shot_id} 的 status 必须是 mock`);
      if (brief?.dry_run === true && Number(entry?.cost_cny ?? 0) !== 0) bad(`dry_run=true 时镜头 ${entry?.shot_id} 的 cost_cny 必须为 0`);
    }
    ok(`manifest 状态统计：ok=${statusCount.ok} mock=${statusCount.mock} failed=${statusCount.failed}`);
    if (allShots.length > 0) {
      const manifestIds = new Set(entries.map((entry) => entry?.shot_id));
      const missing = allShots.map((shot) => shot.shot_id).filter((id) => !manifestIds.has(id));
      if (missing.length > 0) bad(`manifest 缺少镜头：${missing.join(', ')}`);
      else ok(`manifest 覆盖全部 ${allShots.length} 个镜头`);
    }
    const itemsSum = entries.reduce((sum, entry) => sum + Number(entry?.cost_cny ?? 0), 0);
    if (Number.isFinite(Number(manifest.total_cost_cny)) && Math.abs(Number(manifest.total_cost_cny) - itemsSum) <= 0.011) ok(`manifest.total_cost_cny=${manifest.total_cost_cny}`);
    else bad(`manifest.total_cost_cny 与逐镜合计 ${itemsSum.toFixed(2)} 不一致`);
    if (brief && typeof brief.budget_cny === 'number') {
      const ceiling = brief.budget_cny * defaults.budget_stop_ratio;
      if (Number(manifest.total_cost_cny) > ceiling) bad(`成本 ¥${manifest.total_cost_cny} 超过熔断线 ¥${ceiling.toFixed(2)}`);
      else ok(`成本 ¥${manifest.total_cost_cny} 未触及熔断线 ¥${ceiling.toFixed(2)}`);
    }
  }

  if (review) {
    if (review.verdict !== 'pass') bad(`review.verdict=${review.verdict}（要求 pass）`);
    else ok('review.verdict=pass');
    const scores = review.scores ?? {};
    for (const key of ['story', 'visual', 'compliance', 'publish_ready']) {
      const score = Number(scores[key]);
      if (!Number.isFinite(score)) bad(`review.scores.${key} 缺失`);
      else if (score < defaults.score_min) bad(`review.scores.${key}=${score} < ${defaults.score_min}`);
      else ok(`review.scores.${key}=${score} ≥ ${defaults.score_min}`);
    }
    const issues = Array.isArray(review.issues) ? review.issues : [];
    if (issues.some((issue) => issue?.severity === 'high')) bad('存在 severity=high 的 issue');
    else ok('无 severity=high 的 issue');
    if (Array.isArray(review.regen_shots) && review.regen_shots.length > 0) bad(`review.regen_shots 非空（${review.regen_shots.join(', ')}）`);
    else ok('review.regen_shots 为空');
  }

  if (publish) {
    if (publish.status !== 'ready') bad(`publish.status=${publish.status}（要求 ready）`);
    else ok('publish.status=ready');
    const checklist = Array.isArray(publish.checklist) ? publish.checklist : [];
    if (checklist.length === 0) bad('publish.checklist 为空');
    const notOk = checklist.filter((item) => item?.ok !== true);
    if (notOk.length > 0) bad(`publish.checklist 有 ${notOk.length} 项未通过`);
    else ok(`publish.checklist 全部 ${checklist.length} 项 ok`);
    const titles = Array.isArray(publish.title_options) ? publish.title_options : [];
    if (titles.length === 0) bad('publish.title_options 为空');
    else {
      const tooLong = titles.filter((title) => typeof title === 'string' && title.length > defaults.publish_title_max);
      if (tooLong.length > 0) warn(`标题超过 ${defaults.publish_title_max} 字`);
      else ok(`标题长度均 ≤ ${defaults.publish_title_max} 字`);
    }
  }

  if (runJson) {
    const stages = Array.isArray(runJson.stages) ? runJson.stages : [];
    const byId = new Map(stages.map((stage) => [stage.id, stage]));
    for (const id of V1_STAGES) {
      const stage = byId.get(id);
      if (!stage) bad(`run.json 缺少阶段 ${id}`);
      else if (stage.status !== 'done') bad(`run.json 阶段 ${id} 状态为 ${stage.status}（要求 done）`);
    }
    if (V1_STAGES.every((id) => byId.get(id)?.status === 'done')) ok('run.json 六个阶段均为 done');
    if (brief && runJson.run_id !== brief.runId) bad('run.json run_id 与 brief.runId 不一致');
    if (brief && runJson.dry_run !== brief.dry_run) bad('run.json dry_run 与 brief 不一致');
    if (runJson.gate?.G4_review !== 'pass') bad(`run.json gate.G4_review=${runJson.gate?.G4_review}（要求 pass）`);
    else ok('run.json gate.G4_review=pass');
    const spent = Number(runJson.budget?.spent_cny);
    const cap = Number(runJson.budget?.cap_cny);
    if (!Number.isFinite(spent) || !Number.isFinite(cap)) bad('run.json budget 缺失');
    else {
      if (brief && Math.abs(cap - Number(brief.budget_cny)) > 0.011) bad('run.json budget.cap_cny 与 brief 不一致');
      if (manifest && Math.abs(spent - Number(manifest.total_cost_cny ?? 0)) > 0.011) bad('run.json budget.spent_cny 与 manifest 不一致');
      else ok(`run.json budget.spent_cny=${spent} 与 manifest 一致`);
    }
  }

  if (summary && brief) {
    if (summary.run_id === brief.runId) ok('99-summary.json run_id 与 brief 一致');
    else bad('99-summary.json run_id 与 brief 不一致');
    if (summary.verdict === 'pass' || summary.ok === true) ok('99-summary.json 记录了通过结论');
    else warn('99-summary.json 没有 pass 结论');
  }
}

/* ============================================================ v2 校验 */

function validateV2(runDir, defaults) {
  const rel = (p) => path.join(runDir, p);

  // ---------- 1. 必需文件 ----------
  for (const file of V2_FILES) {
    if (fs.existsSync(rel(file))) ok(`存在 ${file}`);
    else bad(`缺少文件 ${file}`);
  }
  const sceneFiles = dirFiles(rel('20-shots'), /^scene-.+\.json$/i);
  if (sceneFiles.length > 0) ok(`存在 ${sceneFiles.length} 个分镜文件`);
  else bad('缺少 20-shots/scene-*.json');
  const segmentFiles = dirFiles(rel('25-segments'), /^seg-.+\.json$/i);
  if (segmentFiles.length > 0) ok(`存在 ${segmentFiles.length} 个分片文件（25-segments/）`);
  else bad('缺少 25-segments/seg-*.json');
  const segmentAssetFiles = dirFiles(rel('30-assets/segments'), /^seg-.+\.json$/i);
  if (segmentAssetFiles.length > 0) ok(`存在 ${segmentAssetFiles.length} 个片段产出记录（30-assets/segments/）`);
  else bad('缺少 30-assets/segments/seg-*.json');

  // ---------- 2. JSON 解析 + schema ----------
  const json = {};
  for (const file of ['00-brief.json', 'run.json', '10-script.json', '15-bible/bible.json', '20-shots.json', '25-segments.json', '30-assets/manifest.json', '35-edit/edl.json', '35-master/master.json', '40-review/review.json', '50-publish/douyin.json', '50-publish/hongguo.json', '99-summary.json']) {
    const parsed = readJson(rel(file));
    if (parsed.ok) { json[file] = parsed.value; ok(`${file} JSON 可解析`); }
    else bad(`${file} JSON 解析失败：${parsed.error}`);
  }
  const brief = json['00-brief.json'];
  const runJson = json['run.json'];
  const script = json['10-script.json'];
  const bible = json['15-bible/bible.json'];
  const merged = json['20-shots.json'];
  const segmentsMerged = json['25-segments.json'];
  const manifest = json['30-assets/manifest.json'];
  const edl = json['35-edit/edl.json'];
  const master = json['35-master/master.json'];
  const review = json['40-review/review.json'];
  const douyin = json['50-publish/douyin.json'];
  const hongguo = json['50-publish/hongguo.json'];
  const summary = json['99-summary.json'];

  if (brief) schemaCheck('brief', brief, '00-brief.json');
  if (runJson) schemaCheck('run', runJson, 'run.json');
  if (script) schemaCheck('script', script, '10-script.json');
  if (bible) schemaCheck('bible', bible, '15-bible/bible.json');
  if (manifest) schemaCheck('manifest', manifest, '30-assets/manifest.json');
  if (edl) schemaCheck('edl', edl, '35-edit/edl.json');
  if (master) schemaCheck('master', master, '35-master/master.json');
  if (review) schemaCheck('review', review, '40-review/review.json');
  if (douyin) schemaCheck('platform-publish', douyin, '50-publish/douyin.json');
  if (hongguo) schemaCheck('platform-publish', hongguo, '50-publish/hongguo.json');

  // ---------- 3. G1 剧本 ----------
  if (brief) {
    if (typeof brief.duration_sec === 'number' && brief.duration_sec >= 15 && brief.duration_sec <= 180) ok(`brief.duration_sec=${brief.duration_sec}s 在 15-180s`);
    else bad('brief.duration_sec 超出 15-180s');
    if (typeof brief.runId === 'string' && /^\d{8}-\d{4}-[A-Za-z0-9._-]+$/.test(brief.runId)) ok(`brief.runId 格式合法`);
    else bad('brief.runId 格式不合法');
  }
  const sceneIds = [];
  if (script) {
    const scenes = Array.isArray(script.scenes) ? script.scenes : [];
    if (scenes.length >= defaults.min_scenes) ok(`G1：场景数 ${scenes.length} ≥ ${defaults.min_scenes}`);
    else bad(`G1：场景数 ${scenes.length} < ${defaults.min_scenes}`);
    let sumEst = 0;
    scenes.forEach((scene, index) => {
      const id = scene?.scene_id;
      if (typeof id !== 'string' || id === '') bad(`scenes[${index}] 缺少 scene_id`);
      else if (sceneIds.includes(id)) bad(`scene_id 重复：${id}`);
      else sceneIds.push(id);
      if (!scene?.goal) bad(`G1：scenes[${index}] goal 为空`);
      if (!scene?.conflict) bad(`G1：scenes[${index}] conflict 为空`);
      if (!scene?.value_shift) bad(`G1：scenes[${index}] value_shift 为空`);
      if (typeof scene?.est_sec === 'number') sumEst += scene.est_sec;
      else bad(`scenes[${index}].est_sec 不是数字`);
    });
    if (typeof brief?.duration_sec === 'number' && scenes.length > 0) {
      if (Math.abs(sumEst - brief.duration_sec) / brief.duration_sec <= defaults.duration_tolerance) ok(`G1：剧本总时长 ${sumEst}s 偏差 ${pct(sumEst, brief.duration_sec)} ≤ ${defaults.duration_tolerance * 100}%`);
      else bad(`G1：剧本总时长 ${sumEst}s 偏差 ${pct(sumEst, brief.duration_sec)} 超 15%`);
    }
  }

  // ---------- 4. G2 建模定型 ----------
  if (bible) {
    if (bible.status === 'locked') ok('G2：bible.status=locked');
    else bad(`G2：bible.status=${bible.status}（要求 locked）`);
    if (typeof bible.version === 'string' && bible.version.trim()) ok(`G2：bible.version=${bible.version}`);
    else bad('G2：bible.version 为空');
    const anchors = bible.anchors || {};
    const characters = Array.isArray(bible.characters) ? bible.characters : [];
    const scenes = Array.isArray(bible.scenes) ? bible.scenes : [];
    const props = Array.isArray(bible.props) ? bible.props : [];
    const styleFrames = Array.isArray(bible.style_frames) ? bible.style_frames : [];
    if (characters.length > 0) ok(`G2：角色 ${characters.length} 个`);
    else bad('G2：bible.characters 为空');
    for (const character of characters) {
      const id = character?.id;
      const refs = character?.refs && typeof character.refs === 'object' ? character.refs : {};
      const views = ['front', 'side', 'three_quarter'].filter((view) => typeof refs[view] === 'string' && refs[view].trim());
      if (views.length >= defaults.min_views) ok(`G2：角色 ${id} 有三视图（${views.join('/')}）`);
      else bad(`G2：角色 ${id} 视图不足 ${defaults.min_views}（实际 ${views.join('/') || '无'}）`);
      if (typeof anchors.characters?.[id] === 'string' && anchors.characters[id].trim()) ok(`G2：角色 ${id} 有锚点串`);
      else bad(`G2：角色 ${id} 缺少 anchors.characters 锚点串`);
      if (typeof character?.negative === 'string' && character.negative.trim()) ok(`G2：角色 ${id} 有 negative`);
      else warn(`G2：角色 ${id} negative 为空`);
    }
    if (scenes.length > 0) ok(`G2：场景 ${scenes.length} 个`);
    else bad('G2：bible.scenes 为空');
    for (const scene of scenes) {
      const id = scene?.id;
      const refs = Array.isArray(scene?.plate?.refs) ? scene.plate.refs : [];
      if (refs.length >= 1) ok(`G2：场景 ${id} 有场布板（${refs.length} 张）`);
      else bad(`G2：场景 ${id} 缺少场布板 refs`);
      if (!Array.isArray(scene?.props)) warn(`G2：场景 ${id} 缺少道具清单`);
      if (typeof anchors.scenes?.[id] !== 'string' || !anchors.scenes[id].trim()) bad(`G2：场景 ${id} 缺少锚点串`);
    }
    for (const prop of props) {
      const id = prop?.id;
      if (!Array.isArray(prop?.refs) || prop.refs.length === 0) bad(`G2：道具 ${id} 缺少参考图`);
      if (typeof anchors.props?.[id] !== 'string' || !anchors.props[id].trim()) bad(`G2：道具 ${id} 缺少锚点串`);
    }
    if (props.length >= (defaults.min_props ?? 1)) ok(`G2：道具 ${props.length} 个`);
    else bad('G2：bible.props 为空');
    if (styleFrames.length >= defaults.min_style_frames) ok(`G2：风格帧 ${styleFrames.length} ≥ ${defaults.min_style_frames}`);
    else bad(`G2：风格帧 ${styleFrames.length} < ${defaults.min_style_frames}`);
    if (typeof anchors.negative === 'string' && anchors.negative.trim()) ok('G2：全局 negative 锚点存在');
    else bad('G2：anchors.negative 为空');
    if (fs.existsSync(rel('15-bible/anchors.md')) && fs.statSync(rel('15-bible/anchors.md')).size > 0) ok('G2：anchors.md 存在且非空');
    else bad('G2：15-bible/anchors.md 缺失或为空');
  }

  // ---------- 5. G3 分镜 + 分片 ----------
  const allShots = [];
  for (const file of sceneFiles) {
    const parsed = readJson(rel(`20-shots/${file}`));
    if (!parsed.ok) { bad(`20-shots/${file} JSON 解析失败`); continue; }
    schemaCheck('shot', parsed.value, `20-shots/${file}`);
    const shots = Array.isArray(parsed.value?.shots) ? parsed.value.shots : [];
    for (const shot of shots) allShots.push({ ...shot, scene_id: parsed.value?.scene_id });
  }
  const shotIds = allShots.map((shot) => shot.shot_id);
  const dupShots = shotIds.filter((id, index) => shotIds.indexOf(id) !== index);
  if (dupShots.length > 0) bad(`G3：shot_id 重复：${[...new Set(dupShots)].join(', ')}`);
  else ok(`G3：shot_id 唯一（${shotIds.length} 镜）`);

  const characterIds = new Set((Array.isArray(bible?.characters) ? bible.characters : []).map((item) => item?.id));
  const sceneIdSet = new Set((Array.isArray(bible?.scenes) ? bible.scenes : []).map((item) => item?.id));
  const propIds = new Set((Array.isArray(bible?.props) ? bible.props : []).map((item) => item?.id));
  const styleFrameIds = new Set((Array.isArray(bible?.style_frames) ? bible.style_frames : []).map((item) => item?.id));

  for (const shot of allShots) {
    if (typeof shot?.duration_sec === 'number' && shot.duration_sec > defaults.max_shot_sec) bad(`G3：镜头 ${shot?.shot_id} duration=${shot.duration_sec}s 超过 ${defaults.max_shot_sec}s`);
    const refs = shot?.refs && typeof shot.refs === 'object' ? shot.refs : null;
    if (!refs) { bad(`G3：镜头 ${shot?.shot_id} 缺少 refs`); continue; }
    const refProblems = [];
    for (const characterId of Array.isArray(refs.characters) ? refs.characters : []) if (!characterIds.has(characterId)) refProblems.push(`角色 ${characterId}`);
    if (refs.scene && !sceneIdSet.has(refs.scene)) refProblems.push(`场景 ${refs.scene}`);
    for (const propId of Array.isArray(refs.props) ? refs.props : []) if (!propIds.has(propId)) refProblems.push(`道具 ${propId}`);
    if (refs.style_frame && !styleFrameIds.has(refs.style_frame)) refProblems.push(`风格帧 ${refs.style_frame}`);
    if (refProblems.length > 0) bad(`G3：镜头 ${shot?.shot_id} 引用了 bible 不存在的 id：${refProblems.join('、')}`);
  }
  if (allShots.every((shot) => shot?.refs)) ok('G3：所有镜头都带 bible refs');

  const segments = [];
  for (const file of segmentFiles) {
    const parsed = readJson(rel(`25-segments/${file}`));
    if (!parsed.ok) { bad(`25-segments/${file} JSON 解析失败`); continue; }
    schemaCheck('segment', parsed.value, `25-segments/${file}`);
    const segment = parsed.value;
    segments.push(segment);
    const shots = Array.isArray(segment?.shots) ? segment.shots : [];
    if (shots.length < defaults.segment_min_shots || shots.length > defaults.segment_max_shots) bad(`G3：片段 ${segment.segment_id} 镜头数 ${shots.length} 不在 ${defaults.segment_min_shots}–${defaults.segment_max_shots}`);
    else ok(`G3：片段 ${segment.segment_id} 镜头数 ${shots.length} 合规`);
    const duration = Number(segment?.duration);
    if (!Number.isFinite(duration) || duration < defaults.segment_min_sec || duration > defaults.segment_max_sec) bad(`G3：片段 ${segment.segment_id} 时长 ${segment?.duration}s 不在 ${defaults.segment_min_sec}–${defaults.segment_max_sec}s`);
    else ok(`G3：片段 ${segment.segment_id} 时长 ${duration}s 合规`);
    if (!Array.isArray(segment?.shots) || segment.shots.length !== shots.length) bad(`G3：片段 ${segment.segment_id} shots 字段异常`);
    const links = Array.isArray(segment?.chain?.links) ? segment.chain.links : [];
    if (links.length !== Math.max(0, shots.length - 1)) bad(`G3：片段 ${segment.segment_id} chain.links 数 ${links.length} ≠ 镜头数-1（${shots.length - 1}）`);
    else ok(`G3：片段 ${segment.segment_id} chain.links 连续（${links.length} 条）`);
    const continuous = links.every((link, index) => link?.from === shots[index] && link?.to === shots[index + 1] && link?.mode === 'fl2v');
    if (continuous) ok(`G3：片段 ${segment.segment_id} 链首尾相接（fl2v）`);
    else bad(`G3：片段 ${segment.segment_id} 链不连续（第 N 镜尾帧 ≠ 第 N+1 镜首帧）`);
    if (segment?.chain?.first_frame?.shot_id !== shots[0]) bad(`G3：片段 ${segment.segment_id} first_frame 不是首镜`);
    if (segment?.chain?.last_frame?.shot_id !== shots[shots.length - 1]) bad(`G3：片段 ${segment.segment_id} last_frame 不是末镜`);
    if (segment?.chain?.first_frame?.mode !== 'ref2v') bad(`G3：片段 ${segment.segment_id} 首镜 mode 应为 ref2v`);
    const segmentShotIds = new Set(allShots.map((shot) => shot.shot_id));
    for (const shotId of shots) if (!segmentShotIds.has(shotId)) bad(`G3：片段 ${segment.segment_id} 引用了不存在的镜头 ${shotId}`);
  }
  // 每场 1 段
  const scenesCovered = new Map();
  for (const segment of segments) {
    const sceneId = segment?.scene_id;
    scenesCovered.set(sceneId, (scenesCovered.get(sceneId) ?? 0) + 1);
  }
  for (const sceneId of sceneIds) {
    const count = scenesCovered.get(sceneId) ?? 0;
    if (count === 1) ok(`G3：场景 ${sceneId} 恰好 1 个片段`);
    else bad(`G3：场景 ${sceneId} 片段数 ${count} ≠ 1`);
  }
  if (segmentsMerged) {
    if (brief && segmentsMerged.run_id !== brief.runId) bad('25-segments.json run_id 与 brief 不一致');
    if (Array.isArray(segmentsMerged.segments) && segmentsMerged.segments.length !== segments.length) bad(`25-segments.json 片段数 ${segmentsMerged.segments.length} ≠ 片段文件数 ${segments.length}`);
    else ok('25-segments.json 与片段文件数一致');
    if (Array.isArray(segmentsMerged.segments)) {
      const mergedShotCount = segmentsMerged.segments.reduce((sum, segment) => sum + (Array.isArray(segment.shots) ? segment.shots.length : 0), 0);
      if (mergedShotCount !== allShots.length) bad(`25-segments.json 镜头合计 ${mergedShotCount} ≠ 分镜 ${allShots.length}`);
      else ok('25-segments.json 镜头合计与分镜一致');
    }
  }

  // ---------- 6. G4 分片产出 ----------
  if (manifest) {
    if (brief && manifest.run_id !== brief.runId) bad('G4：manifest.run_id 与 brief 不一致');
    if (brief && typeof brief.dry_run === 'boolean' && manifest.dry_run !== brief.dry_run) bad('G4：manifest.dry_run 与 brief 不一致');
    const entries = Array.isArray(manifest.shots) ? manifest.shots : [];
    const statusCount = { ok: 0, mock: 0, failed: 0 };
    for (const entry of entries) {
      if (Object.hasOwn(statusCount, entry?.status)) statusCount[entry.status] += 1;
      else bad(`G4：镜头 ${entry?.shot_id} status=${entry?.status} 非法`);
      if (entry?.status === 'failed') bad(`G4：镜头 ${entry?.shot_id} status=failed`);
      if (brief?.dry_run === true && entry?.status !== 'mock') bad(`G4：dry_run 下镜头 ${entry?.shot_id} 必须 mock`);
      if (brief?.dry_run === true && Number(entry?.cost_cny ?? 0) !== 0) bad(`G4：dry_run 下镜头 ${entry?.shot_id} cost 必须 0`);
    }
    ok(`G4：manifest 状态统计 ok=${statusCount.ok} mock=${statusCount.mock} failed=${statusCount.failed}`);
    const manifestIds = new Set(entries.map((entry) => entry?.shot_id));
    const missing = shotIds.filter((id) => !manifestIds.has(id));
    if (missing.length > 0) bad(`G4：manifest 缺少镜头 ${missing.join(', ')}`);
    else ok(`G4：manifest 覆盖全部 ${shotIds.length} 镜`);
    const manifestSegments = Array.isArray(manifest.segments) ? manifest.segments : [];
    if (manifestSegments.length !== segments.length) bad(`G4：manifest.segments 数 ${manifestSegments.length} ≠ 片段数 ${segments.length}`);
    else ok('G4：manifest.segments 覆盖全部片段');
    for (const segment of manifestSegments) {
      if (segment?.chain_ok !== true) bad(`G4：片段 ${segment?.segment_id} chain_ok≠true`);
    }
    if (manifestSegments.length > 0 && manifestSegments.every((segment) => segment?.chain_ok === true)) ok('G4：全部片段 chain_ok=true');
    const itemsSum = entries.reduce((sum, entry) => sum + Number(entry?.cost_cny ?? 0), 0);
    if (Number.isFinite(Number(manifest.total_cost_cny)) && Math.abs(Number(manifest.total_cost_cny) - itemsSum) <= 0.011) ok(`G4：manifest.total_cost_cny=${manifest.total_cost_cny} 与逐镜合计一致`);
    else bad('G4：manifest.total_cost_cny 与逐镜合计不一致');
    if (brief && typeof brief.budget_cny === 'number') {
      const ceiling = brief.budget_cny * defaults.budget_stop_ratio;
      if (Number(manifest.total_cost_cny) > ceiling) bad(`G4：成本 ¥${manifest.total_cost_cny} 超过熔断线 ¥${ceiling.toFixed(2)}`);
      else ok(`G4：成本 ¥${manifest.total_cost_cny} 未触及熔断线 ¥${ceiling.toFixed(2)}`);
    }
  }

  // ---------- 7. G5 组装 ----------
  if (edl) {
    const timeline = Array.isArray(edl.timeline) ? edl.timeline : [];
    const edlSegments = new Set(timeline.map((item) => item?.segment_id));
    const missingSegments = segments.map((segment) => segment.segment_id).filter((id) => !edlSegments.has(id));
    if (missingSegments.length > 0) bad(`G5：edl 未覆盖片段：${missingSegments.join(', ')}`);
    else ok(`G5：edl 覆盖全部 ${segments.length} 个片段`);
    if (typeof edl.total_duration === 'number' && brief && typeof brief.duration_sec === 'number') {
      const deviation = Math.abs(edl.total_duration - brief.duration_sec) / brief.duration_sec;
      if (deviation <= defaults.assembly_tolerance) ok(`G5：edl 总时长 ${edl.total_duration}s 与 brief 偏差 ${pct(edl.total_duration, brief.duration_sec)} ≤ ${defaults.assembly_tolerance * 100}%`);
      else bad(`G5：edl 总时长 ${edl.total_duration}s 与 brief 偏差 ${pct(edl.total_duration, brief.duration_sec)} 超过 ${defaults.assembly_tolerance * 100}%`);
    }
    if (Number.isInteger(edl.fps) && edl.fps > 0) ok(`G5：edl.fps=${edl.fps}`);
    else bad('G5：edl.fps 非法');
  }
  const subtitleFile = rel('35-edit/subtitles.srt');
  if (fs.existsSync(subtitleFile)) {
    const text = fs.readFileSync(subtitleFile, 'utf8').trim();
    if (text.length > 0 && text.includes('-->')) ok(`G5：subtitles.srt 非空（${text.length} 字符）`);
    else bad('G5：subtitles.srt 为空或缺少时间轴');
  }
  if (master) {
    const platforms = master.platforms && typeof master.platforms === 'object' ? master.platforms : {};
    for (const platform of ['douyin', 'hongguo']) {
      const spec = platforms[platform];
      if (spec && typeof spec === 'object' && spec.resolution && spec.aspect && spec.container && typeof spec.duration === 'number') ok(`G5：master 含 ${platform} 规格`);
      else bad(`G5：master.platforms.${platform} 缺失或不完整`);
    }
    if (typeof master.duration === 'number' && brief && typeof brief.duration_sec === 'number' && Math.abs(master.duration - brief.duration_sec) / brief.duration_sec <= defaults.assembly_tolerance) ok(`G5：master.duration=${master.duration}s 与 brief 一致`);
    else bad('G5：master.duration 与 brief 偏差超过装配容差');
    if (master.audio && typeof master.audio.loudness === 'string' && master.audio.loudness) ok('G5：master.audio.loudness 存在');
    else bad('G5：master.audio.loudness 缺失');
  }

  // ---------- 8. G6 自检 ----------
  if (review) {
    if (review.verdict !== 'pass') bad(`G6：review.verdict=${review.verdict}（要求 pass）`);
    else ok('G6：review.verdict=pass');
    const scores = review.scores ?? {};
    for (const key of ['story', 'visual', 'compliance', 'publish_ready']) {
      const score = Number(scores[key]);
      if (!Number.isFinite(score)) bad(`G6：scores.${key} 缺失`);
      else if (score < defaults.score_min) bad(`G6：scores.${key}=${score} < ${defaults.score_min}`);
      else ok(`G6：scores.${key}=${score} ≥ ${defaults.score_min}`);
    }
    const issues = Array.isArray(review.issues) ? review.issues : [];
    if (issues.some((issue) => issue?.severity === 'high')) bad('G6：存在 high issue');
    else ok('G6：无 high issue');
    if (Array.isArray(review.regen_shots) && review.regen_shots.length > 0) bad('G6：regen_shots 非空');
    else ok('G6：regen_shots 为空');
    if (review.bible_anchors_checked === true) ok('G6：visual 已核对 bible 锚点');
    else bad('G6：review.bible_anchors_checked≠true（visual 必须核对 bible 锚点）');
  }

  // ---------- 9. G7 双平台发布 ----------
  let platformSpec = null;
  try {
    platformSpec = JSON.parse(fs.readFileSync(PLATFORMS_FILE, 'utf8')).platforms ?? null;
  } catch {
    warn('config/platforms.json 不可读，G7 按内置最小规则校验');
  }
  const platformPackages = { douyin, hongguo };
  for (const platformId of ['douyin', 'hongguo']) {
    const pkg = platformPackages[platformId];
    const spec = platformSpec?.[platformId] ?? null;
    const label = platformId === 'douyin' ? '抖音' : '红果';
    if (!pkg) { bad(`G7：缺少 ${label}（${platformId}）发布包`); continue; }
    if (pkg.platform !== platformId) bad(`G7：${label}包 platform=${pkg.platform}（应为 ${platformId}）`);
    if (pkg.status !== 'ready') bad(`G7：${label}包 status=${pkg.status}（要求 ready）`);
    else ok(`G7：${label}包 status=ready`);
    const checklist = Array.isArray(pkg.checklist) ? pkg.checklist : [];
    if (checklist.length === 0) bad(`G7：${label}包 checklist 为空`);
    const notOk = checklist.filter((item) => item?.ok !== true);
    if (notOk.length > 0) bad(`G7：${label}包 checklist 有 ${notOk.length} 项未通过`);
    else ok(`G7：${label}包 checklist 全通过（${checklist.length} 项）`);
    const required = Array.isArray(spec?.required_fields) ? spec.required_fields : [];
    const missing = required.filter((field) => pkg[field] === undefined || pkg[field] === null);
    if (missing.length === 0) ok(`G7：${label}包必需字段齐全（${required.join('/')}）`);
    else bad(`G7：${label}包缺字段 ${missing.join(', ')}`);
    if (platformId === 'douyin' && spec) {
      const titles = Array.isArray(pkg.title_options) ? pkg.title_options : [];
      const tooLong = titles.filter((title) => typeof title === 'string' && title.length > spec.copy.title_max_chars);
      if (tooLong.length > 0) warn(`G7：抖音标题超过 ${spec.copy.title_max_chars} 字`);
      if (typeof pkg.description === 'string' && pkg.description.length > spec.copy.description_max_chars) warn(`G7：抖音文案超过 ${spec.copy.description_max_chars} 字`);
      const hashtags = Array.isArray(pkg.hashtags) ? pkg.hashtags : [];
      if (hashtags.length < spec.copy.hashtags.min || hashtags.length > spec.copy.hashtags.max) warn(`G7：抖音话题数 ${hashtags.length} 不在 ${spec.copy.hashtags.min}-${spec.copy.hashtags.max}`);
      const duration = Number(pkg.duration_sec ?? master?.platforms?.douyin?.duration);
      if (Number.isFinite(duration) && (duration < spec.video.duration_sec.min || duration > spec.video.duration_sec.max)) bad(`G7：抖音时长 ${duration}s 不在 ${spec.video.duration_sec.min}-${spec.video.duration_sec.max}s`);
    }
    if (platformId === 'hongguo' && spec) {
      const drama = pkg.drama && typeof pkg.drama === 'object' ? pkg.drama : null;
      const episode = pkg.episode && typeof pkg.episode === 'object' ? pkg.episode : null;
      if (!drama) bad('G7：红果包缺少 drama 剧集信息');
      if (!episode) bad('G7：红果包缺少 episode 本集信息');
      const dramaFields = Array.isArray(spec.drama_required_fields) ? spec.drama_required_fields : [];
      const missingDrama = dramaFields.filter((field) => drama?.[field] === undefined || drama?.[field] === null);
      if (drama && missingDrama.length === 0) ok('G7：红果剧集信息齐全');
      else if (drama) bad(`G7：红果剧集信息缺 ${missingDrama.join(', ')}`);
      if (episode) {
        if (typeof episode.index !== 'number') bad('G7：红果 episode.index 缺失');
        if (typeof episode.title !== 'string' || !episode.title) bad('G7：红果 episode.title 缺失');
        if (typeof episode.synopsis !== 'string' || !episode.synopsis) bad('G7：红果 episode.synopsis 缺失');
        else if (episode.synopsis.length > spec.copy.synopsis_max_chars) warn(`G7：红果简介超过 ${spec.copy.synopsis_max_chars} 字`);
      }
      const duration = Number(pkg.episode?.duration_sec ?? master?.platforms?.hongguo?.duration);
      if (Number.isFinite(duration) && (duration < spec.video.duration_sec.min || duration > spec.video.duration_sec.max)) bad(`G7：红果单集时长 ${duration}s 不在 ${spec.video.duration_sec.min}-${spec.video.duration_sec.max}s`);
      if (duration >= spec.video.duration_sec.min) ok(`G7：红果单集时长 ${duration}s 达标`);
    }
  }

  // ---------- 10. run.json 状态机 ----------
  if (runJson) {
    const stages = Array.isArray(runJson.stages) ? runJson.stages : [];
    const byId = new Map(stages.map((stage) => [stage.id, stage]));
    for (const id of V2_STAGES) {
      const stage = byId.get(id);
      if (!stage) bad(`run.json 缺少阶段 ${id}`);
      else if (stage.status !== 'done') bad(`run.json 阶段 ${id} 状态为 ${stage.status}（要求 done）`);
    }
    if (V2_STAGES.every((id) => byId.get(id)?.status === 'done')) ok('run.json 八个阶段均为 done');
    if (runJson.pipeline_version === '2.0') ok('run.json pipeline_version=2.0');
    else bad('run.json pipeline_version≠2.0');
    if (brief && runJson.run_id !== brief.runId) bad('run.json run_id 与 brief 不一致');
    if (brief && runJson.dry_run !== brief.dry_run) bad('run.json dry_run 与 brief 不一致');
    for (const gateId of V2_GATES) {
      if (runJson.gate?.[gateId] !== 'pass') bad(`run.json gate.${gateId}=${runJson.gate?.[gateId]}（要求 pass）`);
    }
    if (V2_GATES.every((gateId) => runJson.gate?.[gateId] === 'pass')) ok('run.json G1–G7 全部 pass');
    const spent = Number(runJson.budget?.spent_cny);
    const cap = Number(runJson.budget?.cap_cny);
    if (!Number.isFinite(spent) || !Number.isFinite(cap)) bad('run.json budget 缺失');
    else {
      if (brief && Math.abs(cap - Number(brief.budget_cny)) > 0.011) bad('run.json budget.cap_cny 与 brief 不一致');
      if (manifest && Math.abs(spent - Number(manifest.total_cost_cny ?? 0)) > 0.011) bad('run.json budget.spent_cny 与 manifest 不一致');
      else ok(`run.json budget.spent_cny=${spent} 与 manifest 一致`);
    }
  }

  // ---------- 11. 99-summary ----------
  if (summary && brief) {
    if (summary.run_id === brief.runId) ok('99-summary.json run_id 与 brief 一致');
    else bad('99-summary.json run_id 与 brief 不一致');
    if (summary.pipeline_version === '2.0') ok('99-summary.json pipeline_version=2.0');
    else bad('99-summary.json pipeline_version≠2.0');
    if (summary.verdict === 'pass' || summary.ok === true) ok('99-summary.json 记录了通过结论');
    else warn('99-summary.json 没有 pass 结论');
  }
}

main();
