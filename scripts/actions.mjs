#!/usr/bin/env node
/**
 * scripts/actions.mjs — Agent 侧动作队列 CLI（零依赖）
 *
 * 协议：references/workbench.md §5。制片台把人的建议 / AI 检查请求 / 提案决策写进
 * runs/<runId>/60-workbench/queue.json，Agent 用本 CLI 领取、快照、执行、回写。
 *
 * 命令：
 *   node scripts/actions.mjs list      --run <runId> [--status pending] [--root .]
 *   node scripts/actions.mjs claim     <actionId> --run <runId> --agent <角色名> [--root .]
 *   node scripts/actions.mjs snapshot  --run <runId> [--tag before-fix] [--root .]
 *   node scripts/actions.mjs done      <actionId> --run <runId> --note "..." [--result result.json]
 *   node scripts/actions.mjs fail      <actionId> --run <runId> --note "..."
 *   node scripts/actions.mjs propose   --run <runId> --file proposals.json
 *   node scripts/actions.mjs proposals --run <runId> [--status proposed]
 *
 * 写盘约束：只写 <runDir>/60-workbench/ 与 <runDir>/versions/；不直接改 10-script / 20-shots / 30-assets。
 * 输出约定：人类可读行 + 末尾一行 JSON（Agent 直接取最后一行即可）。
 */

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';

import {
  ASSET_ROOT,
  withWriteLock,
  readJson,
  readJsonOrNull,
  isDir,
  ensureDir,
  writeJsonAtomic,
  appendHistory,
  loadQueue,
  saveQueue,
  loadProposals,
  saveProposals,
  nextActionId,
  nextProposalId,
  normalizeProposal,
  normalizeTarget,
  nowIso,
  versionStamp,
} from './workbench.mjs';

const CLI_VERSION = '1.0.0';
const ACTION_STATUSES = ['pending', 'claimed', 'done', 'failed', 'rejected'];
const PROPOSAL_STATUSES = ['proposed', 'approved', 'rejected', 'applied'];

/* ============================================================
 * 参数解析
 * ========================================================== */

function parseArgs(argv) {
  const options = { root: process.cwd(), run: null, status: null, agent: null, tag: null, note: null, result: null, file: null, help: false };
  const positional = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = String(argv[i]);
    const next = () => (i + 1 < argv.length ? argv[++i] : undefined);
    if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--root') options.root = next() ?? options.root;
    else if (arg.startsWith('--root=')) options.root = arg.slice('--root='.length);
    else if (arg === '--run') options.run = next() ?? null;
    else if (arg.startsWith('--run=')) options.run = arg.slice('--run='.length);
    else if (arg === '--status') options.status = next() ?? null;
    else if (arg.startsWith('--status=')) options.status = arg.slice('--status='.length);
    else if (arg === '--agent') options.agent = next() ?? null;
    else if (arg.startsWith('--agent=')) options.agent = arg.slice('--agent='.length);
    else if (arg === '--tag') options.tag = next() ?? null;
    else if (arg.startsWith('--tag=')) options.tag = arg.slice('--tag='.length);
    else if (arg === '--note') options.note = next() ?? null;
    else if (arg.startsWith('--note=')) options.note = arg.slice('--note='.length);
    else if (arg === '--result') options.result = next() ?? null;
    else if (arg.startsWith('--result=')) options.result = arg.slice('--result='.length);
    else if (arg === '--file') options.file = next() ?? null;
    else if (arg.startsWith('--file=')) options.file = arg.slice('--file='.length);
    else if (arg.startsWith('-')) throw cliError(`未知参数：${arg}`);
    else positional.push(arg);
  }
  return { options, positional };
}

function cliError(message) {
  const err = new Error(message);
  err.isUserError = true;
  return err;
}

