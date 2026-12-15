#!/usr/bin/env node
// scripts/validate-run.mjs
// 校验一次 run 的完整性：必需文件 / JSON 可解析 / schema 必填字段 / 时长自洽 /
// manifest status 与预算 / review verdict 与分数 / publish checklist / run.json 门禁。
// 纯 node 标准库，无第三方依赖（schema 校验用 lib/schema-lite.mjs 的子集实现）。
//
// 用法：
//   node scripts/validate-run.mjs <runDir>
//   node scripts/validate-run.mjs runs/20261215-1540-night-store
//
// 输出：逐项 ✅ / ⚠️ / ❌，最后一行是 PASS 或 FAIL: N 项（可 grep）
// 退出码：0=PASS / 1=FAIL

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateJson, loadSchema, readJson, isDir } from './lib/schema-lite.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCHEMA_DIR = path.resolve(HERE, '..', 'schemas');
const DEFAULTS_FILE = path.resolve(HERE, '..', 'config', 'defaults.json');

const log = (...args) => console.log(...args);

const results = [];
const ok = (msg) => results.push({ level: 'ok', msg });
const warn = (msg) => results.push({ level: 'warn', msg });
const bad = (msg) => results.push({ level: 'fail', msg });

const REQUIRED_FILES = [
  '00-brief.json',
  'run.json',
  '10-script.json',
  '10-script.md',
  '20-shots.json',
  '30-assets/manifest.json',
  '30-assets/commands.md',
  '40-review/story.md',
  '40-review/visual.md',
  '40-review/platform.md',
  '40-review/review.json',
  '50-publish/publish.json',
  '50-publish/publish.md',
  '99-summary.json',
];

function loadDefaults() {
  const parsed = readJson(DEFAULTS_FILE);
  const d = parsed.ok ? parsed.value : {};
  return {
    min_scenes: d?.thresholds?.min_scenes ?? 3,
    min_shots_per_scene: d?.thresholds?.min_shots_per_scene ?? 2,
    max_shot_sec: d?.thresholds?.max_shot_sec ?? 8,
    duration_tolerance: d?.thresholds?.duration_tolerance ?? 0.15,
    score_min: d?.thresholds?.story ?? 6,
    budget_stop_ratio: d?.budget_stop_ratio ?? 0.8,
    publish_title_max: d?.thresholds?.publish_title_max ?? 20,
  };
}

function pctText(actual, expected) {
  const deviation = expected === 0 ? 0 : Math.abs(actual - expected) / expected;
  return `${(deviation * 100).toFixed(1)}%`;
}

function schemaCheck(file, name, value, label) {
  const schema = loadSchema(SCHEMA_DIR, name);
  if (schema === null) {
    warn(`schema 文件缺失：schemas/${name}.schema.json（跳过 ${label} 结构校验）`);
    return;
  }
  const errors = validateJson(value, schema);
  if (errors.length === 0) ok(`${label} 符合 ${name}.schema.json`);
  else for (const error of errors.slice(0, 20)) bad(`${label} schema 不符：${error}`);
}

