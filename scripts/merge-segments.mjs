#!/usr/bin/env node
// scripts/merge-segments.mjs
// 合并 runs/<runId>/25-segments/*.json → 25-segments.json（平铺 + 总时长 + 总成本）。
// 纯 node 标准库，无第三方依赖，幂等（重复执行结果一致，仅 merged_at 变化）。
//
// 用法：
//   node scripts/merge-segments.mjs <runDir>
//   node scripts/merge-segments.mjs runs/<runId> --check   # 只校验，不写文件
//
// 退出码：0=成功 / 1=失败（缺目录、无片段文件、JSON 损坏、segment_id 重复、镜头重复）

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
  log('用法: node scripts/merge-segments.mjs <runDir> [--check]');
  log('示例: node scripts/merge-segments.mjs runs/20261216-1700-night-store-v2');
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
  const segDir = path.join(runDir, '25-segments');
  if (!isDir(segDir)) {
    log(`❌ FAIL: 缺少分片目录：${segDir}`);
    process.exit(1);
  }

  const files = fs
    .readdirSync(segDir)
    .filter((name) => /^seg-.+\.json$/i.test(name))
    .sort((a, b) => a.localeCompare(b, 'zh-Hans-CN', { numeric: true }));

  if (files.length === 0) {
    log(`❌ FAIL: ${segDir} 下没有任何 seg-*.json`);
    process.exit(1);
  }

  const errors = [];
  const segments = [];
  const seenSegments = new Set();
  const seenShots = new Set();

  for (const file of files) {
    const full = path.join(segDir, file);
    const parsed = readJson(full);
    if (!parsed.ok) {
      errors.push(`${file} JSON 解析失败：${parsed.error}`);
      continue;
    }
    const segment = parsed.value;
    if (!segment || typeof segment !== 'object' || Array.isArray(segment)) {
      errors.push(`${file} 顶层必须是对象`);
      continue;
    }
    const segmentId = typeof segment.segment_id === 'string' ? segment.segment_id : '';
    if (!segmentId) errors.push(`${file} 缺少 segment_id`);
    else if (seenSegments.has(segmentId)) errors.push(`segment_id 重复：${segmentId}`);
    seenSegments.add(segmentId);
    if (!Array.isArray(segment.shots) || segment.shots.length === 0) errors.push(`${file} 的 shots 为空`);

    let duration = 0;
    const shots = [];
    for (const shot of Array.isArray(segment.shots) ? segment.shots : []) {
      const shotId = typeof shot === 'string' ? shot : shot?.shot_id;
      if (!shotId) {
        errors.push(`${file} 有镜头缺少 shot_id`);
        continue;
      }
      if (seenShots.has(shotId)) errors.push(`镜头 ${shotId} 出现在多个片段（${file}）`);
      seenShots.add(shotId);
      shots.push(shotId);
    }
    duration = Number.isFinite(Number(segment.duration)) ? Number(segment.duration) : 0;

    segments.push({
      segment_id: segmentId,
      scene_id: typeof segment.scene_id === 'string' ? segment.scene_id : '',
      shots,
      duration,
      est_cost: Number.isFinite(Number(segment.est_cost)) ? Number(segment.est_cost) : 0,
      chain: segment.chain && typeof segment.chain === 'object' ? segment.chain : null,
      refs: segment.refs && typeof segment.refs === 'object' ? segment.refs : null,
      source: `25-segments/${file}`,
    });
  }

  if (errors.length > 0) {
    log('❌ FAIL: 分片合并失败');
    for (const error of errors) log(`  - ${error}`);
    process.exit(1);
  }

  segments.sort((a, b) => a.scene_id.localeCompare(b.scene_id, 'zh-Hans-CN', { numeric: true }) || a.segment_id.localeCompare(b.segment_id));
  const totalDuration = segments.reduce((sum, segment) => sum + segment.duration, 0);
  const totalEstCost = segments.reduce((sum, segment) => sum + segment.est_cost, 0);
  const runId = (() => {
    const brief = readJson(path.join(runDir, '00-brief.json'));
    if (brief.ok && typeof brief.value?.runId === 'string' && brief.value.runId) return brief.value.runId;
    const runJson = readJson(path.join(runDir, 'run.json'));
    if (runJson.ok && typeof runJson.value?.run_id === 'string' && runJson.value.run_id) return runJson.value.run_id;
    return path.basename(runDir);
  })();

  const merged = {
    run_id: runId,
    pipeline_version: '2.0',
    segment_count: segments.length,
    shot_count: segments.reduce((sum, segment) => sum + segment.shots.length, 0),
    total_duration_sec: Number(totalDuration.toFixed(2)),
    total_est_cost_cny: Number(totalEstCost.toFixed(2)),
    merged_at: new Date().toISOString(),
    merged_by: 'scripts/merge-segments.mjs',
    segments,
  };

  const outFile = path.join(runDir, '25-segments.json');
  if (args.check) {
    log(`✅ OK: 只校验未写入（${segments.length} 片段 / ${merged.shot_count} 镜 / ${merged.total_duration_sec}s / 预估 ¥${merged.total_est_cost_cny}）`);
    process.exit(0);
  }
  fs.writeFileSync(outFile, `${JSON.stringify(merged, null, 2)}\n`, 'utf8');
  log(`✅ PASS: 已合并 ${segments.length} 片段 / ${merged.shot_count} 镜`);
  log(`   总时长 ${merged.total_duration_sec}s，预估成本 ¥${merged.total_est_cost_cny}`);
  log(`   输出：${outFile}`);
  process.exit(0);
}

main();