function usage() {
  return [
    '用法：node scripts/actions.mjs <命令> [选项]',
    '',
    '命令：',
    '  list                        列出 Action（默认只看 pending）',
    '  claim <actionId>            领取 Action（pending → claimed）',
    '  snapshot                    执行前快照关键工件到 <runDir>/versions/<versionId>/',
    '  done <actionId>             回写完成（附 note / result）',
    '  fail <actionId>             回写失败',
    '  propose                     批量写入 Proposal（--file）',
    '  proposals                   列出 Proposal（可 --status）',
    '  help                        显示本帮助',
    '',
    '选项：',
    '  --run <runId>      runId（必填；省略时若 --root 本身是 run 或 runs/ 只有一个 run 会自动推断）',
    '  --root <目录>      项目根（默认 cwd；查找 <root>/runs/<runId> 与 <root>/examples/<runId>）',
    '  --status <s>       list/proposals 的状态过滤',
    '  --agent <名字>     claim 时记录领取者（如 storyboard / repair2）',
    '  --tag <标签>       snapshot 的用途标签（如 before-fix）',
    '  --note "..."       done / fail 的执行说明',
    '  --result <文件>    done 的结构化结果 JSON 文件',
    '  --file <文件>      propose 的提案 JSON（数组或 {items:[...]}）',
    '',
    '示例：',
    '  node scripts/actions.mjs list --run 20261215-1540-night-store --root .',
    '  node scripts/actions.mjs claim act-20261216-0930-001 --run 20261215-1540-night-store --agent storyboard',
    '  node scripts/actions.mjs snapshot --run 20261215-1540-night-store --tag before-fix',
  ].join('\n');
}

/* ============================================================
 * run 定位
 * ========================================================== */

