#!/usr/bin/env node
// scripts/merge-shots.mjs
// 合并 runs/<runId>/20-shots/scene-*.json → runs/<runId>/20-shots.json
// 纯 node 标准库，无第三方依赖，幂等（重复执行结果一致，仅 merged_at 变化）。
//
// 用法：
//   node scripts/merge-shots.mjs <runDir>
//   node scripts/merge-shots.mjs runs/20261215-1540-night-store
//   node scripts/merge-shots.mjs <runDir> --check   # 只校验，不写文件
//
// 退出码：0=成功 / 1=失败（缺目录、无场景文件、JSON 损坏、shot_id 重复）

import fs from 'node:fs';
import path from 'node:path';
import { readJson, isDir } from './lib/schema-lite.mjs';

const log = (...args) => console.log(...args);

function parseArgs(argv) {
  const out = { runDir: '', check: false };
  for (const arg of argv.slice(2)) {
    if (arg === '--check') out.check = true;
    else if (arg === '--help' || arg === '-h') out.help = true;
    else if (!out.runDir) out.runDir = arg;
    else throw new Error(`无法识别的参数：${arg}`);
  }
  return out;
}

function usage() {
  log('用法: node scripts/merge-shots.mjs <runDir> [--check]');
  log('示例: node scripts/merge-shots.mjs runs/20261215-1540-night-store');
}

function main() {
  const args = parseArgs(process.argv);
  if (args.help || !args.runDir) {
    usage();
    process.exit(args.help ? 0 : 1);
  }

  const runDir = path.resolve(args.runDir);
  if (!isDir(runDir)) {
    log(`❌ FAIL: run 目录不存在：${runDir}`);
    process.exit(1);
  }
  const shotsDir = path.join(runDir, '20-shots');
  if (!isDir(shotsDir)) {
    log(`❌ FAIL: 缺少分镜目录：${shotsDir}`);
    process.exit(1);
  }

  const sceneFiles = fs
    .readdirSync(shotsDir)
    .filter((name) => /^scene-.+\.json$/i.test(name))
    .sort((a, b) => a.localeCompare(b, 'zh-Hans-CN', { numeric: true }));

  if (sceneFiles.length === 0) {
    log(`❌ FAIL: ${shotsDir} 下没有任何 scene-*.json`);
    process.exit(1);
  }

  const errors = [];
  const scenes = [];
  const shots = [];
  const seenShotIds = new Set();

  for (const file of sceneFiles) {
    const full = path.join(shotsDir, file);
    const parsed = readJson(full);
    if (!parsed.ok) {
      errors.push(`${file} JSON 解析失败：${parsed.error}`);
      continue;
    }
    const scene = parsed.value;
    if (!scene || typeof scene !== 'object' || Array.isArray(scene)) {
      errors.push(`${file} 顶层必须是对象`);
      continue;
    }
    const sceneId = typeof scene.scene_id === 'string' ? scene.scene_id : '';
    if (!sceneId) errors.push(`${file} 缺少 scene_id`);
    const list = Array.isArray(scene.shots) ? scene.shots : [];
    if (list.length === 0) errors.push(`${file} 的 shots 为空数组`);

    let sceneDuration = 0;
    let sceneEstCost = 0;
    const ordered = [...list].sort((a, b) => Number(a?.order ?? 0) - Number(b?.order ?? 0));
    for (const shot of ordered) {
      const shotId = shot?.shot_id;
      if (typeof shotId !== 'string' || shotId.length === 0) {
        errors.push(`${file} 有镜头缺少 shot_id`);
        continue;
      }
      if (seenShotIds.has(shotId)) errors.push(`shot_id 重复：${shotId}（${file}）`);
      seenShotIds.add(shotId);
      sceneDuration += Number(shot?.duration_sec ?? 0);
      sceneEstCost += Number(shot?.est_cost_cny ?? 0);
      shots.push({ ...shot, scene_id: sceneId });
    }

    scenes.push({
      scene_id: sceneId,
      source: `20-shots/${file}`,
      shot_count: ordered.length,
      total_duration_sec: Number(sceneDuration.toFixed(2)),
      total_est_cost_cny: Number(sceneEstCost.toFixed(2)),
    });
  }

  if (errors.length > 0) {
    log('❌ FAIL: 分镜合并失败');
    for (const error of errors) log(`  - ${error}`);
    process.exit(1);
  }

  // 按 场景顺序 → 镜头 order 平铺排序
  const sceneOrder = new Map(scenes.map((s, index) => [s.scene_id, index]));
  shots.sort((a, b) => {
    const sa = sceneOrder.get(a.scene_id) ?? 0;
    const sb = sceneOrder.get(b.scene_id) ?? 0;
    if (sa !== sb) return sa - sb;
    return Number(a.order ?? 0) - Number(b.order ?? 0);
  });

  const totalDuration = shots.reduce((sum, shot) => sum + Number(shot.duration_sec ?? 0), 0);
  const totalEstCost = shots.reduce((sum, shot) => sum + Number(shot.est_cost_cny ?? 0), 0);

  const runId = (() => {
    // 优先用 00-brief.json / run.json 的 run_id；--out 目录名不一定等于 runId
    const brief = readJson(path.join(runDir, '00-brief.json'));
    if (brief.ok && typeof brief.value?.runId === 'string' && brief.value.runId) return brief.value.runId;
    const runJson = readJson(path.join(runDir, 'run.json'));
    if (runJson.ok && typeof runJson.value?.run_id === 'string' && runJson.value.run_id) return runJson.value.run_id;
    return path.basename(runDir);
  })();
  const merged = {
    run_id: runId,
    scene_count: scenes.length,
    shot_count: shots.length,
    total_duration_sec: Number(totalDuration.toFixed(2)),
    total_est_cost_cny: Number(totalEstCost.toFixed(2)),
    merged_at: new Date().toISOString(),
    merged_by: 'scripts/merge-shots.mjs',
    scenes,
    shots,
  };

  const outFile = path.join(runDir, '20-shots.json');
  if (args.check) {
    log(`✅ OK: 只校验未写入（${scenes.length} 场 / ${shots.length} 镜 / ${merged.total_duration_sec}s / 预估 ¥${merged.total_est_cost_cny}）`);
    process.exit(0);
  }

  fs.writeFileSync(outFile, `${JSON.stringify(merged, null, 2)}\n`, 'utf8');
  log(`✅ PASS: 已合并 ${scenes.length} 场 / ${shots.length} 镜`);
  log(`   总时长 ${merged.total_duration_sec}s，预估成本 ¥${merged.total_est_cost_cny}`);
  log(`   输出：${outFile}`);
  process.exit(0);
}

main();
