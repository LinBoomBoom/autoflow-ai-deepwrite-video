#!/usr/bin/env node
/**
 * scripts/workbench.mjs — DeepWrite 制片台服务（内部实现仍叫 workbench；零依赖，纯 Node 标准库）
 *
 * 协议：references/workbench.md（v1，已冻结，实现不得偏离）
 * 职责：扫描 <root>/runs/*（另兼容 <root>/examples/* 的演示 run）、提供只读工件 API、
 *       把人的建议 / AI 检查请求 / 提案决策写进 runs/<runId>/60-workbench/，
 *       并用 /files/:runId/<rel> 只读地托管 runs/<runId>/ 内的真实文件（支持 Range）。
 *
 * 用法：
 *   node scripts/workbench.mjs --root . --port 7777 --open
 *   node scripts/workbench.mjs --root examples/demo-run --port 7788
 *
 * 安全边界：
 *   - 只监听 127.0.0.1；
 *   - 写接口只写 60-workbench/（versions/ 由 actions.mjs snapshot 负责）；
 *   - 静态文件 resolve + realpath 双重校验，禁止目录穿越 / 绝对路径 / 逃逸符号链接。
 *
 * 本文件同时导出可复用函数，供 scripts/actions.mjs 复用（不会在 import 时启动服务）。
 */

import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ASSET_ROOT = path.resolve(HERE, '..');
export const UI_DIR = path.join(ASSET_ROOT, 'workbench');
export const SERVER_VERSION = '1.0.0';
export const DEFAULT_PORT = 7777;
export const MAX_BODY_BYTES = 256 * 1024;
export const EVENT_LIMIT = 200;

export const STAGE_IDS = ['G0_brief', 'S1_script', 'S2_storyboard', 'S3_assets', 'S4_review', 'S5_publish'];
export const STAGE_LABELS = {
  G0_brief: 'G0 需求',
  S1_script: 'S1 剧本',
  S2_storyboard: 'S2 分镜',
  S3_assets: 'S3 出片',
  S4_review: 'S4 自检',
  S5_publish: 'S5 发布',
};
export const ACTION_KINDS = ['human_suggestion', 'ai_review_request', 'proposal_decision', 'regen_request', 'publish_request'];
export const PROPOSAL_ACTIONS = ['regen_shot', 'rewrite_script', 'fix_prompt', 'reorder_shots', 'publish_fix'];
export const ACTION_STATUSES = ['pending', 'claimed', 'done', 'failed', 'rejected'];
export const RUN_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;

/* ============================================================
 * 1. 通用小工具
 * ========================================================== */

export function pad2(n) {
  return String(n).padStart(2, '0');
}

/** 本地时区的 ISO 字符串（形如 2026-12-16T09:30:00+08:00，协议示例口径）。 */
export function nowIso(date = new Date()) {
  const off = -date.getTimezoneOffset();
  const sign = off >= 0 ? '+' : '-';
  return (
    `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}` +
    `T${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}` +
    `${sign}${pad2(Math.floor(Math.abs(off) / 60))}:${pad2(Math.abs(off) % 60)}`
  );
}

/** 动作 id 用短时间戳：YYYYMMDD-HHmm（本地时区）。 */
export function compactStamp(date = new Date()) {
  return `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}-${pad2(date.getHours())}${pad2(date.getMinutes())}`;
}

/** 快照版本 id：v-YYYYMMDD-HHmmss（本地时区）。 */
export function versionStamp(date = new Date()) {
  return `v-${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}-${pad2(date.getHours())}${pad2(date.getMinutes())}${pad2(date.getSeconds())}`;
}

/** 本地可读时间（列表展示用）。 */
export function formatLocal(ms) {
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return null;
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;
}

/** 数值或 null（缺失就是 null，不用 0 兜底）。 */
export function numberOrNull(value) {
  const n = Number(value);
  return value === null || value === undefined || value === '' || !Number.isFinite(n) ? null : n;
}

/** 第一个有效数值，都没有则 null。 */
export function firstNumber(...values) {
  for (const value of values) {
    const n = numberOrNull(value);
    if (n !== null) return n;
  }
  return null;
}

export function isDir(p) {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
}