function availableRuns(root) {
  const found = [];
  for (const [sub, source] of [
    ['runs', 'runs'],
    ['examples', 'examples'],
  ]) {
    const base = path.join(root, sub);
    if (!isDir(base)) continue;
    let dirents = [];
    try {
      dirents = fs.readdirSync(base, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const dirent of dirents) {
      if (!dirent.isDirectory()) continue;
      const dir = path.join(base, dirent.name);
      if (fs.existsSync(path.join(dir, 'run.json')) || fs.existsSync(path.join(dir, '00-brief.json'))) found.push({ id: dirent.name, dir, source });
    }
  }
  return found;
}

function resolveRun(options) {
  const root = path.resolve(options.root);
  if (!isDir(root)) throw cliError(`--root 不是目录：${root}`);
  const runId = options.run ? String(options.run).trim() : null;

  if (runId) {
    for (const candidate of [path.join(root, 'runs', runId), path.join(root, 'examples', runId)]) {
      if (isDir(candidate) && (fs.existsSync(path.join(candidate, 'run.json')) || fs.existsSync(path.join(candidate, '00-brief.json')))) {
        return { root, runId: path.basename(candidate), dir: candidate };
      }
    }
    const available = availableRuns(root);
    const hint = available.length > 0 ? `\n  可用的 run：${available.map((item) => `${item.id}（${item.source}）`).join('、')}` : '\n  根目录下没有 runs/ 或 examples/';
    throw cliError(`找不到 run：${runId}（已查 ${path.join(root, 'runs')} 与 ${path.join(root, 'examples')}）${hint}`);
  }

  if (fs.existsSync(path.join(root, 'run.json'))) return { root, runId: path.basename(root), dir: root };
  const runsBase = path.join(root, 'runs');
  if (isDir(runsBase)) {
    const dirs = fs.readdirSync(runsBase, { withFileTypes: true }).filter((dirent) => dirent.isDirectory());
    if (dirs.length === 1) return { root, runId: dirs[0].name, dir: path.join(runsBase, dirs[0].name) };
    if (dirs.length > 1) throw cliError(`runs/ 下有 ${dirs.length} 个 run，请用 --run <runId> 指定其中一个：${dirs.map((d) => d.name).join('、')}`);
  }
  throw cliError('缺少 --run <runId>（当前目录不是 run，也不是只含一个 run 的 runs/）');
}

function resolveResultValue(options) {
  if (!options.result) return undefined;
  const resultPath = path.resolve(options.result);
  const parsed = readJson(resultPath);
  if (!parsed.ok) throw cliError(`--result 文件读取失败：${resultPath}（${parsed.error}）`);
  return parsed.value;
}

/* ============================================================
 * 输出
 * ========================================================== */

const log = (...args) => console.log(...args);

function printJson(payload) {
  log('');
  log(JSON.stringify(payload));
}

function statusIcon(status) {
  return { pending: '⏳', claimed: '🔄', done: '✅', failed: '❌', rejected: '🚫', proposed: '💡', approved: '👍', applied: '🚀' }[status] ?? '•';
}

function targetLabel(target) {
  if (!target || typeof target !== 'object') return 'run';
  if (target.shot_id) return `镜头 ${target.shot_id}`;
  if (target.scene_id) return `场景 ${target.scene_id}`;
  if (target.stage) return `阶段 ${target.stage}`;
  return '整个 run';
}

function findAction(queue, actionId) {
  const action = queue.actions.find((item) => item?.id === actionId);
  if (!action) throw cliError(`Action 不存在：${actionId}`);
  return action;
}

/* ============================================================
 * 命令实现
 * ========================================================== */

async function cmdList(options) {
  const run = resolveRun(options);
  const queue = loadQueue(run.dir);
  const status = options.status ? String(options.status) : 'pending';
  const wanted = status === 'all' ? null : status.split(',').map((value) => value.trim());
  const actions = wanted ? queue.actions.filter((action) => wanted.includes(String(action?.status))) : queue.actions;

  log(`📥 run ${run.runId} · 过滤=${status} · ${actions.length} 条（队列共 ${queue.actions.length} 条）`);
  if (queue.updated_at) log(`   队列更新：${queue.updated_at}`);
  for (const action of actions) {
    log('');
    log(`  ${statusIcon(action.status)} [${action.status}] ${action.kind} · ${action.id}`);
    log(`     目标：${targetLabel(action.target)} ｜ 来源：${action.created_by} ｜ 创建：${action.created_at}`);
    if (action.claimed_at) log(`     领取：${action.agent ?? 'agent'} @ ${action.claimed_at}`);
    if (action.done_at) log(`     完成：${action.done_at}`);
    if (action.message) log(`     内容：${action.message}`);
    if (action.note) log(`     备注：${action.note}`);
    if (action.result) log(`     结果：${JSON.stringify(action.result)}`);
  }
  if (actions.length === 0) log('   （空：没有匹配的 Action）');
  printJson({ run_id: run.runId, status, count: actions.length, actions });
}

async function cmdClaim(options, positional) {
  const actionId = positional[0];
  if (!actionId) throw cliError('缺少 <actionId>：node scripts/actions.mjs claim <actionId> --run <runId> --agent <角色名>');
  const run = resolveRun(options);
  const agent = options.agent ? String(options.agent).trim() : 'agent';
  const action = await withWriteLock(async () => {
    const queue = loadQueue(run.dir);
    const target = findAction(queue, actionId);
    if (target.status !== 'pending') throw cliError(`Action ${actionId} 当前状态为 ${target.status}，只有 pending 可以 claim`);
    target.status = 'claimed';
    target.claimed_at = nowIso();
    target.agent = agent;
    await saveQueue(run.dir, queue);
    await appendHistory(run.dir, {
      event: 'action_claimed',
      run_id: run.runId,
      action_id: target.id,
      kind: target.kind,
      actor: agent,
      status: 'claimed',
      detail: `${targetLabel(target.target)} · ${agent} 领取`,
    });
    return target;
  });
  log(`🔄 已领取 ${action.id}（${action.kind} · ${targetLabel(action.target)}）→ Agent：${agent}`);
  log(`   下一步建议：node "<assetRoot>\\scripts\\actions.mjs" snapshot --run ${run.runId} --tag before-fix`);
  printJson({ ok: true, run_id: run.runId, action });
}

async function cmdDone(options, positional) {
  const actionId = positional[0];
  if (!actionId) throw cliError('缺少 <actionId>：node scripts/actions.mjs done <actionId> --run <runId> --note "..."');
  const run = resolveRun(options);
  const result = resolveResultValue(options);
  const note = options.note !== null ? String(options.note) : null;
  const action = await withWriteLock(async () => {
    const queue = loadQueue(run.dir);
    const target = findAction(queue, actionId);
    if (!['pending', 'claimed'].includes(target.status)) throw cliError(`Action ${actionId} 当前状态为 ${target.status}，不能标 done`);
    target.status = 'done';
    target.done_at = nowIso();
    if (note !== null) target.note = note.slice(0, 2000);
    if (result !== undefined) target.result = result;
    await saveQueue(run.dir, queue);
    await appendHistory(run.dir, {
      event: 'action_done',
      run_id: run.runId,
      action_id: target.id,
      kind: target.kind,
      actor: target.agent ?? 'agent',
      status: 'done',
      detail: `${targetLabel(target.target)}${note ? ` · ${note.slice(0, 160)}` : ''}`,
    });
    return target;
  });
  log(`✅ 已完成 ${action.id}（${action.kind} · ${targetLabel(action.target)}）`);
  if (action.note) log(`   备注：${action.note}`);
  printJson({ ok: true, run_id: run.runId, action });
}

async function cmdFail(options, positional) {
  const actionId = positional[0];
  if (!actionId) throw cliError('缺少 <actionId>：node scripts/actions.mjs fail <actionId> --run <runId> --note "..."');
  const run = resolveRun(options);
  const note = options.note !== null ? String(options.note) : null;
  const result = resolveResultValue(options);
  const action = await withWriteLock(async () => {
    const queue = loadQueue(run.dir);
    const target = findAction(queue, actionId);
    if (!['pending', 'claimed'].includes(target.status)) throw cliError(`Action ${actionId} 当前状态为 ${target.status}，不能标 failed`);
    target.status = 'failed';
    target.done_at = nowIso();
    if (note !== null) target.note = note.slice(0, 2000);
    if (result !== undefined) target.result = result;
    await saveQueue(run.dir, queue);
    await appendHistory(run.dir, {
      event: 'action_failed',
      run_id: run.runId,
      action_id: target.id,
      kind: target.kind,
      actor: target.agent ?? 'agent',
      status: 'failed',
      detail: `${targetLabel(target.target)}${note ? ` · ${note.slice(0, 160)}` : ''}`,
    });
    return target;
  });
  log(`❌ 已标记失败 ${action.id}（${action.kind} · ${targetLabel(action.target)}）`);
  if (action.note) log(`   原因：${action.note}`);
  printJson({ ok: true, run_id: run.runId, action });
}

const SNAPSHOT_FILES = [
  '00-brief.json',
  'run.json',
  '10-script.json',
  '10-script.md',
  '20-shots.json',
  '30-assets/manifest.json',
  '30-assets/commands.md',
  '40-review/review.json',
  '50-publish/publish.json',
  '99-summary.json',
  '60-workbench/queue.json',
  '60-workbench/proposals.json',
];

async function cmdSnapshot(options) {
  const run = resolveRun(options);
  const tag = options.tag ? String(options.tag).slice(0, 60) : null;
  const result = await withWriteLock(async () => {
    const versionsDir = path.join(run.dir, 'versions');
    await ensureDir(versionsDir);
    let versionId = versionStamp();
    let attempt = 1;
    while (fs.existsSync(path.join(versionsDir, versionId))) {
      attempt += 1;
      versionId = `${versionStamp()}-${attempt}`;
    }
    const targetDir = path.join(versionsDir, versionId);
    await ensureDir(targetDir);

    const copied = [];
    const missing = [];
    const copyIfExists = async (rel) => {
      const source = path.join(run.dir, rel);
      if (!fs.existsSync(source)) {
        missing.push(rel);
        return;
      }
      const destination = path.join(targetDir, rel);
      await ensureDir(path.dirname(destination));
      await fsp.copyFile(source, destination);
      copied.push(rel);
    };

    for (const rel of SNAPSHOT_FILES) await copyIfExists(rel);
    const sceneDir = path.join(run.dir, '20-shots');
    if (isDir(sceneDir)) {
      const sceneFiles = fs.readdirSync(sceneDir).filter((name) => /^scene-.+\.json$/i.test(name)).sort();
      for (const name of sceneFiles) await copyIfExists(`20-shots/${name}`);
    }

    const runJson = readJsonOrNull(path.join(run.dir, 'run.json'));
    const meta = {
      version: versionId,
      run_id: run.runId,
      created_at: nowIso(),
      tag,
      source_root: run.root,
      dry_run: typeof runJson?.dry_run === 'boolean' ? runJson.dry_run : null,
      files: copied,
      missing,
      note: 'actions.mjs snapshot：执行前关键工件快照，用于回滚/对比；不包含 *.mp4 与帧图。',
    };
    await writeJsonAtomic(path.join(targetDir, 'snapshot.json'), meta);
    await appendHistory(run.dir, {
      event: 'snapshot_created',
      run_id: run.runId,
      actor: 'actions.mjs',
      version: versionId,
      detail: `快照 ${copied.length} 个文件${tag ? ` · tag=${tag}` : ''}${missing.length ? ` · 缺 ${missing.length} 项` : ''}`,
    });
    return { versionId, targetDir, meta };
  });

  log(`📦 快照完成：${result.meta.version}`);
  log(`   位置：${result.targetDir}`);
  log(`   文件（${result.meta.files.length}）：${result.meta.files.join(', ') || '（无）'}`);
  if (result.meta.missing.length > 0) log(`   缺件（未快照）：${result.meta.missing.join(', ')}`);
  printJson({ ok: true, run_id: run.runId, version: result.meta.version, dir: result.targetDir, copied: result.meta.files, missing: result.meta.missing });
}

async function cmdPropose(options) {
  const run = resolveRun(options);
  if (!options.file) throw cliError('缺少 --file <提案 JSON>：node scripts/actions.mjs propose --run <runId> --file proposals.json');
  const filePath = path.resolve(options.file);
  const parsed = readJson(filePath);
  if (!parsed.ok) throw cliError(`提案文件读取失败：${filePath}（${parsed.error}）`);
  const rawItems = Array.isArray(parsed.value) ? parsed.value : Array.isArray(parsed.value?.items) ? parsed.value.items : null;
  if (!rawItems) throw cliError('提案文件格式应为 [Proposal, ...] 或 { items: [Proposal, ...] }');
  if (rawItems.length === 0) throw cliError('提案文件为空');
  if (rawItems.length > 100) throw cliError('一次最多写入 100 条提案');

  const result = await withWriteLock(async () => {
    const proposals = loadProposals(run.dir);
    const added = [];
    for (const raw of rawItems) {
      const item = normalizeProposal(raw, proposals.items);
      const index = proposals.items.findIndex((existing) => existing?.id === item.id);
      if (index >= 0) proposals.items[index] = { ...proposals.items[index], ...item };
      else proposals.items.push(item);
      added.push(item);
    }
    await saveProposals(run.dir, proposals);
    for (const item of added) {
      await appendHistory(run.dir, {
        event: 'proposal_created',
        run_id: run.runId,
        proposal_id: item.id,
        actor: item.created_by,
        detail: `${item.shot_id ? `${item.shot_id} · ` : ''}${item.title}`,
      });
    }
    return { proposals, added };
  });

  log(`💡 已写入 ${result.added.length} 条提案到 ${run.runId}（提案总数 ${result.proposals.items.length}）`);
  for (const item of result.added) {
    log(`   · ${item.id} [${item.status}] ${item.shot_id ?? 'run'} · ${item.title}（${item.action} / ¥${item.cost_cny} / risk=${item.risk}）`);
  }
  log('   下一步：在人所在的制片台「优化建议」页签逐条通过/驳回。');
  printJson({ ok: true, run_id: run.runId, added: result.added.length, items: result.added, total: result.proposals.items.length });
}

async function cmdProposals(options) {
  const run = resolveRun(options);
  const proposals = loadProposals(run.dir);
  const status = options.status ? String(options.status) : null;
  const items = status ? proposals.items.filter((item) => item?.status === status) : proposals.items;
  log(`💡 run ${run.runId} · ${status ? `过滤=${status} · ` : ''}${items.length} 条提案（共 ${proposals.items.length} 条）`);
  if (proposals.updated_at) log(`   更新：${proposals.updated_at}`);
  for (const item of items) {
    log('');
    log(`  ${statusIcon(item.status)} [${item.status}] ${item.id} · ${item.shot_id ?? 'run'} · ${item.title}`);
    log(`     改法：${item.action} ｜ 成本：¥${item.cost_cny} ｜ 风险：${item.risk}`);
    log(`     诊断：${item.diagnosis || '（无）'}`);
    log(`     预期：${item.expected_gain || '（无）'}`);
    if (item.decided_at) log(`     决策：${item.status} @ ${item.decided_at}${item.decision_note ? ` · ${item.decision_note}` : ''}`);
  }
  if (items.length === 0) log('   （空：没有匹配的提案）');
  printJson({ run_id: run.runId, status, count: items.length, items });
}

/* ============================================================
 * 入口
 * ========================================================== */

async function main() {
  const argv = process.argv.slice(2);
  if (argv.length === 0) {
    console.log(usage());
    process.exit(1);
  }
  const command = String(argv[0]);
  if (command === 'help' || command === '--help' || command === '-h') {
    console.log(usage());
    return;
  }
  const { options, positional } = parseArgs(argv.slice(1));
  if (options.help) {
    console.log(usage());
    return;
  }
  if (options.status && !ACTION_STATUSES.includes(options.status) && !options.status.includes(',')) {
    // list/proposals 都接受；仅做温和提示，不阻塞（proposals 状态集合不同）
  }

  switch (command) {
    case 'list':
      await cmdList(options);
      break;
    case 'claim':
      await cmdClaim(options, positional);
      break;
    case 'snapshot':
      await cmdSnapshot(options);
      break;
    case 'done':
      await cmdDone(options, positional);
      break;
    case 'fail':
      await cmdFail(options, positional);
      break;
    case 'propose':
      await cmdPropose(options);
      break;
    case 'proposals':
      await cmdProposals(options);
      break;
    default:
      console.error(`❌ 未知命令：${command}`);
      console.error(usage());
      process.exit(1);
  }
}

main().catch((err) => {
  if (err?.isUserError) {
    console.error(`❌ ${err.message}`);
  } else {
    console.error(`❌ 执行失败：${err?.stack ?? err}`);
  }
  process.exit(1);
});
