#!/usr/bin/env node
// scripts/scaffold-run.mjs
// 生成一次 run 的目录骨架：runs/<runId>/ + 00-brief.json + run.json + README.md。
// 纯 node 标准库，无第三方依赖。幂等：已存在则报错，--force 时只覆盖脚手架自有文件，
// 绝不删除已经产出的工件（10-script.json / 20-shots / 30-assets / ...）。
//
// 用法：
//   node scripts/scaffold-run.mjs --brief briefs/demo-001.brief.json
//   node scripts/scaffold-run.mjs --brief briefs/demo-001.brief.json --out runs/20261215-1540-night-store
//   node scripts/scaffold-run.mjs --brief <brief.json> --out <dir> --force
//
// 退出码：0=成功 / 1=失败

import fs from 'node:fs';
import path from 'node:path';
import { readJson } from './lib/schema-lite.mjs';

const log = (...args) => console.log(...args);

const STAGES = [
  { id: 'G0_brief', agent: 'producer', artifact: '00-brief.json' },
  { id: 'S1_script', agent: 'screenwriter', artifact: '10-script.json' },
  { id: 'S2_storyboard', agent: 'storyboard', artifact: '20-shots.json' },
  { id: 'S3_assets', agent: 'asset-director', artifact: '30-assets/manifest.json' },
  { id: 'S4_review', agent: 'qc-reviewer', artifact: '40-review/review.json' },
  { id: 'S5_publish', agent: 'publisher', artifact: '50-publish/publish.json' },
];

const SUB_DIRS = ['20-shots', '30-assets', '40-review', '50-publish'];

function parseArgs(argv) {
  const out = { brief: '', out: '', force: false, runId: '', slug: '' };
  const rest = argv.slice(2);
  for (let i = 0; i < rest.length; i += 1) {
    const arg = rest[i];
    if (arg === '--brief') out.brief = rest[++i] ?? '';
    else if (arg === '--out') out.out = rest[++i] ?? '';
    else if (arg === '--run-id') out.runId = rest[++i] ?? '';
    else if (arg === '--slug') out.slug = rest[++i] ?? '';
    else if (arg === '--force') out.force = true;
    else if (arg === '--help' || arg === '-h') out.help = true;
    else throw new Error(`无法识别的参数：${arg}`);
  }
  return out;
}

function usage() {
  log('用法: node scripts/scaffold-run.mjs --brief <brief.json> [--out <runDir>] [--force]');
  log('  --brief  brief 路径（相对仓根或绝对路径）');
  log('  --out    run 目录，缺省为 runs/<brief.runId>');
  log('  --run-id 覆盖 runId（brief 里没有 runId 时使用）');
  log('  --slug   brief 里没有 runId 时用于拼 runId 的英文短名（默认 untitled）');
  log('  --force  目录已存在时覆盖 00-brief.json / run.json / README.md');
}