export function isFile(p) {
  try {
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

/** 读 JSON：文件缺失返回 null，解析失败返回 null（缺件容错）。 */
export function readJsonOrNull(abs) {
  try {
    return JSON.parse(fs.readFileSync(abs, 'utf8').replace(/^\uFEFF/, ''));
  } catch {
    return null;
  }
}

/** 读文本：文件缺失返回 null（用于 .srt 等非 JSON 工件）。 */
export function readTextOrNull(abs) {
  try {
    return fs.readFileSync(abs, 'utf8');
  } catch {
    return null;
  }
}

/** 读 JSON 并区分「缺失 / 解析失败」，给需要精确报错的接口用。 */
export function readJson(abs) {
  let text;
  try {
    text = fs.readFileSync(abs, 'utf8');
  } catch (err) {
    return { ok: false, missing: err?.code === 'ENOENT', value: null, error: err?.code === 'ENOENT' ? '文件不存在' : String(err?.message ?? err) };
  }
  try {
    return { ok: true, missing: false, value: JSON.parse(text.replace(/^\uFEFF/, '')), error: null };
  } catch (err) {
    return { ok: false, missing: false, value: null, error: `JSON 解析失败：${err?.message ?? err}` };
  }
}

export async function ensureDir(abs) {
  await fsp.mkdir(abs, { recursive: true });
}

/** 原子写：先写同目录临时文件，再 rename 覆盖（跨盘/权限失败时清理临时文件）。 */
export async function writeFileAtomic(abs, text) {
  await fsp.mkdir(path.dirname(abs), { recursive: true });
  const tmp = `${abs}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  await fsp.writeFile(tmp, text, 'utf8');
  try {
    await fsp.rename(tmp, abs);
  } catch (err) {
    await fsp.rm(tmp, { force: true }).catch(() => {});
    throw err;
  }
}

export async function writeJsonAtomic(abs, value) {
  await writeFileAtomic(abs, `${JSON.stringify(value, null, 2)}\n`);
}

/** 进程内串行化写队列：所有写接口 + 历史追加都从这里排队，避免并发写坏 JSON。 */
let writeChain = Promise.resolve();
export function withWriteLock(task) {
  const result = writeChain.then(() => task());
  writeChain = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

/* ============================================================
 * 2. 队列 / 提案 / 历史（写盘协议 §3）
 * ========================================================== */

export function workbenchDir(runDir) {
  return path.join(runDir, '60-workbench');
}

export function loadQueue(runDir) {
  const doc = readJsonOrNull(path.join(workbenchDir(runDir), 'queue.json'));
  if (doc && Array.isArray(doc.actions)) return { exists: true, updated_at: typeof doc.updated_at === 'string' ? doc.updated_at : null, actions: doc.actions };
  return { exists: false, updated_at: null, actions: [] };
}

export async function saveQueue(runDir, queue) {
  const doc = { updated_at: nowIso(), actions: Array.isArray(queue.actions) ? queue.actions : [] };
  await writeJsonAtomic(path.join(workbenchDir(runDir), 'queue.json'), doc);
  return doc;
}

export function loadProposals(runDir) {
  const doc = readJsonOrNull(path.join(workbenchDir(runDir), 'proposals.json'));
  if (doc && Array.isArray(doc.items)) return { exists: true, updated_at: typeof doc.updated_at === 'string' ? doc.updated_at : null, items: doc.items };
  return { exists: false, updated_at: null, items: [] };
}

export async function saveProposals(runDir, proposals) {
  const doc = { updated_at: nowIso(), items: Array.isArray(proposals.items) ? proposals.items : [] };
  await writeJsonAtomic(path.join(workbenchDir(runDir), 'proposals.json'), doc);
  return doc;
}

export function historyPath(runDir) {
  return path.join(workbenchDir(runDir), 'history.jsonl');
}

export function loadHistory(runDir, limit = EVENT_LIMIT) {
  let text = '';
  try {
    text = fs.readFileSync(historyPath(runDir), 'utf8');
  } catch {
    return [];
  }
  const events = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const value = JSON.parse(line);
      if (value && typeof value === 'object') events.push(value);
    } catch {
      /* 坏行跳过：历史只是证据流，不让一行脏数据打挂接口 */
    }
  }
  return events.slice(-limit).reverse();
}

/** 追加事件：读-改-原子写（比直接 appendFile 多一层原子性，满足「写入一律原子」）。 */
export async function appendHistory(runDir, event) {
  const abs = historyPath(runDir);
  await ensureDir(path.dirname(abs));
  let text = '';
  try {
    text = await fsp.readFile(abs, 'utf8');
  } catch {
    text = '';
  }
  const line = JSON.stringify({ ts: nowIso(), ...event });
  await writeFileAtomic(abs, `${text}${text && !text.endsWith('\n') ? '\n' : ''}${line}\n`);
}

export function nextActionId(actions, date = new Date()) {
  const prefix = `act-${compactStamp(date)}-`;
  let max = 0;
  for (const action of Array.isArray(actions) ? actions : []) {
    const id = String(action?.id ?? '');
    if (id.startsWith(prefix)) {
      const n = Number(id.slice(prefix.length));
      if (Number.isFinite(n)) max = Math.max(max, n);
    }
  }
  return `${prefix}${String(max + 1).padStart(3, '0')}`;
}

export function nextProposalId(items) {
  let max = 0;
  for (const item of Array.isArray(items) ? items : []) {
    const m = /^prop-(\d+)$/.exec(String(item?.id ?? ''));
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `prop-${String(max + 1).padStart(4, '0')}`;
}

/** target 归一化：支持对象，也支持 "S2-01" / "S2" / "S4_review" 简写。 */
export function normalizeTarget(input) {
  if (typeof input === 'string') {
    const raw = input.trim();
    if (!raw) return { scope: 'run' };
    if (/^S\d+-[A-Za-z0-9_]+$/.test(raw)) return { scope: 'shot', shot_id: raw };
    if (/^S\d+$/.test(raw)) return { scope: 'scene', scene_id: raw };
    if (STAGE_IDS.includes(raw) || /^S\d+_[A-Za-z_]+$/.test(raw) || /^G\d+_[A-Za-z_]+$/.test(raw)) return { scope: 'stage', stage: raw };
    return { scope: 'run', note: raw.slice(0, 200) };
  }
  if (!input || typeof input !== 'object') return { scope: 'run' };
  const scope = ['run', 'shot', 'scene', 'stage'].includes(input.scope) ? input.scope : 'run';
  const target = { scope };
  if (typeof input.shot_id === 'string' && input.shot_id.trim()) target.shot_id = input.shot_id.trim().slice(0, 64);
  if (typeof input.scene_id === 'string' && input.scene_id.trim()) target.scene_id = input.scene_id.trim().slice(0, 64);
  if (typeof input.stage === 'string' && input.stage.trim()) target.stage = input.stage.trim().slice(0, 64);
  if (typeof input.note === 'string' && input.note.trim()) target.note = input.note.trim().slice(0, 200);
  return target;
}

/** 生成一条 Action（协议 §3.1），不落盘，由调用方入队 + 写历史。 */
export function makeAction({ id, kind, created_by = 'human', target, message, proposal_id = null, decision = null }) {
  return {
    id,
    kind: ACTION_KINDS.includes(kind) ? kind : 'human_suggestion',
    created_at: nowIso(),
    created_by: created_by === 'ai' ? 'ai' : 'human',
    status: 'pending',
    target: normalizeTarget(target),
    message: String(message ?? '').slice(0, 4000),
    proposal_id,
    decision,
    claimed_at: null,
    agent: null,
    done_at: null,
    note: null,
    result: null,
  };
}

/** Proposal 归一化（协议 §3.2）；缺字段补默认值，但绝不编造诊断结论。 */
export function normalizeProposal(input, existingItems = []) {
  const item = input && typeof input === 'object' ? input : {};
  const id = typeof item.id === 'string' && item.id.trim() ? item.id.trim().slice(0, 80) : nextProposalId(existingItems);
  const shotId = typeof item.shot_id === 'string' && item.shot_id.trim() ? item.shot_id.trim().slice(0, 64) : null;
  const scope = ['run', 'shot', 'scene', 'stage'].includes(item.scope) ? item.scope : shotId ? 'shot' : 'run';
  const patch = item.patch && typeof item.patch === 'object' && !Array.isArray(item.patch) ? item.patch : {};
  const cost = Number(item.cost_cny);
  return {
    id,
    created_at: typeof item.created_at === 'string' && item.created_at ? item.created_at : nowIso(),
    created_by: item.created_by === 'human' ? 'human' : 'ai',
    shot_id: shotId,
    scope,
    title: String(item.title ?? '未命名提案').slice(0, 200),
    diagnosis: String(item.diagnosis ?? '').slice(0, 8000),
    action: PROPOSAL_ACTIONS.includes(item.action) ? item.action : 'fix_prompt',
    patch,
    expected_gain: String(item.expected_gain ?? '').slice(0, 2000),
    cost_cny: Number.isFinite(cost) ? Math.max(0, cost) : 0,
    risk: ['low', 'medium', 'high'].includes(item.risk) ? item.risk : 'low',
    status: ['proposed', 'approved', 'rejected', 'applied'].includes(item.status) ? item.status : 'proposed',
    decided_at: typeof item.decided_at === 'string' ? item.decided_at : null,
    decision_note: typeof item.decision_note === 'string' ? item.decision_note : null,
    applied_at: typeof item.applied_at === 'string' ? item.applied_at : null,
    result: item.result ?? null,
  };
}

/** manifest.command 里第一条真正可执行的命令（给 UI 的生成命令提示用）。 */
export function firstCommandLine(command) {
  if (typeof command !== 'string') return null;
  const line = command
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l && !l.startsWith('#'));
  return line ? line.slice(0, 300) : null;
}

/* ============================================================
 * 3. run 扫描与视图（读取侧，缺件全程容错）
 * ========================================================== */

const KEY_FILE_ORDER = [
  '50-publish/publish.json',
  '50-publish/douyin.json',
  '50-publish/hongguo.json',
  '35-master/master.json',
  '35-edit/edl.json',
  '25-segments.json',
  '15-bible/bible.json',
  '40-review/review.json',
  '30-assets/manifest.json',
  '20-shots.json',
  '10-script.json',
  'run.json',
  '99-summary.json',
  '60-workbench/queue.json',
  '60-workbench/history.jsonl',
  '60-workbench/proposals.json',
];

function runMtimeMs(runDir) {
  let max = 0;
  for (const rel of KEY_FILE_ORDER) {
    try {
      max = Math.max(max, fs.statSync(path.join(runDir, rel)).mtimeMs);
    } catch {
      /* 缺件容错 */
    }
  }
  if (max === 0) {
    try {
      max = fs.statSync(runDir).mtimeMs;
    } catch {
      max = 0;
    }
  }
  return max;
}

/**
 * 扫描 run：
 *   1) <root>/runs/*（主）；
 *   2) <root>/examples/*（演示数据，只读展示亦可写 60-workbench）；
 *   3) root 自身是 run 目录时收录；
 *   4) 以上都为空时，再扫一层 root/* 子目录（便于 --root examples 直接看 demo）。
 * 返回按最近更新倒序的 [{id, dir, source, mtime}]。
 */
export function discoverRuns(root, includeExamples = false) {
  const entries = [];
  const seen = new Set();
  const addDir = (dir, source) => {
    if (!isDir(dir)) return;
    // 只按 run.json 存在性识别批次；目录名仅作为批次 id 展示。
    if (!fs.existsSync(path.join(dir, 'run.json'))) return;
    const id = path.basename(dir);
    if (!RUN_ID_RE.test(id) || seen.has(id)) return;
    seen.add(id);
    entries.push({ id, dir, source, readonly: source === 'examples', mtime: runMtimeMs(dir) });
  };

  // runs/ 永远优先：先扫 runs/，examples/ 里同名批次会被 seen 去重。
  const scopes = [['runs', 'runs']];
  if (includeExamples) scopes.push(['examples', 'examples']);
  for (const [sub, source] of scopes) {
    const base = path.join(root, sub);
    let dirents = [];
    try {
      dirents = fs.readdirSync(base, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const dirent of dirents) {
      if (dirent.isDirectory()) addDir(path.join(base, dirent.name), source);
    }
  }
  // root 自身就是批次目录时也收录（真实、可写）。
  addDir(root, 'root');

  entries.sort((a, b) => b.mtime - a.mtime || a.id.localeCompare(b.id));
  return entries;
}

export function findRun(root, runId, includeExamples = false) {
  if (!RUN_ID_RE.test(String(runId ?? ''))) return null;
  return discoverRuns(root, includeExamples).find((entry) => entry.id === runId) ?? null;
}

function statusMap(stages) {
  const map = {};
  for (const stage of Array.isArray(stages) ? stages : []) {
    if (stage && typeof stage.id === 'string') map[stage.id] = stage.status ?? 'pending';
  }
  return map;
}

/** GET /api/runs 的一行摘要。 */
export function buildRunSummary(entry, root) {
  const dir = entry.dir;
  const brief = readJsonOrNull(path.join(dir, '00-brief.json')) ?? {};
  const run = readJsonOrNull(path.join(dir, 'run.json')) ?? {};
  const summary99 = readJsonOrNull(path.join(dir, '99-summary.json')) ?? {};
  const merged = readJsonOrNull(path.join(dir, '20-shots.json')) ?? {};
  const manifest = readJsonOrNull(path.join(dir, '30-assets/manifest.json')) ?? {};
  const review = readJsonOrNull(path.join(dir, '40-review/review.json')) ?? {};
  const publish = readJsonOrNull(path.join(dir, '50-publish/publish.json')) ?? null;
  const script = readJsonOrNull(path.join(dir, '10-script.json')) ?? {};
  const queue = loadQueue(dir);
  const proposals = loadProposals(dir);

  const stages = Array.isArray(run.stages) && run.stages.length > 0 ? run.stages : Array.isArray(summary99.stages) ? summary99.stages : [];
  const gate = run.gate && typeof run.gate === 'object' ? run.gate : summary99.gate && typeof summary99.gate === 'object' ? summary99.gate : {};
  const verdictRaw = gate.G4_review ?? summary99.verdict ?? review.verdict ?? null;
  const verdict = typeof verdictRaw === 'string' ? verdictRaw : null;
  const ok = typeof summary99.ok === 'boolean' ? summary99.ok : verdict === 'pass';

  const segmentsDoc = readJsonOrNull(path.join(dir, '25-segments.json')) ?? {};
  const bibleDoc = readJsonOrNull(path.join(dir, '15-bible/bible.json')) ?? {};
  const scenes = Array.isArray(merged.scenes) ? merged.scenes : [];
  const shotList = Array.isArray(merged.shots) ? merged.shots : [];
  const scenesCount = numberOrNull(merged.scene_count) ?? numberOrNull(Array.isArray(script.scenes) ? script.scenes.length : null);
  const shotsCount = numberOrNull(merged.shot_count) ?? (shotList.length > 0 ? shotList.length : null);

  const budgetSource = run.budget && typeof run.budget === 'object'
    ? run.budget
    : summary99.budget && typeof summary99.budget === 'object'
      ? summary99.budget
      : { cap_cny: brief.budget_cny, spent_cny: manifest.total_cost_cny, est_cny: merged.total_est_cost_cny };
  const budget = {
    cap_cny: numberOrNull(budgetSource.cap_cny),
    spent_cny: numberOrNull(budgetSource.spent_cny),
    est_cny: numberOrNull(budgetSource.est_cny),
  };

  const duration = firstNumber(brief.duration_sec, merged.total_duration_sec, summary99.duration_target_sec, publish && publish.duration_sec);

  const issues = Array.isArray(review.issues) ? review.issues : [];
  const reviewExists = Object.keys(review).length > 0;
  const manifestExists = Object.keys(manifest).length > 0;
  const pending = queue.exists ? queue.actions.filter((action) => action?.status === 'pending').length : null;
  const claimed = queue.exists ? queue.actions.filter((action) => action?.status === 'claimed').length : null;

  return {
    id: entry.id,
    pipeline_version: run.pipeline_version === '2.0' ? '2.0' : '1.0',
    run_id: typeof run.run_id === 'string' ? run.run_id : typeof brief.runId === 'string' ? brief.runId : entry.id,
    title: typeof brief.title === 'string' ? brief.title : typeof summary99.title === 'string' ? summary99.title : entry.id,
    source: entry.source,
    readonly: entry.readonly === true,
    dir: entry.dir,
    rel_dir: path.relative(root, entry.dir).split(path.sep).join('/') || '.',
    verdict,
    ok,
    dry_run: typeof brief.dry_run === 'boolean' ? brief.dry_run : typeof run.dry_run === 'boolean' ? run.dry_run : null,
    duration_sec: duration,
    shots: shotsCount,
    scenes: scenesCount,
    stages_done: stages.filter((stage) => stage?.status === 'done').length,
    stages_total: stages.length,
    stages: stages.map((stage) => ({ id: stage?.id, status: stage?.status ?? 'pending', agent: stage?.agent ?? null, detail: stage?.detail ?? null })),
    gate,
    mode: typeof run.mode === 'string' ? run.mode : null,
    budget: {
      cap_cny: Number(budget.cap_cny ?? 0),
      spent_cny: Number(budget.spent_cny ?? 0),
      est_cny: Number(budget.est_cny ?? 0),
    },
    counts: {
      issues: reviewExists ? issues.length : null,
      issues_high: reviewExists ? issues.filter((issue) => issue?.severity === 'high').length : null,
      scenes: scenesCount,
      shots: shotsCount,
      segments: numberOrNull(segmentsDoc.segment_count) ?? (Array.isArray(segmentsDoc.segments) ? segmentsDoc.segments.length : null),
      bible_locked: typeof bibleDoc.status === 'string' ? bibleDoc.status === 'locked' : null,
      shots_failed: manifestExists && Array.isArray(manifest.shots) ? manifest.shots.filter((shot) => shot?.status === 'failed').length : null,
      regen_shots: reviewExists && Array.isArray(review.regen_shots) ? review.regen_shots.length : null,
    },
    workbench: {
      pending,
      claimed,
      actions: queue.exists ? queue.actions.length : null,
      proposals_proposed: proposals.exists ? proposals.items.filter((item) => item?.status === 'proposed').length : null,
      proposals_total: proposals.exists ? proposals.items.length : null,
    },
    has_publish: Boolean(publish),
    has_review: Object.keys(review).length > 0,
    has_workbench: isDir(workbenchDir(dir)),
    updated_at: formatLocal(entry.mtime),
    updated_at_ms: entry.mtime,
  };
}

/** 递归列 run 目录下的真实文件（供 /files 链接与 mp4 探测）。 */
export function listRunFiles(runDir) {
  const files = [];
  const walk = (abs, rel, depth) => {
    if (depth > 8 || files.length >= 1200) return;
    let dirents = [];
    try {
      dirents = fs.readdirSync(abs, { withFileTypes: true });
    } catch {
      return;
    }
    dirents.sort((a, b) => a.name.localeCompare(b.name));
    for (const dirent of dirents) {
      if (dirent.name.startsWith('.')) continue;
      if (dirent.name.includes('.tmp-')) continue;
      const childAbs = path.join(abs, dirent.name);
      const childRel = rel ? `${rel}/${dirent.name}` : dirent.name;
      if (dirent.isDirectory()) {
        walk(childAbs, childRel, depth + 1);
        continue;
      }
      if (!dirent.isFile()) continue;
      let stat;
      try {
        stat = fs.statSync(childAbs);
      } catch {
        continue;
      }
      files.push({ path: childRel, size: stat.size, mime: mimeFor(childRel), url: fileUrl('__RUN__', childRel) });
    }
  };
  walk(runDir, '', 0);
  return files;
}

/** 压缩 manifest：轮询只需要状态/成本/命令提示，无需每条几十 KB 的 prompt。 */
export function compactManifest(manifest) {
  if (!manifest || typeof manifest !== 'object') return null;
  const shots = Array.isArray(manifest.shots) ? manifest.shots : [];
  return {
    run_id: manifest.run_id ?? null,
    dry_run: typeof manifest.dry_run === 'boolean' ? manifest.dry_run : null,
    generated_at: manifest.generated_at ?? null,
    total_cost_cny: Number(manifest.total_cost_cny ?? 0),
    shots: shots.map((shot) => ({
      shot_id: String(shot?.shot_id ?? ''),
      status: shot?.status ?? null,
      model: shot?.model ?? null,
      resolution: shot?.resolution ?? null,
      attempts: Number.isFinite(Number(shot?.attempts)) ? Number(shot.attempts) : null,
      cost_cny: Number(shot?.cost_cny ?? 0),
      output_path: shot?.output_path ?? null,
      duration_sec: Number.isFinite(Number(shot?.duration_sec)) ? Number(shot.duration_sec) : null,
      error: shot?.error ?? null,
      command_hint: firstCommandLine(shot?.command),
      prompt_used_excerpt: typeof shot?.prompt_used === 'string' ? shot.prompt_used.slice(0, 180) : null,
    })),
  };
}

/** GET /api/runs/:id 的全量视图（缺件字段一律 null / []，不抛错）。 */
export function buildRunView(entry, context = {}) {
  const dir = entry.dir;
  const brief = readJsonOrNull(path.join(dir, '00-brief.json'));
  const run = readJsonOrNull(path.join(dir, 'run.json'));
  const summary99 = readJsonOrNull(path.join(dir, '99-summary.json'));
  const script = readJsonOrNull(path.join(dir, '10-script.json'));
  const merged = readJsonOrNull(path.join(dir, '20-shots.json'));
  const manifestRaw = readJsonOrNull(path.join(dir, '30-assets/manifest.json'));
  const review = readJsonOrNull(path.join(dir, '40-review/review.json'));
  const publish = readJsonOrNull(path.join(dir, '50-publish/publish.json'));

  // 分镜：优先 20-shots.json；没有就回退到 20-shots/scene-*.json
  let shots = Array.isArray(merged?.shots) ? merged.shots.map((shot) => ({ ...shot })) : [];
  let scenes = Array.isArray(merged?.scenes) ? merged.scenes.map((scene) => ({ ...scene })) : [];
  const sceneDir = path.join(dir, '20-shots');
  const sceneFiles = [];
  if (isDir(sceneDir)) {
    let names = [];
    try {
      names = fs.readdirSync(sceneDir).filter((name) => /^scene-.+\.json$/i.test(name)).sort();
    } catch {
      names = [];
    }
    for (const name of names) {
      const value = readJsonOrNull(path.join(sceneDir, name));
      if (value && Array.isArray(value.shots)) sceneFiles.push({ file: `20-shots/${name}`, scene_id: value.scene_id ?? null, scene_notes: value.scene_notes ?? null, shots: value.shots });
    }
    if (!merged && sceneFiles.length > 0) {
      shots = sceneFiles.flatMap((scene) => scene.shots.map((shot) => ({ ...shot, scene_id: shot.scene_id ?? scene.scene_id })));
      scenes = sceneFiles.map((scene) => ({
        scene_id: scene.scene_id,
        source: scene.file,
        shot_count: scene.shots.length,
        total_duration_sec: scene.shots.reduce((sum, shot) => sum + Number(shot?.duration_sec ?? 0), 0),
        total_est_cost_cny: scene.shots.reduce((sum, shot) => sum + Number(shot?.est_cost_cny ?? 0), 0),
      }));
    }
  }
  for (const shot of shots) {
    if (!shot.scene_id) {
      const m = /^([A-Za-z0-9]+)-/.exec(String(shot.shot_id ?? ''));
      if (m) shot.scene_id = m[1];
    }
  }

  const files = listRunFiles(dir).map((file) => ({ ...file, url: fileUrl(entry.id, file.path) }));
  const videos = {};
  for (const file of files) {
    const m = /^30-assets\/([^/]+)\.(mp4|webm|mov|m4v|ogv)$/i.exec(file.path);
    if (m) videos[m[1]] = file.url;
  }

  const queue = loadQueue(dir);
  const proposals = loadProposals(dir);
  const summary = buildRunSummary(entry, context.root ?? path.dirname(dir));
  const segmentsDir = path.join(dir, '25-segments');
  const segmentFiles = [];
  if (isDir(segmentsDir)) {
    let names = [];
    try {
      names = fs.readdirSync(segmentsDir).filter((name) => /^seg-.+\.json$/i.test(name)).sort();
    } catch {
      names = [];
    }
    for (const name of names) {
      const value = readJsonOrNull(path.join(segmentsDir, name));
      if (value) segmentFiles.push({ file: `25-segments/${name}`, ...value });
    }
  }
  const segmentsMerged = readJsonOrNull(path.join(dir, '25-segments.json'));
  const bible = readJsonOrNull(path.join(dir, '15-bible/bible.json'));
  const anchors = readTextOrNull(path.join(dir, '15-bible/anchors.md'));
  const edl = readJsonOrNull(path.join(dir, '35-edit/edl.json'));
  const subtitles = readTextOrNull(path.join(dir, '35-edit/subtitles.srt'));
  const master = readJsonOrNull(path.join(dir, '35-master/master.json'));
  const platformPublish = {
    douyin: readJsonOrNull(path.join(dir, '50-publish/douyin.json')),
    hongguo: readJsonOrNull(path.join(dir, '50-publish/hongguo.json')),
  };

  return {
    ok: true,
    id: entry.id,
    run_id: summary.run_id,
    title: summary.title,
    source: entry.source,
    readonly: entry.readonly === true,
    dir,
    rel_dir: summary.rel_dir,
    brief,
    run,
    summary: summary99,
    script,
    shots: {
      merged: merged
        ? {
            run_id: merged.run_id ?? null,
            scene_count: merged.scene_count ?? null,
            shot_count: merged.shot_count ?? null,
            total_duration_sec: merged.total_duration_sec ?? null,
            total_est_cost_cny: merged.total_est_cost_cny ?? null,
            merged_at: merged.merged_at ?? null,
            scenes: Array.isArray(merged.scenes) ? merged.scenes : [],
          }
        : null,
      scenes,
      scene_files: sceneFiles.map((scene) => ({ file: scene.file, scene_id: scene.scene_id, scene_notes: scene.scene_notes })),
      list: shots,
    },
    manifest: compactManifest(manifestRaw),
    pipeline_version: run?.pipeline_version === '2.0' ? '2.0' : '1.0',
    bible,
    anchors,
    segments: {
      merged: segmentsMerged,
      list: segmentFiles,
    },
    edit: { edl, subtitles_chars: typeof subtitles === 'string' ? subtitles.length : null, subtitles_excerpt: typeof subtitles === 'string' ? subtitles.slice(0, 400) : null },
    master,
    platform_publish: platformPublish,
    review,
    publish,
    workbench: {
      has_workbench: isDir(workbenchDir(dir)),
      queue,
      proposals,
      history: loadHistory(dir, EVENT_LIMIT),
      session: readJsonOrNull(path.join(workbenchDir(dir), 'session.json')),
      watch: readJsonOrNull(path.join(workbenchDir(dir), 'watch.json')),
    },
    files,
    videos,
    server: {
      version: SERVER_VERSION,
      port: context.port ?? null,
      root: context.root ?? null,
      asset_root: ASSET_ROOT,
      started_at: context.started_at ?? null,
      node: process.version,
    },
    updated_at: summary.updated_at,
  };
}

/* ============================================================
 * 4. HTTP 基础设施
 * ========================================================== */

const MIME_MAP = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jsonl': 'application/x-ndjson; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.log': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.ogv': 'video/ogg',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

export function mimeFor(filePath) {
  return MIME_MAP[path.extname(String(filePath)).toLowerCase()] ?? 'application/octet-stream';
}

export function fileUrl(runId, relPath) {
  const encoded = String(relPath)
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  return `/files/${encodeURIComponent(runId)}/${encoded}`;
}

function sendJson(res, status, payload) {
  const body = Buffer.from(`${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

function sendText(res, status, text, contentType = 'text/plain; charset=utf-8') {
  const body = Buffer.from(text, 'utf8');
  res.writeHead(status, { 'Content-Type': contentType, 'Content-Length': body.length, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(body);
}

function httpError(status, message, extra = {}) {
  const err = new Error(message);
  err.status = status;
  Object.assign(err, extra);
  return err;
}

function readRequestBody(req, limit = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    let size = 0;
    let tooLarge = false;
    const chunks = [];
    req.on('data', (chunk) => {
      if (tooLarge) return;
      size += chunk.length;
      if (size > limit) {
        tooLarge = true;
        const err = httpError(413, `请求体超过 ${Math.round(limit / 1024)}KB 上限`);
        err.tooLarge = true;
        // 丢弃剩余数据但不断开连接：让上层能回一个正常的 413 JSON，而不是 ECONNRESET。
        req.resume();
        reject(err);
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!tooLarge) resolve(Buffer.concat(chunks).toString('utf8'));
    });
    req.on('error', (err) => {
      if (!tooLarge) reject(httpError(400, `读取请求体失败：${err?.message ?? err}`));
    });
  });
}

async function readJsonBody(req) {
  const raw = await readRequestBody(req);
  // 兼容 Windows 客户端（PowerShell Set-Content -Encoding UTF8 / curl --data-binary @file）带 BOM 的 JSON
  const text = String(raw || '').replace(/^\uFEFF/, '').trim();
  if (!text) return {};
  try {
    const value = JSON.parse(text);
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('请求体必须是 JSON 对象');
    return value;
  } catch (err) {
    throw httpError(400, `JSON 解析失败：${err?.message ?? err}`);
  }
}

/** 目录穿越 / 绝对路径 / 逃逸符号链接的统一判定。 */
export function isInside(base, target) {
  const b = path.resolve(base).toLowerCase().replace(/[\\/]+$/, '');
  const t = path.resolve(target).toLowerCase();
  return t === b || t.startsWith(`${b}${path.sep}`);
}

function parseRange(header, size) {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(String(header).trim());
  if (!match) return { invalid: true };
  let start = match[1] === '' ? null : Number(match[1]);
  let end = match[2] === '' ? null : Number(match[2]);
  if (start === null && end === null) return { invalid: true };
  if (start === null) {
    const suffix = end;
    if (!Number.isFinite(suffix) || suffix <= 0) return { invalid: true };
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    end = end === null ? size - 1 : Math.min(end, size - 1);
  }
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= size) return { invalid: true };
  return { start, end };
}

function serveFile(req, res, absPath) {
  let stat;
  try {
    stat = fs.statSync(absPath);
  } catch {
    sendJson(res, 404, { ok: false, error: '文件不存在' });
    return;
  }
  if (!stat.isFile()) {
    sendJson(res, 404, { ok: false, error: '不是可读文件' });
    return;
  }
  const size = stat.size;
  const contentType = mimeFor(absPath);
  const baseHeaders = {
    'Content-Type': contentType,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-cache',
    'Last-Modified': stat.mtime.toUTCString(),
    'X-Content-Type-Options': 'nosniff',
  };

  if (req.method === 'HEAD') {
    res.writeHead(200, { ...baseHeaders, 'Content-Length': size });
    res.end();
    return;
  }

  const range = parseRange(req.headers.range, size);
  if (range?.invalid) {
    res.writeHead(416, { ...baseHeaders, 'Content-Range': `bytes */${size}`, 'Content-Length': 0 });
    res.end();
    return;
  }
  if (range) {
    const { start, end } = range;
    res.writeHead(206, {
      ...baseHeaders,
      'Content-Range': `bytes ${start}-${end}/${size}`,
      'Content-Length': end - start + 1,
    });
    const stream = fs.createReadStream(absPath, { start, end });
    stream.on('error', () => res.destroy());
    stream.pipe(res);
    return;
  }

  res.writeHead(200, { ...baseHeaders, 'Content-Length': size });
  const stream = fs.createReadStream(absPath);
  stream.on('error', () => res.destroy());
  stream.pipe(res);
}

/* ============================================================
 * 5. API（协议 §4）
 * ========================================================== */

function getQueueFiltered(queue, searchParams) {
  const raw = searchParams.get('status');
  if (!raw) return queue.actions;
  const wanted = new Set(
    raw
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean),
  );
  return queue.actions.filter((action) => wanted.has(String(action?.status ?? '')));
}

async function handleFeedback(ctx, entry, body) {
  const message = String(body.message ?? '').trim();
  if (!message) throw httpError(400, 'message 不能为空（请写清要让 Agent 改什么）');
  if (message.length > 4000) throw httpError(400, 'message 超过 4000 字，请精简');
  const createdBy = body.created_by === 'ai' ? 'ai' : 'human';
  return withWriteLock(async () => {
    const queue = loadQueue(entry.dir);
    const action = makeAction({
      id: nextActionId(queue.actions),
      kind: 'human_suggestion',
      created_by: createdBy,
      target: body.target,
      message,
    });
    queue.actions.push(action);
    const saved = await saveQueue(entry.dir, queue);
    await appendHistory(entry.dir, {
      event: 'action_created',
      run_id: entry.id,
      action_id: action.id,
      kind: action.kind,
      actor: createdBy,
      detail: `${targetLabel(action.target)}：${message.slice(0, 160)}`,
    });
    return { ok: true, action, updated_at: saved.updated_at };
  });
}

async function handleAiReview(ctx, entry, body) {
  const message =
    String(body.message ?? '').trim() ||
    '请对当前 run 做一轮内容自检：读 40-review/review.json 与 30-assets/manifest.json，产出 3–8 条优化 Proposal（每条含诊断/改法/预期收益/成本/风险），用 actions.mjs propose 写入制片台，等人复核。';
  if (message.length > 4000) throw httpError(400, 'message 超过 4000 字，请精简');
  return withWriteLock(async () => {
    const queue = loadQueue(entry.dir);
    const action = makeAction({
      id: nextActionId(queue.actions),
      kind: 'ai_review_request',
      created_by: 'human',
      target: body.target ?? { scope: 'run' },
      message,
    });
    queue.actions.push(action);
    const saved = await saveQueue(entry.dir, queue);
    await appendHistory(entry.dir, {
      event: 'action_created',
      run_id: entry.id,
      action_id: action.id,
      kind: action.kind,
      actor: 'human',
      detail: `请求 AI 检查本轮：${targetLabel(action.target)}`,
    });
    return { ok: true, action, updated_at: saved.updated_at };
  });
}

async function handleCreateProposals(ctx, entry, body) {
  const rawItems = Array.isArray(body.items) ? body.items : Array.isArray(body) ? body : null;
  if (!rawItems) throw httpError(400, 'body 需要 { items: [Proposal, ...] }');
  if (rawItems.length === 0) throw httpError(400, 'items 不能为空');
  if (rawItems.length > 100) throw httpError(400, '一次最多写入 100 条提案');
  return withWriteLock(async () => {
    const proposals = loadProposals(entry.dir);
    const added = [];
    for (const raw of rawItems) {
      const item = normalizeProposal(raw, proposals.items);
      const index = proposals.items.findIndex((existing) => existing?.id === item.id);
      if (index >= 0) proposals.items[index] = { ...proposals.items[index], ...item };
      else proposals.items.push(item);
      added.push(item);
    }
    const saved = await saveProposals(entry.dir, proposals);
    for (const item of added) {
      await appendHistory(entry.dir, {
        event: 'proposal_created',
        run_id: entry.id,
        proposal_id: item.id,
        actor: item.created_by,
        detail: `${item.shot_id ? `${item.shot_id} · ` : ''}${item.title}`,
      });
    }
    return { ok: true, added: added.length, items: added, updated_at: saved.updated_at };
  });
}

async function handleProposalDecision(ctx, entry, proposalId, body) {
  const decision = body.decision === 'approve' ? 'approve' : body.decision === 'reject' ? 'reject' : null;
  if (!decision) throw httpError(400, 'decision 只能是 approve 或 reject');
  const note = String(body.note ?? '').slice(0, 2000) || null;
  return withWriteLock(async () => {
    const proposals = loadProposals(entry.dir);
    const proposal = proposals.items.find((item) => item?.id === proposalId);
    if (!proposal) throw httpError(404, `提案不存在：${proposalId}`);
    if (proposal.status !== 'proposed') throw httpError(409, `提案 ${proposalId} 当前状态为 ${proposal.status}，只有 proposed 可决策`);
    proposal.status = decision === 'approve' ? 'approved' : 'rejected';
    proposal.decided_at = nowIso();
    proposal.decision_note = note;
    const savedProposals = await saveProposals(entry.dir, proposals);

    let action = null;
    let queueUpdatedAt = null;
    if (decision === 'approve') {
      const queue = loadQueue(entry.dir);
      action = makeAction({
        id: nextActionId(queue.actions),
        kind: 'proposal_decision',
        created_by: 'human',
        target: { scope: proposal.scope ?? (proposal.shot_id ? 'shot' : 'run'), shot_id: proposal.shot_id ?? undefined },
        message: `通过提案 ${proposal.id}：${proposal.title}`,
        proposal_id: proposal.id,
        decision: 'approve',
      });
      queue.actions.push(action);
      const savedQueue = await saveQueue(entry.dir, queue);
      queueUpdatedAt = savedQueue.updated_at;
    }

    await appendHistory(entry.dir, {
      event: decision === 'approve' ? 'proposal_approved' : 'proposal_rejected',
      run_id: entry.id,
      proposal_id: proposal.id,
      actor: 'human',
      detail: `${proposal.title}${note ? ` · ${note}` : ''}`,
    });
    if (action) {
      await appendHistory(entry.dir, {
        event: 'action_created',
        run_id: entry.id,
        action_id: action.id,
        kind: action.kind,
        actor: 'human',
        detail: `提案决策入队：${proposal.title}`,
      });
    }
    return { ok: true, proposal, action, proposals_updated_at: savedProposals.updated_at, queue_updated_at: queueUpdatedAt };
  });
}

const ACTION_TRANSITIONS = {
  claim: { from: ['pending'], event: 'action_claimed' },
  done: { from: ['pending', 'claimed'], event: 'action_done' },
  fail: { from: ['pending', 'claimed'], event: 'action_failed' },
};

async function handleActionTransition(ctx, entry, actionId, verb, body) {
  const spec = ACTION_TRANSITIONS[verb];
  if (!spec) throw httpError(404, `未知动作：${verb}`);
  return withWriteLock(async () => {
    const queue = loadQueue(entry.dir);
    const action = queue.actions.find((item) => item?.id === actionId);
    if (!action) throw httpError(404, `Action 不存在：${actionId}`);
    if (!spec.from.includes(String(action.status))) {
      throw httpError(409, `Action ${actionId} 当前状态为 ${action.status}，不能执行 ${verb}`);
    }
    const note = typeof body.note === 'string' ? body.note.slice(0, 2000) : null;
    action.status = verb === 'claim' ? 'claimed' : verb === 'done' ? 'done' : 'failed';
    if (verb === 'claim') {
      action.claimed_at = nowIso();
      action.agent = typeof body.agent === 'string' && body.agent.trim() ? body.agent.trim().slice(0, 60) : 'agent';
      if (note) action.note = note;
    } else {
      action.done_at = nowIso();
      action.note = note;
      if (verb === 'done' && body.result !== undefined) action.result = body.result;
      if (verb !== 'done' && body.result !== undefined) action.result = body.result;
    }
    const saved = await saveQueue(entry.dir, queue);
    await appendHistory(entry.dir, {
      event: spec.event,
      run_id: entry.id,
      action_id: action.id,
      kind: action.kind,
      actor: typeof body.agent === 'string' && body.agent.trim() ? body.agent.trim().slice(0, 60) : 'human',
      status: action.status,
      detail: `${targetLabel(action.target)}${note ? ` · ${note.slice(0, 160)}` : ''}`,
    });
    return { ok: true, action, updated_at: saved.updated_at };
  });
}

function targetLabel(target) {
  if (!target || typeof target !== 'object') return 'run';
  if (target.shot_id) return `镜头 ${target.shot_id}`;
  if (target.scene_id) return `场景 ${target.scene_id}`;
  if (target.stage) return `阶段 ${target.stage}`;
  return '整个 run';
}

/* ============================================================
 * 6. 请求路由
 * ========================================================== */

async function handleRequest(req, res, ctx) {
  const method = req.method ?? 'GET';
  let url;
  try {
    url = new URL(req.url ?? '/', 'http://127.0.0.1');
  } catch {
    sendJson(res, 400, { ok: false, error: '非法请求 URL' });
    return;
  }
  const pathname = url.pathname;

  if (method === 'GET' || method === 'HEAD') {
    // 制片台静态资源
    if (pathname === '/' || pathname === '/index.html') {
      const file = path.join(UI_DIR, 'index.html');
      if (!isFile(file)) {
        sendText(res, 500, '制片台 UI 文件缺失：workbench/index.html', 'text/plain; charset=utf-8');
        return;
      }
      serveFile(req, res, file);
      return;
    }
    if (pathname === '/app.js' || pathname === '/styles.css') {
      const file = path.join(UI_DIR, path.basename(pathname));
      if (!isFile(file)) {
        sendJson(res, 404, { ok: false, error: `静态资源不存在：${pathname}` });
        return;
      }
      serveFile(req, res, file);
      return;
    }
    if (pathname === '/favicon.ico') {
      res.writeHead(204);
      res.end();
      return;
    }

    // 工件静态文件：/files/:runId/<rel>，只允许 run 目录内真实存在的文件
    if (pathname.startsWith('/files/')) {
      serveRunFile(req, res, ctx, pathname, method);
      return;
    }

    if (pathname === '/api/health') {
      const runs = discoverRuns(ctx.root, ctx.includeExamples);
      let lastEventAt = null;
      for (const entry of runs) {
        const events = loadHistory(entry.dir, 1);
        if (events.length > 0 && events[0]?.ts) {
          if (!lastEventAt || String(events[0].ts) > String(lastEventAt)) lastEventAt = events[0].ts;
        }
      }
      const remaining = Math.max(0, ctx.startedAtMs + ctx.uptimeLimitMs - Date.now());
      sendJson(res, 200, {
        ok: true,
        version: SERVER_VERSION,
        root: ctx.root,
        port: ctx.port,
        asset_root: ASSET_ROOT,
        node: process.version,
        started_at: ctx.started_at,
        uptime_sec: Math.round((Date.now() - ctx.startedAtMs) / 1000),
        runs: runs.length,
        last_event_at: lastEventAt,
        poll_interval_ms: 3000,
        remaining_ms: remaining,
      });
      return;
    }

    if (pathname === '/api/runs') {
      const runs = discoverRuns(ctx.root, ctx.includeExamples).map((entry) => buildRunSummary(entry, ctx.root));
      sendJson(res, 200, {
        ok: true,
        root: ctx.root,
        runs,
        count: runs.length,
        server: { version: SERVER_VERSION, port: ctx.port, asset_root: ASSET_ROOT, started_at: ctx.started_at, node: process.version },
      });
      return;
    }

    const runMatch = /^\/api\/runs\/([^/]+)(\/.*)?$/.exec(pathname);
    if (runMatch) {
      const runId = decodeURIComponent(runMatch[1]);
      const rest = runMatch[2] ?? '';
      const entry = findRun(ctx.root, runId, ctx.includeExamples);
      if (!entry) {
        sendJson(res, 404, { ok: false, error: `批次不存在：${runId}（默认只扫描 <root>/runs/*；示例批次需 --include-examples）` });
        return;
      }
      if (rest === '' || rest === '/') {
        sendJson(res, 200, buildRunView(entry, ctx));
        return;
      }
      if (rest === '/queue') {
        const queue = loadQueue(entry.dir);
        sendJson(res, 200, { ok: true, run_id: entry.id, updated_at: queue.updated_at, actions: getQueueFiltered(queue, url.searchParams) });
        return;
      }
      if (rest === '/events') {
        const limit = Math.min(EVENT_LIMIT, Math.max(1, Number(url.searchParams.get('limit') ?? EVENT_LIMIT) || EVENT_LIMIT));
        const events = loadHistory(entry.dir, limit);
        sendJson(res, 200, { ok: true, run_id: entry.id, count: events.length, events });
        return;
      }
      sendJson(res, 404, { ok: false, error: `未知接口：GET ${pathname}` });
      return;
    }

    sendJson(res, 404, { ok: false, error: `未知路由：${method} ${pathname}` });
    return;
  }

  if (method === 'POST') {
    const runMatch = /^\/api\/runs\/([^/]+)(\/.*)$/.exec(pathname);
    if (!runMatch) {
      sendJson(res, 404, { ok: false, error: `未知路由：${method} ${pathname}` });
      return;
    }
    const runId = decodeURIComponent(runMatch[1]);
    const rest = runMatch[2];
    const entry = findRun(ctx.root, runId, ctx.includeExamples);
    if (!entry) {
      sendJson(res, 404, { ok: false, error: `批次不存在：${runId}` });
      return;
    }
    if (entry.readonly === true) {
      sendJson(res, 409, { ok: false, error: '示例批次只读：请先用 scripts/scaffold-run.mjs 生成真实批次再写入' });
      return;
    }

    let body = {};
    try {
      body = await readJsonBody(req);
    } catch (err) {
      if (err?.tooLarge) res.setHeader('Connection', 'close');
      sendJson(res, err.status ?? 400, { ok: false, error: err.message });
      return;
    }

    let result;
    try {
      if (rest === '/feedback') result = await handleFeedback(ctx, entry, body);
      else if (rest === '/ai-review') result = await handleAiReview(ctx, entry, body);
      else if (rest === '/proposals') result = await handleCreateProposals(ctx, entry, body);
      else {
        const decisionMatch = /^\/proposals\/([^/]+)\/decision$/.exec(rest);
        const actionMatch = /^\/queue\/([^/]+)\/(claim|done|fail)$/.exec(rest);
        if (decisionMatch) result = await handleProposalDecision(ctx, entry, decodeURIComponent(decisionMatch[1]), body);
        else if (actionMatch) result = await handleActionTransition(ctx, entry, decodeURIComponent(actionMatch[1]), actionMatch[2], body);
        else {
          sendJson(res, 404, { ok: false, error: `未知写接口：POST ${pathname}` });
          return;
        }
      }
    } catch (err) {
      sendJson(res, err.status ?? 500, { ok: false, error: err?.message ?? String(err) });
      return;
    }
    sendJson(res, 200, result);
    return;
  }

  res.writeHead(405, { 'Content-Type': 'application/json; charset=utf-8', Allow: 'GET, HEAD, POST', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify({ ok: false, error: `不支持的请求方法：${method}` }));
}

/** /files/:runId/<rel>：resolve 前缀校验 + realpath 再校验 + Range。 */
function serveRunFile(req, res, ctx, pathname, method) {
  const raw = pathname.slice('/files/'.length);
  const slash = raw.indexOf('/');
  if (slash <= 0) {
    sendJson(res, 404, { ok: false, error: '缺少 runId 或文件相对路径' });
    return;
  }
  let runId;
  let relRaw;
  try {
    runId = decodeURIComponent(raw.slice(0, slash));
    relRaw = decodeURIComponent(raw.slice(slash + 1));
  } catch {
    sendJson(res, 400, { ok: false, error: '非法 URL 编码' });
    return;
  }
  if (!RUN_ID_RE.test(runId)) {
    sendJson(res, 404, { ok: false, error: `run 不存在：${runId}` });
    return;
  }
  if (relRaw.includes('\0')) {
    sendJson(res, 400, { ok: false, error: '非法路径' });
    return;
  }
  const normalized = relRaw.replace(/\\/g, '/');
  if (path.isAbsolute(normalized) || /^[A-Za-z]:/.test(normalized)) {
    sendJson(res, 403, { ok: false, error: '禁止访问绝对路径' });
    return;
  }
  const segments = normalized.split('/');
  if (segments.some((segment) => segment === '..')) {
    sendJson(res, 403, { ok: false, error: '禁止目录穿越' });
    return;
  }
  const rel = segments.filter((segment) => segment !== '' && segment !== '.').join('/');
  if (!rel) {
    sendJson(res, 404, { ok: false, error: '缺少文件相对路径' });
    return;
  }

  const entry = findRun(ctx.root, runId, ctx.includeExamples);
  if (!entry) {
    sendJson(res, 404, { ok: false, error: `批次不存在：${runId}` });
    return;
  }
  const target = path.resolve(entry.dir, rel);
  if (!isInside(entry.dir, target)) {
    sendJson(res, 403, { ok: false, error: '禁止访问 run 目录之外的路径' });
    return;
  }

  let realTarget;
  let realBase;
  try {
    realBase = fs.realpathSync(entry.dir);
    realTarget = fs.realpathSync(target);
  } catch {
    sendJson(res, 404, { ok: false, error: '文件不存在' });
    return;
  }
  if (!isInside(realBase, realTarget)) {
    sendJson(res, 403, { ok: false, error: '符号链接指向 run 目录之外，已拒绝' });
    return;
  }
  serveFile(req, res, realTarget);
}

/* ============================================================
 * 7. 启动（参数 / 端口占用 / --open）
 * ========================================================== */

export function parseCliArgs(argv) {
  const options = { root: process.cwd(), port: DEFAULT_PORT, open: false, includeExamples: false, help: false, unknown: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = String(argv[i]);
    const next = () => (i + 1 < argv.length ? argv[++i] : undefined);
    if (arg === '--root') options.root = next() ?? options.root;
    else if (arg.startsWith('--root=')) options.root = arg.slice('--root='.length);
    else if (arg === '--port') options.port = Number(next());
    else if (arg.startsWith('--port=')) options.port = Number(arg.slice('--port='.length));
    else if (arg === '--open') options.open = true;
    else if (arg === '--include-examples') options.includeExamples = true;
    else if (arg === '--help' || arg === '-h') options.help = true;
    else options.unknown.push(arg);
  }
  return options;
}

function usage() {
  return [
    '用法：node scripts/workbench.mjs [--root <项目根>] [--port <端口>] [--open]',
    '',
    '  --root   项目根目录（默认 cwd；默认只扫描 <root>/runs/*，加 --include-examples 才扫 <root>/examples/*）',
    '  --port   监听端口（默认 7777，仅 127.0.0.1；0 = 随机可用端口）',
    '  --open   启动后用系统默认浏览器打开制片台',
    '  --include-examples  额外扫描 <root>/examples/* 作为只读示例批次（默认只扫 <root>/runs/*）',
    '  --help   显示本帮助',
    '',
    '示例：node scripts/workbench.mjs --root . --port 7777 --open',
  ].join('\n');
}

function openBrowser(url) {
  try {
    if (process.platform === 'win32') {
      spawn('cmd.exe', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    } else if (process.platform === 'darwin') {
      spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
    } else {
      spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
    }
    return true;
  } catch {
    return false;
  }
}

async function writeSessionForManagedRuns(runs, port) {
  for (const entry of runs) {
    if (entry.source !== 'runs' && entry.source !== 'root') continue;
    await withWriteLock(async () => {
      const dir = workbenchDir(entry.dir);
      await ensureDir(dir);
      await writeJsonAtomic(path.join(dir, 'session.json'), { opened_at: nowIso(), port, last_seen_at: nowIso() });
    });
  }
}

export function createWorkbenchServer(options) {
  const root = path.resolve(options.root ?? process.cwd());
  const ctx = {
    root,
    port: options.port ?? DEFAULT_PORT,
    includeExamples: options.includeExamples === true,
    started_at: nowIso(),
    startedAtMs: Date.now(),
    uptimeLimitMs: 24 * 60 * 60 * 1000,
  };
  const server = http.createServer((req, res) => {
    handleRequest(req, res, ctx).catch((err) => {
      if (!res.headersSent) sendJson(res, err?.status ?? 500, { ok: false, error: err?.message ?? String(err) });
      else res.destroy();
    });
  });
  server.on('clientError', (err, socket) => {
    if (socket.writable) socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
  });
  return { server, ctx };
}

async function main() {
  const options = parseCliArgs(process.argv.slice(2));
  if (options.help) {
    console.log(usage());
    process.exit(0);
  }
  if (options.unknown.length > 0) console.warn(`⚠️  忽略未知参数：${options.unknown.join(' ')}`);
  if (!Number.isInteger(options.port) || options.port < 0 || options.port > 65535) {
    console.error(`❌ 端口不合法：${options.port}（应为 0-65535 的整数）`);
    process.exit(1);
  }
  const root = path.resolve(options.root);
  if (!isDir(root)) {
    console.error(`❌ --root 不是目录：${root}`);
    process.exit(1);
  }
  if (!isFile(path.join(UI_DIR, 'index.html'))) {
    console.error(`❌ 制片台 UI 缺失：${path.join(UI_DIR, 'index.html')}`);
    process.exit(1);
  }
  if (!fs.existsSync(path.join(root, 'runs')) && !fs.existsSync(path.join(root, 'examples'))) {
    console.warn(`⚠️  ${root} 下没有 runs/ 或 examples/，接口会返回空列表（仍可启动 UI 查看引导）。`);
  }

  const { server, ctx } = createWorkbenchServer({ root, port: options.port, includeExamples: options.includeExamples });
  server.on('error', (err) => {
    if (err?.code === 'EADDRINUSE') {
      console.error(`❌ 端口 ${options.port} 已被占用（可能已有一个制片台在跑）。`);
      console.error(`   换一个端口再试，例如：node scripts/workbench.mjs --root "${root}" --port ${options.port === 0 ? 7777 : options.port + 1}`);
      process.exit(1);
    }
    console.error(`❌ 服务启动失败：${err?.message ?? err}`);
    process.exit(1);
  });

  server.listen(options.port, '127.0.0.1', async () => {
    ctx.port = server.address().port;
    const url = `http://127.0.0.1:${ctx.port}/`;
    const runs = discoverRuns(root, options.includeExamples);
    try {
      await writeSessionForManagedRuns(runs, ctx.port);
    } catch (err) {
      console.warn(`⚠️  写 session.json 失败（不影响使用）：${err?.message ?? err}`);
    }
    const fromRuns = runs.filter((entry) => entry.source === 'runs').length;
    const fromExamples = runs.filter((entry) => entry.source === 'examples').length;
    console.log('');
    console.log(`  🎬 DeepWrite 制片台 v${SERVER_VERSION} · 剧本 · 分镜 · 出片 · 自检 · 发布`);
    console.log(`  地址：${url}`);
    console.log(`  根目录：${root}`);
    console.log(`  批次：${runs.length} 个（真实 runs/ ${fromRuns}，示例 examples/ ${fromExamples}）${options.includeExamples ? '' : ' ｜ 示例批次未扫描（--include-examples 可开启）'}`);
    console.log(`  轮询：3s ｜ 队列：<runId>/60-workbench/queue.json`);
    console.log(`  停止：Ctrl+C`);
    console.log('');
    if (options.open) {
      const opened = openBrowser(url);
      if (!opened) console.warn('⚠️  自动打开浏览器失败，请手动访问上面的地址。');
    }
  });

  const shutdown = () => {
    console.log('\n👋 制片台已停止。');
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 1500).unref();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

export function isMainModule(metaUrl = import.meta.url) {
  const arg = process.argv[1];
  if (!arg) return false;
  try {
    return path.resolve(arg).toLowerCase() === path.resolve(fileURLToPath(metaUrl)).toLowerCase();
  } catch {
    return false;
  }
}

if (isMainModule()) {
  main().catch((err) => {
    console.error(`❌ 制片台启动失败：${err?.stack ?? err}`);
    process.exit(1);
  });
}