function main() {
  const runDirArg = process.argv[2];
  if (!runDirArg || runDirArg === '--help' || runDirArg === '-h') {
    log('用法: node scripts/validate-run.mjs <runDir>');
    log('示例: node scripts/validate-run.mjs runs/20261215-1540-night-store');
    process.exit(runDirArg ? 0 : 1);
  }

  const runDir = path.resolve(runDirArg);
  const defaults = loadDefaults();
  const rel = (p) => path.join(runDir, p);

  log(`📋 校验 run：${runDir}`);
  log('');

  if (!isDir(runDir)) {
    log(`❌ FAIL: run 目录不存在：${runDir}`);
    process.exit(1);
  }

  // ---------- 1. 必需文件 ----------
  for (const file of REQUIRED_FILES) {
    if (fs.existsSync(rel(file))) ok(`存在 ${file}`);
    else bad(`缺少文件 ${file}`);
  }
  const sceneDir = rel('20-shots');
  const sceneFiles = isDir(sceneDir)
    ? fs.readdirSync(sceneDir).filter((f) => /^scene-.+\.json$/i.test(f))
    : [];
  if (sceneFiles.length > 0) ok(`存在 ${sceneFiles.length} 个分镜文件（20-shots/）`);
  else bad('缺少分镜文件（20-shots/scene-*.json）');

  // ---------- 2. JSON 可解析 + schema ----------
  const json = {};
  for (const file of ['00-brief.json', 'run.json', '10-script.json', '20-shots.json', '30-assets/manifest.json', '40-review/review.json', '50-publish/publish.json', '99-summary.json']) {
    const parsed = readJson(rel(file));
    if (parsed.ok) {
      json[file] = parsed.value;
      ok(`${file} JSON 可解析`);
    } else {
      bad(`${file} JSON 解析失败：${parsed.error}`);
    }
  }

  const brief = json['00-brief.json'];
  const runJson = json['run.json'];
  const script = json['10-script.json'];
  const merged = json['20-shots.json'];
  const manifest = json['30-assets/manifest.json'];
  const review = json['40-review/review.json'];
  const publish = json['50-publish/publish.json'];
  const summary = json['99-summary.json'];

  if (brief) schemaCheck('00-brief.json', 'brief', brief, '00-brief.json');
  if (runJson) schemaCheck('run.json', 'run', runJson, 'run.json');
  if (script) schemaCheck('10-script.json', 'script', script, '10-script.json');
  if (manifest) schemaCheck('30-assets/manifest.json', 'manifest', manifest, '30-assets/manifest.json');
  if (review) schemaCheck('40-review/review.json', 'review', review, '40-review/review.json');
  if (publish) schemaCheck('50-publish/publish.json', 'publish', publish, '50-publish/publish.json');

  // ---------- 3. brief ----------
  if (brief) {
    if (typeof brief.duration_sec === 'number' && brief.duration_sec >= 15 && brief.duration_sec <= 180) {
      ok(`brief.duration_sec=${brief.duration_sec}s 在 15-180s 内`);
    } else {
      bad(`brief.duration_sec=${brief.duration_sec} 超出 15-180s`);
    }
    if (typeof brief.runId === 'string' && /^\d{8}-\d{4}-[A-Za-z0-9._-]+$/.test(brief.runId)) ok(`brief.runId 格式合法：${brief.runId}`);
    else bad(`brief.runId 格式不合法：${brief.runId}`);
  }

  // ---------- 4. 剧本 ----------
  const sceneIds = [];
  if (script) {
    const scenes = Array.isArray(script.scenes) ? script.scenes : [];
    if (scenes.length >= defaults.min_scenes) ok(`剧本场景数 ${scenes.length} ≥ ${defaults.min_scenes}`);
    else bad(`剧本场景数 ${scenes.length} < ${defaults.min_scenes}`);

    let sumEst = 0;
    const seenIds = new Set();
    scenes.forEach((scene, index) => {
      const id = scene?.scene_id;
      if (typeof id !== 'string' || id === '') bad(`scenes[${index}] 缺少 scene_id`);
      else if (seenIds.has(id)) bad(`scenes[${index}] scene_id 重复：${id}`);
      else {
        seenIds.add(id);
        sceneIds.push(id);
      }
      if (typeof scene?.est_sec === 'number') sumEst += scene.est_sec;
      else bad(`scenes[${index}].est_sec 不是数字`);
      if (!Array.isArray(scene?.beats) || scene.beats.length === 0) bad(`scenes[${index}] beats 为空`);
      if (!Array.isArray(scene?.dialogue)) bad(`scenes[${index}] 缺少 dialogue 数组`);
    });

    if (typeof brief?.duration_sec === 'number' && scenes.length > 0) {
      const deviation = pctText(sumEst, brief.duration_sec);
      if (Math.abs(sumEst - brief.duration_sec) / brief.duration_sec <= defaults.duration_tolerance) {
        ok(`剧本总时长 ${sumEst}s 与 brief ${brief.duration_sec}s 偏差 ${deviation} ≤ ${defaults.duration_tolerance * 100}%`);
      } else {
        bad(`剧本总时长 ${sumEst}s 与 brief ${brief.duration_sec}s 偏差 ${deviation} 超过 ${defaults.duration_tolerance * 100}%`);
      }
    }
  }

  // ---------- 5. 分镜（按场景文件） ----------
  const allShots = [];
  if (isDir(sceneDir)) {
    for (const file of sceneFiles) {
      const parsed = readJson(path.join(sceneDir, file));
      if (!parsed.ok) {
        bad(`20-shots/${file} JSON 解析失败：${parsed.error}`);
        continue;
      }
      schemaCheck(`20-shots/${file}`, 'shot', parsed.value, `20-shots/${file}`);
      const scene = parsed.value;
      const sceneId = scene?.scene_id;
      const shots = Array.isArray(scene?.shots) ? scene.shots : [];
      if (!file.includes(String(sceneId ?? ''))) warn(`20-shots/${file} 的 scene_id=${sceneId} 与文件名不一致`);
      if (shots.length < defaults.min_shots_per_scene) bad(`${file} 镜头数 ${shots.length} < ${defaults.min_shots_per_scene}`);
      else ok(`${file} 镜头数 ${shots.length} ≥ ${defaults.min_shots_per_scene}`);
      for (const shot of shots) {
        allShots.push({ ...shot, scene_id: sceneId, __file: file });
        if (typeof shot?.duration_sec === 'number' && shot.duration_sec > defaults.max_shot_sec) {
          bad(`镜头 ${shot?.shot_id} duration_sec=${shot.duration_sec}s 超过单镜上限 ${defaults.max_shot_sec}s`);
        }
        if (typeof shot?.prompt_zh === 'string' && /(心里|心想|内心|觉得|感到|意识到)/.test(shot.prompt_zh)) {
          warn(`镜头 ${shot?.shot_id} 的 prompt_zh 可能含心理描写（不可拍）：${shot.prompt_zh.slice(0, 40)}...`);
        }
        if (typeof shot?.est_cost_cny !== 'number') bad(`镜头 ${shot?.shot_id} 缺少数字型 est_cost_cny`);
      }
    }
    if (sceneIds.length > 0) {
      for (const sceneId of sceneIds) {
        const expected = `scene-${sceneId}.json`;
        if (!sceneFiles.includes(expected)) bad(`20-shots/ 缺少 ${expected}（剧本有该场但没分镜）`);
      }
    }
    const shotIds = allShots.map((shot) => shot.shot_id);
    const duplicated = shotIds.filter((id, index) => shotIds.indexOf(id) !== index);
    if (duplicated.length > 0) bad(`shot_id 重复：${[...new Set(duplicated)].join(', ')}`);
    else ok(`shot_id 唯一（共 ${allShots.length} 镜）`);

    const shotsTotal = allShots.reduce((sum, shot) => sum + Number(shot?.duration_sec ?? 0), 0);
    if (typeof brief?.duration_sec === 'number' && allShots.length > 0) {
      const deviation = pctText(shotsTotal, brief.duration_sec);
      if (Math.abs(shotsTotal - brief.duration_sec) / brief.duration_sec <= defaults.duration_tolerance) {
        ok(`分镜总时长 ${shotsTotal.toFixed(2)}s 与 brief ${brief.duration_sec}s 偏差 ${deviation} ≤ ${defaults.duration_tolerance * 100}%`);
      } else if (Math.abs(shotsTotal - brief.duration_sec) / brief.duration_sec <= 0.25) {
        warn(`分镜总时长 ${shotsTotal.toFixed(2)}s 与 brief ${brief.duration_sec}s 偏差 ${deviation}（>${defaults.duration_tolerance * 100}%，可接受上限 25%）`);
      } else {
        bad(`分镜总时长 ${shotsTotal.toFixed(2)}s 与 brief ${brief.duration_sec}s 偏差 ${deviation} 超过 25%`);
      }
    }
  }

  // ---------- 6. 20-shots.json 与场景文件自洽 ----------
  if (merged) {
    if (brief && merged.run_id !== brief.runId) bad(`20-shots.json run_id=${merged.run_id} 与 brief.runId=${brief.runId} 不一致`);
    if (allShots.length > 0 && Array.isArray(merged.shots)) {
      if (merged.shots.length !== allShots.length) bad(`20-shots.json 镜头数 ${merged.shots.length} ≠ 场景文件合计 ${allShots.length}（可能未重新 merge-shots）`);
      else ok(`20-shots.json 镜头数 ${merged.shots.length} 与场景文件一致`);
      const sceneSum = allShots.reduce((sum, shot) => sum + Number(shot?.duration_sec ?? 0), 0);
      const mergedSum = Number(merged.total_duration_sec ?? NaN);
      if (Number.isFinite(mergedSum) && Math.abs(mergedSum - sceneSum) <= 0.51) {
        ok(`20-shots.json total_duration_sec=${mergedSum}s 与场景文件一致`);
      } else {
        bad(`20-shots.json total_duration_sec=${merged.total_duration_sec} 与场景文件合计 ${sceneSum.toFixed(2)}s 不一致（请重跑 merge-shots）`);
      }
    }
  }

  // ---------- 7. manifest ----------
  if (manifest) {
    if (brief && manifest.run_id !== brief.runId) bad(`manifest.run_id=${manifest.run_id} 与 brief.runId=${brief.runId} 不一致`);
    if (brief && typeof brief.dry_run === 'boolean' && manifest.dry_run !== brief.dry_run) {
      bad(`manifest.dry_run=${manifest.dry_run} 与 brief.dry_run=${brief.dry_run} 不一致`);
    }
    const entries = Array.isArray(manifest.shots) ? manifest.shots : [];
    const statusCount = { ok: 0, mock: 0, failed: 0 };
    for (const entry of entries) {
      if (Object.hasOwn(statusCount, entry?.status)) statusCount[entry.status] += 1;
      else bad(`manifest 镜头 ${entry?.shot_id} 的 status=${entry?.status} 不在 ok|mock|failed 内`);
      if (entry?.status === 'failed') bad(`manifest 镜头 ${entry?.shot_id} status=failed：${entry.error ?? '无错误信息'}`);
      if (typeof entry?.attempts !== 'number' || entry.attempts < 0) bad(`manifest 镜头 ${entry?.shot_id} attempts 缺失或为负`);
      else if (entry.status !== 'failed' && entry.attempts < 1) bad(`manifest 镜头 ${entry?.shot_id} status=${entry.status} 但 attempts<1`);
      else if (entry.status === 'failed' && entry.attempts === 0) warn(`manifest 镜头 ${entry?.shot_id} 没有发起过生成（attempts=0，可能是预算熔断跳过）`);
      if (brief?.dry_run === true) {
        if (entry?.status !== 'ok' && entry?.status !== 'mock') bad(`dry_run=true 时镜头 ${entry?.shot_id} 的 status 必须是 mock（实际 ${entry?.status}）`);
        if (Number(entry?.cost_cny ?? 0) !== 0) bad(`dry_run=true 时镜头 ${entry?.shot_id} 的 cost_cny 必须为 0（实际 ${entry?.cost_cny}）`);
      }
    }
    ok(`manifest 状态统计：ok=${statusCount.ok} mock=${statusCount.mock} failed=${statusCount.failed}`);

    if (allShots.length > 0) {
      const manifestIds = new Set(entries.map((entry) => entry?.shot_id));
      const missing = allShots.map((shot) => shot.shot_id).filter((id) => !manifestIds.has(id));
      if (missing.length > 0) bad(`manifest 缺少镜头：${missing.join(', ')}`);
      else ok(`manifest 覆盖全部 ${allShots.length} 个镜头`);
    }

    const itemsSum = entries.reduce((sum, entry) => sum + Number(entry?.cost_cny ?? 0), 0);
    const declared = Number(manifest.total_cost_cny ?? NaN);
    if (Number.isFinite(declared) && Math.abs(declared - itemsSum) <= 0.011) {
      ok(`manifest.total_cost_cny=${declared} 与逐镜合计一致`);
    } else {
      bad(`manifest.total_cost_cny=${manifest.total_cost_cny} 与逐镜合计 ${itemsSum.toFixed(2)} 不一致`);
    }
    if (brief && typeof brief.budget_cny === 'number') {
      const ceiling = brief.budget_cny * defaults.budget_stop_ratio;
      if (declared > ceiling) bad(`成本 ¥${declared} 超过预算熔断线 ¥${ceiling.toFixed(2)}（${defaults.budget_stop_ratio * 100}% × ¥${brief.budget_cny}）`);
      else ok(`成本 ¥${declared} 未触及熔断线 ¥${ceiling.toFixed(2)}`);
    }
  }

  // ---------- 8. review ----------
  if (review) {
    if (review.verdict !== 'pass') {
      bad(`review.verdict=${review.verdict}（S4 门禁要求 pass）；regen_shots=${JSON.stringify(review.regen_shots ?? [])}，blocking=${JSON.stringify(review.blocking ?? [])}`);
    } else {
      ok('review.verdict=pass');
    }
    const scores = review.scores ?? {};
    for (const key of ['story', 'visual', 'compliance', 'publish_ready']) {
      const score = Number(scores[key]);
      if (!Number.isFinite(score)) bad(`review.scores.${key} 缺失或非数字`);
      else if (score < defaults.score_min) bad(`review.scores.${key}=${score} < 门禁阈值 ${defaults.score_min}`);
      else ok(`review.scores.${key}=${score} ≥ ${defaults.score_min}`);
    }
    const issues = Array.isArray(review.issues) ? review.issues : [];
    const high = issues.filter((issue) => issue?.severity === 'high');
    if (high.length > 0) bad(`存在 ${high.length} 条 severity=high 的 issue（必须 revise）`);
    else ok('无 severity=high 的 issue');
    if (Array.isArray(review.regen_shots) && review.regen_shots.length > 0) {
      bad(`review.regen_shots 非空（${review.regen_shots.join(', ')}）→ 应回灌 S3 重跑后再发布`);
    } else {
      ok('review.regen_shots 为空');
    }
  }

  // ---------- 9. publish ----------
  if (publish) {
    if (publish.status !== 'ready') bad(`publish.status=${publish.status}（要求 ready）`);
    else ok('publish.status=ready');
    const checklist = Array.isArray(publish.checklist) ? publish.checklist : [];
    if (checklist.length === 0) bad('publish.checklist 为空');
    const notOk = checklist.filter((item) => item?.ok !== true);
    if (notOk.length > 0) bad(`publish.checklist 有 ${notOk.length} 项未通过：${notOk.map((item) => item?.item).join('；')}`);
    else ok(`publish.checklist 全部 ${checklist.length} 项 ok`);
    const titles = Array.isArray(publish.title_options) ? publish.title_options : [];
    if (titles.length === 0) bad('publish.title_options 为空');
    else {
      const tooLong = titles.filter((title) => typeof title === 'string' && title.length > defaults.publish_title_max);
      if (tooLong.length > 0) warn(`标题超过 ${defaults.publish_title_max} 字（契约标注为可选门禁）：${tooLong.join(' / ')}`);
      else ok(`标题长度均 ≤ ${defaults.publish_title_max} 字`);
    }
    if (brief && typeof publish.platform === 'string' && publish.platform !== brief.platform) {
      warn(`publish.platform=${publish.platform} 与 brief.platform=${brief.platform} 不一致`);
    }
    if (brief && typeof publish.duration_sec === 'number' && typeof brief.duration_sec === 'number') {
      const deviation = pctText(publish.duration_sec, brief.duration_sec);
      if (Math.abs(publish.duration_sec - brief.duration_sec) / brief.duration_sec <= defaults.duration_tolerance) {
        ok(`publish.duration_sec=${publish.duration_sec}s 与 brief 偏差 ${deviation} ≤ ${defaults.duration_tolerance * 100}%`);
      } else {
        warn(`publish.duration_sec=${publish.duration_sec}s 与 brief ${brief.duration_sec}s 偏差 ${deviation}`);
      }
    }
  }

  // ---------- 10. run.json 状态机 ----------
  if (runJson) {
    const stageIds = ['G0_brief', 'S1_script', 'S2_storyboard', 'S3_assets', 'S4_review', 'S5_publish'];
    const stages = Array.isArray(runJson.stages) ? runJson.stages : [];
    const byId = new Map(stages.map((stage) => [stage.id, stage]));
    for (const id of stageIds) {
      const stage = byId.get(id);
      if (!stage) bad(`run.json 缺少阶段 ${id}`);
      else if (stage.status !== 'done') bad(`run.json 阶段 ${id} 状态为 ${stage.status}（要求 done）`);
    }
    if (stageIds.every((id) => byId.get(id)?.status === 'done')) ok('run.json 六个阶段均为 done');
    if (brief && runJson.run_id !== brief.runId) bad(`run.json run_id=${runJson.run_id} 与 brief.runId=${brief.runId} 不一致`);
    if (brief && runJson.dry_run !== brief.dry_run) bad(`run.json dry_run=${runJson.dry_run} 与 brief.dry_run=${brief.dry_run} 不一致`);
    if (runJson.gate && runJson.gate.G4_review !== 'pass') bad(`run.json gate.G4_review=${runJson.gate.G4_review}（要求 pass）`);
    else ok('run.json gate.G4_review=pass');
    const spent = Number(runJson.budget?.spent_cny ?? NaN);
    const cap = Number(runJson.budget?.cap_cny ?? NaN);
    if (!Number.isFinite(spent) || !Number.isFinite(cap)) bad('run.json budget.cap_cny / spent_cny 缺失或非数字');
    else {
      if (brief && Math.abs(cap - Number(brief.budget_cny)) > 0.011) bad(`run.json budget.cap_cny=${cap} 与 brief.budget_cny=${brief.budget_cny} 不一致`);
      if (manifest && Math.abs(spent - Number(manifest.total_cost_cny ?? 0)) > 0.011) {
        bad(`run.json budget.spent_cny=${spent} 与 manifest.total_cost_cny=${manifest.total_cost_cny} 不一致`);
      } else {
        ok(`run.json budget.spent_cny=${spent} 与 manifest 一致`);
      }
    }
  }

  // ---------- 11. 99-summary ----------
  if (summary && brief) {
    if (summary.run_id === brief.runId) ok('99-summary.json run_id 与 brief 一致');
    else bad(`99-summary.json run_id=${summary.run_id} 与 brief.runId=${brief.runId} 不一致`);
    if (summary.verdict === 'pass' || summary.ok === true) ok('99-summary.json 记录了通过结论');
    else warn('99-summary.json 没有 pass/ok 结论字段');
  }

  // ---------- 输出 ----------
  for (const result of results) {
    const icon = result.level === 'ok' ? '✅' : result.level === 'warn' ? '⚠️' : '❌';
    log(`${icon} ${result.msg}`);
  }
  const failures = results.filter((result) => result.level === 'fail');
  const warnings = results.filter((result) => result.level === 'warn');
  log('');
  if (failures.length === 0) {
    log(`PASS: ${results.filter((r) => r.level === 'ok').length} 项通过，${warnings.length} 项警告，0 项失败`);
    log(`结论：run 工件齐全、schema 合规、时长与预算自洽、门禁全部通过`);
    process.exit(0);
  }
  log(`FAIL: ${failures.length} 项失败（另有 ${warnings.length} 项警告）`);
  for (const failure of failures) log(`  - ${failure.msg}`);
  process.exit(1);
}

main();