function stamp(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`;
}

function fail(message) {
  log(`❌ FAIL: ${message}`);
  process.exit(1);
}

function main() {
  let args;
  try {
    args = parseArgs(process.argv);
  } catch (error) {
    fail(error.message);
    return;
  }
  if (args.help || !args.brief) {
    usage();
    process.exit(args.help ? 0 : 1);
  }

  const briefFile = path.resolve(args.brief);
  const parsedBrief = readJson(briefFile);
  if (!parsedBrief.ok) fail(`brief 读取失败（${briefFile}）：${parsedBrief.error}`);
  const brief = parsedBrief.value;
  if (!brief || typeof brief !== 'object' || Array.isArray(brief)) fail('brief 顶层必须是 JSON 对象');

  // 基础门禁（G0_brief）：字段齐全、时长 15-180s
  const problems = [];
  if (typeof brief.title !== 'string' || brief.title.trim() === '') problems.push('缺少 title');
  if (typeof brief.duration_sec !== 'number' || !Number.isFinite(brief.duration_sec)) problems.push('缺少数字型 duration_sec');
  else if (brief.duration_sec < 15 || brief.duration_sec > 180) problems.push(`duration_sec=${brief.duration_sec} 超出 15-180s`);
  if (typeof brief.budget_cny !== 'number' || !(brief.budget_cny > 0)) problems.push('缺少正数 budget_cny');
  if (typeof brief.platform !== 'string' || brief.platform === '') problems.push('缺少 platform');
  if (typeof brief.aspect !== 'string' || brief.aspect === '') problems.push('缺少 aspect');
  if (typeof brief.dry_run !== 'boolean') problems.push('缺少布尔型 dry_run');
  if (problems.length > 0) fail(`brief 不满足 G0 门禁：${problems.join('；')}`);

  const runId = (typeof brief.runId === 'string' && brief.runId.trim() !== '' ? brief.runId.trim() : '') ||
    args.runId ||
    `${stamp()}-${args.slug || 'untitled'}`;
  if (!/^\d{8}-\d{4}-[A-Za-z0-9._-]+$/.test(runId)) {
    fail(`runId 格式不合法：${runId}（应为 <yyyyMMdd-HHmm>-<slug>）`);
  }

  const runDir = path.resolve(args.out || path.join('runs', runId));
  const exists = fs.existsSync(runDir);
  if (exists && !args.force) {
    fail(`run 目录已存在：${runDir}\n   如需重建骨架请加 --force（只覆盖 00-brief.json / run.json / README.md，不删已有工件）`);
  }

  fs.mkdirSync(runDir, { recursive: true });
  for (const dir of SUB_DIRS) fs.mkdirSync(path.join(runDir, dir), { recursive: true });

  const now = new Date().toISOString();
  const briefWithRunId = { ...brief, runId, scaffolded_at: now };
  fs.writeFileSync(path.join(runDir, '00-brief.json'), `${JSON.stringify(briefWithRunId, null, 2)}\n`, 'utf8');

  const runJson = {
    run_id: runId,
    mode: 'workflow',
    dry_run: brief.dry_run,
    started_at: now,
    finished_at: null,
    stages: STAGES.map((stage) => ({
      id: stage.id,
      status: 'pending',
      agent: stage.agent,
      artifact: stage.artifact,
      detail: '',
    })),
    budget: { cap_cny: brief.budget_cny, spent_cny: 0, est_cny: 0 },
    gate: {
      G0_brief: 'pass',
      G1_script: 'pending',
      G2_storyboard: 'pending',
      G3_assets: 'pending',
      G4_review: 'pending',
      G5_publish: 'pending',
    },
  };
  fs.writeFileSync(path.join(runDir, 'run.json'), `${JSON.stringify(runJson, null, 2)}\n`, 'utf8');

  const readme = `# run ${runId}

> 由 \`scripts/scaffold-run.mjs\` 生成。工件 schema 见 \`references/contract.md\` 第 3、4 节。

## 输入

- brief：\`00-brief.json\`（由 \`${path.relative(process.cwd(), briefFile) || briefFile}\` 复制并补 runId）
- 标题：${brief.title}
- 目标时长：${brief.duration_sec}s ｜ 画幅：${brief.aspect} ｜ 平台：${brief.platform}
- 预算上限：¥${brief.budget_cny}（消耗超过 ${Math.round((brief.budget_cny ?? 30) * 0.8 * 100) / 100} 即熔断）
- dry_run：**${brief.dry_run}**${brief.dry_run ? '（素材阶段只产出 mock manifest + 真实可执行命令，不调用付费 API）' : '（真实调用，务必先确认密钥与预算）'}

## 阶段与产物

| 阶段 | 执行者 | 产物 | 门禁 |
|---|---|---|---|
| G0 brief | producer | \`00-brief.json\` | 时长 15-180s、字段齐全 |
| S1 剧本 | screenwriter | \`10-script.json\` / \`10-script.md\` | ≥3 场、时长偏差 ≤15% |
| S2 分镜 | storyboard × 场景数 | \`20-shots/scene-*.json\` → \`20-shots.json\` | 每场 ≥2 镜、单镜 ≤8s |
| S3 素材 | asset-director × 镜头数 | \`30-assets/shot-*.json\` → \`manifest.json\` / \`commands.md\` | status ∈ {ok,mock,failed}、成本 ≤ 预算 80% |
| S4 自检 | qc-story / qc-visual / qc-platform + 汇总 | \`40-review/*.md\` + \`40-review/review.json\` | verdict=pass 且无 high issue |
| S5 发布 | publisher | \`50-publish/publish.json\` / \`publish.md\` | checklist 全 ok |

## 常用命令

\`\`\`bash
# 分镜合并（S2 完成后）
node scripts/merge-shots.mjs ${path.relative(process.cwd(), runDir) || runDir}

# 校验整个 run
node scripts/validate-run.mjs ${path.relative(process.cwd(), runDir) || runDir}
\`\`\`

## 纪律

- 只写本 run 目录内属于自己角色的文件：剧本 → \`10-script.*\`；分镜 → \`20-shots/\`；素材 → \`30-assets/\`；自检 → \`40-review/\`；发布 → \`50-publish/\`；\`run.json\` / \`99-summary.json\` 由 producer 写。
- dry_run=true 时 **禁止调用任何付费 API**，\`manifest.json\` 的 \`status\` 只能是 \`mock\`、\`cost_cny\` 只能是 0。
- 不得虚构已生成的视频文件；\`output_path\` 在 dry_run 下只是「将来会生成的位置」。
`;
  fs.writeFileSync(path.join(runDir, 'README.md'), readme, 'utf8');

  log('✅ PASS: run 骨架已生成');
  log(`   runId：${runId}`);
  log(`   目录：${runDir}`);
  log(`   目录结构：${SUB_DIRS.join(' / ')}`);
  log(`   文件：00-brief.json / run.json / README.md`);
  log(`   预算：¥${brief.budget_cny}，dry_run=${brief.dry_run}`);
  process.exit(0);
}

main();
