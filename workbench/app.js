/* =============================================================================
 * workbench/app.js — DeepWrite 制片台前端（内部实现仍叫 workbench）
 * 原生 JS，零依赖、零构建；DOM 全部按 workbench/index.html 的 id/class 填充。
 *
 * 整改要点（本轮）：
 *   1) 界面全中文：状态/维度/字段一律中文展示；原始英文枚举值只放进 title 提示。
 *   2) 无假数据、无硬编码：不写死批次 id、不内置示例兜底；阶段与门禁全部从
 *      run.json.stages / run.json.gate 动态派生；数字全部来自接口，缺失显示「—」。
 *   3) 示例批次只读：view.readonly / source=examples 时隐藏一切写操作。
 * ========================================================================== */
(() => {
  'use strict';

  const APP_NAME = 'DeepWrite 制片台';
  const APP_SHORT = '制片台';
  const APP_TAGLINE = '剧本 · 分镜 · 出片 · 自检 · 发布';

  const POLL_MS = 3000;
  const LIST_POLL_MS = 15000;
  const TABS = ['overview', 'script', 'bible', 'shots', 'segments', 'review', 'proposals', 'publish', 'log'];

  /* ---------------------------------------------------------------- 中文词表（原始值只进 title） */

  const STAGE_LABELS = {
    G0_brief: 'G0 需求',
    S1_script: 'S1 剧本',
    S2_bible: 'S2 建模定型',
    S3_storyboard: 'S3 分镜+分片',
    S4_assets: 'S4 分片产出',
    S5_assembly: 'S5 组装',
    S6_review: 'S6 自检',
    S7_publish: 'S7 双平台发布',
    S2_storyboard: 'S2 分镜（v1）',
    S3_assets: 'S3 出片（v1）',
    S4_review: 'S4 自检（v1）',
    S5_publish: 'S5 发布（v1）',
  };
  const GATE_LABELS = {
    G0_brief: 'G0 需求门禁',
    G1_script: 'G1 剧本门禁',
    G2_bible: 'G2 建模定型门禁',
    G3_storyboard: 'G3 分镜+分片门禁',
    G4_assets: 'G4 分片产出门禁',
    G5_assembly: 'G5 组装门禁',
    G6_review: 'G6 自检门禁',
    G7_publish: 'G7 双平台发布门禁',
    G2_storyboard: 'G2 分镜门禁（v1）',
    G3_assets: 'G3 出片门禁（v1）',
    G4_review: 'G4 自检门禁（v1）',
    G5_publish: 'G5 发布门禁（v1）',
  };
  const STAGE_STATUS = {
    done: '已完成',
    failed: '失败',
    skipped: '已跳过',
    pending: '待执行',
    running: '执行中',
  };
  const GATE_VALUE = {
    pass: '通过',
    revise: '需修改',
    blocked: '阻断',
    fail: '失败',
    pending: '待判定',
  };
  const VERDICT = { pass: '通过', revise: '需修改' };
  const SHOT_STATUS = { ok: '已生成', mock: '模拟（未出片）', failed: '失败' };
  const SEVERITY = { high: '高', medium: '中', low: '低' };
  const SCORE_LABELS = { story: '故事', visual: '画面', compliance: '合规', publish_ready: '可发布' };
  const MODE_LABELS = { workflow: '工作流编排', team: '团队编排' };
  const MODEL_HINT = { primary: '主模型', cheap: '低成本模型' };
  const PROPOSAL_STATUS = { proposed: '待复核', approved: '已通过', rejected: '已驳回', applied: '已应用' };
  const PROPOSAL_ACTION = {
    regen_shot: '重出镜头',
    rewrite_script: '改写剧本',
    fix_prompt: '修正提示词',
    reorder_shots: '调整镜头顺序',
    publish_fix: '修发布包',
  };
  const ACTION_STATUS = {
    pending: '待执行',
    claimed: '执行中',
    done: '已完成',
    failed: '失败',
    rejected: '已驳回',
  };
  const ACTION_KIND = {
    human_suggestion: '人工建议',
    ai_review_request: 'AI 检查请求',
    proposal_decision: '提案决策',
    regen_request: '重出请求',
    publish_request: '发布请求',
  };
  const EVENT_LABELS = {
    action_created: '创建任务',
    action_claimed: '领取任务',
    action_done: '完成任务',
    action_failed: '任务失败',
    proposal_created: '新建建议',
    proposal_approved: '通过建议',
    proposal_rejected: '驳回建议',
    snapshot_created: '工件快照',
  };
  const PUBLISH_STATUS = { ready: '已就绪', blocked: '阻断' };
  const REVIEW_MODE = { 'prompt-level-review': '提示词级审查', 'frame-level-review': '帧级审查' };
  const SOURCE_LABEL = { runs: '真实批次', examples: '示例批次（只读）', root: '真实批次' };
  const PLATFORM_LABELS = {
    douyin: '抖音',
    kuaishou: '快手',
    bilibili: '哔哩哔哩',
    xiaohongshu: '小红书',
    wechat: '微信视频号',
    shipinhao: '视频号',
    youtube: '油管',
  };
  const LANGUAGE_LABELS = { zh: '中文', en: '英文', ja: '日文', ko: '韩文' };
  /** 工件正文里夹带的英文枚举词：显示时翻成中文，原文放 title 提示。 */
  const PROSE_ENUM = [
    [/\bpublish_ready\b/gi, '可发布'],
    [/\bregen_shots\b/gi, '需重出镜头'],
    [/\bblocking\b/gi, '阻断项'],
    [/\brun\b(?![.\w-])/gi, '批次'],
    [/\bdry_run\b/gi, '试运行'],
    [/\bcompliance\b/gi, '合规'],
    [/\bvisual\b/gi, '画面'],
    [/\bstory\b/gi, '故事'],
    [/\bverdict\b/gi, '结论'],
    [/\bscores\./gi, '评分·'],
    [/\bgate\b/gi, '门禁'],
    [/\bmode\b/gi, '编排'],
    [/\bworkflow\b/gi, '工作流'],
    [/\bteam\b/gi, '团队'],
    [/\bhigh\b/gi, '高'],
    [/\bmedium\b/gi, '中'],
    [/\blow\b/gi, '低'],
    [/\brevise\b/gi, '需修改'],
    [/\bblocked\b/gi, '阻断'],
    [/\bpass\b/gi, '通过'],
    [/\bfailed\b/gi, '失败'],
    [/\bskipped\b/gi, '已跳过'],
    [/\bpending\b/gi, '待执行'],
    [/\bmock\b/gi, '模拟'],
    [/\bclaimed\b/gi, '执行中'],
    [/\bdone\b/gi, '已完成'],
  ];

  /** 只翻译枚举词；文件名、id、路径、代码原样保留。 */
  function proseZh(text) {
    let out = String(text ?? '');
    for (const [pattern, replacement] of PROSE_ENUM) out = out.replace(pattern, replacement);
    return out;
  }

  function platformZh(value) {
    if (value === null || value === undefined || value === '') return '—';
    return PLATFORM_LABELS[String(value)] || String(value);
  }

  function languageZh(value) {
    if (value === null || value === undefined || value === '') return '—';
    return LANGUAGE_LABELS[String(value)] || String(value);
  }

  const EXPECTED_FILES = [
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
  ];

  function zh(map, value, fallbackTitle = true) {
    if (value === null || value === undefined || value === '') return '—';
    const key = String(value);
    if (map[key]) return map[key];
    return fallbackTitle ? key : '—';
  }

  function rawTitle(map, value) {
    if (value === null || value === undefined || value === '') return '';
    return map[String(value)] ? `原始值：${value}` : '';
  }

  function isNum(value) {
    return value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value));
  }

  function numZh(value, suffix = '') {
    return isNum(value) ? `${Number(value)}${suffix}` : '—';
  }

  function cnyZh(value) {
    return isNum(value) ? `¥${Number(value).toFixed(2)}` : '—';
  }

  function textZh(value, fallback = '—') {
    return value === null || value === undefined || value === '' ? fallback : String(value);
  }

  /* ---------------------------------------------------------------- 状态 */

  const state = {
    runs: [],
    runsLoaded: false,
    runsError: null,
    currentId: null,
    view: null,
    viewError: null,
    loading: false,
    tab: 'overview',
    severity: 'all',
    proposalFilter: 'all',
    sceneFilter: 'all',
    shotStatus: 'all',
    health: null,
    healthError: false,
    lastRefresh: null,
    jobs: [],
    jobsError: null,
    jobsOpen: false,
    scriptMd: null,
    scriptJsonExists: false,
    scriptLoadedFor: null,
    scriptLoading: false,
    projectModalOpen: false,
    pendingRealJob: null,
    modalOpen: false,
    busy: false,
    pollTimer: null,
    listPollTimer: null,
    fallbackTried: false,
  };

  let viewToken = 0;
  let healthTick = 0;

  /* ---------------------------------------------------------------- DOM 小工具 */

  const $ = (selector, root = document) => root.querySelector(selector);

  function append(parent, children) {
    for (const child of children.flat(Infinity)) {
      if (child === null || child === undefined || child === false) continue;
      parent.appendChild(child instanceof Node ? child : document.createTextNode(String(child)));
    }
    return parent;
  }

  function el(tag, props, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props || {})) {
      if (value === null || value === undefined || value === false) continue;
      if (key === 'class') node.className = value;
      else if (key === 'text') node.textContent = String(value);
      else if (key === 'dataset') Object.assign(node.dataset, value);
      else if (key === 'attrs') {
        for (const [attr, attrValue] of Object.entries(value)) {
          if (attrValue === null || attrValue === undefined || attrValue === false) continue;
          node.setAttribute(attr, attrValue === true ? '' : String(attrValue));
        }
      } else if (key === 'value' && 'value' in node) node.value = value;
      else if (key === 'checked' && 'checked' in node) node.checked = Boolean(value);
      else if (key === 'disabled') node.disabled = Boolean(value);
      else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2).toLowerCase(), value);
      else node.setAttribute(key, value === true ? '' : String(value));
    }
    return append(node, children);
  }

  function clear(node) {
    if (node) node.textContent = '';
    return node;
  }

  const pad2 = (n) => String(n).padStart(2, '0');

  function fmtClock(date = new Date()) {
    return `${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;
  }

  function fmtTime(value) {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return `${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
  }

  function fmtTimeFull(value) {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;
  }

  const TONE_CLASS = { ok: 'badge-ok', warn: 'badge-warn', err: 'badge-err', info: 'badge-info', muted: 'badge-muted' };

  function badge(text, tone = 'muted', title = '') {
    const node = el('span', { class: `badge ${TONE_CLASS[tone] || TONE_CLASS.muted}`.trim(), text });
    if (title) node.title = title;
    return node;
  }

  function statusTone(value) {
    if (value === null || value === undefined) return 'muted';
    const key = String(value);
    if (['pass', 'done', 'ok', 'ready', 'approved', 'applied'].includes(key)) return 'ok';
    if (['revise', 'pending', 'proposed', 'mock', 'claimed', 'blocked', 'high', 'medium'].includes(key)) return 'warn';
    if (['failed', 'fail', 'rejected'].includes(key)) return 'err';
    if (['skipped', 'running', 'low'].includes(key)) return 'muted';
    return 'muted';
  }

  /* ---------------------------------------------------------------- API */

  async function api(pathname, { method = 'GET', body = null } = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(pathname, {
        method,
        cache: 'no-store',
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
      let data = null;
      try {
        data = await response.json();
      } catch {
        data = null;
      }
      if (!response.ok) throw new Error((data && data.error) || `请求失败（状态码 ${response.status}）`);
      if (data && data.ok === false) throw new Error(data.error || '接口返回异常');
      return data ?? {};
    } finally {
      clearTimeout(timer);
    }
  }

  /* ---------------------------------------------------------------- toast / 复制 */

  function toast(message, tone = 'info', ms = 4200) {
    const box = $('#toast-container');
    if (!box) return;
    const node = el('div', { class: `toast toast-${tone}`, attrs: { role: 'status' } });
    node.appendChild(el('span', { class: 'toast-dot', attrs: { 'aria-hidden': 'true' } }));
    node.appendChild(el('div', { class: 'toast-msg', text: message }));
    box.appendChild(node);
    while (box.children.length > 4) box.removeChild(box.firstElementChild);
    requestAnimationFrame(() => node.classList.add('toast-in'));
    setTimeout(() => {
      node.classList.add('toast-out');
      setTimeout(() => node.remove(), 280);
    }, ms);
  }

  async function copyText(text, successMessage = '已复制到剪贴板') {
    try {
      await navigator.clipboard.writeText(text);
      toast(successMessage, 'ok');
      return true;
    } catch {
      try {
        const area = el('textarea', { class: 'copy-fallback' });
        area.value = text;
        document.body.appendChild(area);
        area.select();
        document.execCommand('copy');
        area.remove();
        toast(successMessage, 'ok');
        return true;
      } catch {
        toast('复制失败，请手动选中文本复制', 'err');
        return false;
      }
    }
  }

  /* ---------------------------------------------------------------- 批次只读/路径 */

  function isReadonly() {
    const view = state.view;
    if (!view) return false;
    return view.readonly === true || view.source === 'examples';
  }

  function fileUrl(relPath) {
    if (!state.currentId) return '#';
    const encoded = String(relPath).split('/').map((segment) => encodeURIComponent(segment)).join('/');
    return `/files/${encodeURIComponent(state.currentId)}/${encoded}`;
  }

  function assetRoot() {
    return (state.view && state.view.server && state.view.server.asset_root) || '.';
  }

  function actionsCommand(rest) {
    if (isReadonly()) return '';
    const root = String(assetRoot()).replace(/\//g, '\\');
    return `node "${root}\\scripts\\actions.mjs" ${rest}`;
  }

  function batchDirName() {
    return state.currentId || '';
  }

  function batchNo() {
    if (!state.view) return state.currentId || '—';
    return textZh(state.view.run_id || state.view.id);
  }

  function isEditingField() {
    const active = document.activeElement;
    if (!active) return false;
    if (!['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName)) return false;
    return Boolean(active.closest('#tab-content') || active.closest('#modal-backdrop'));
  }

  function readUrl() {
    const params = new URLSearchParams(location.search);
    return { run: params.get('run'), tab: params.get('tab') };
  }

  function writeUrl() {
    if (!state.currentId) return;
    const url = new URL(location.href);
    url.searchParams.set('run', state.currentId);
    url.searchParams.set('tab', state.tab);
    try {
      history.replaceState(null, '', url);
    } catch {
      /* 忽略 */
    }
  }

  function updateTitle() {
    const view = state.view;
    if (!view) {
      document.title = APP_NAME;
      return;
    }
    const batchName = view.title ? String(view.title) : String(view.id || '');
    document.title = batchName ? `${APP_NAME} · ${batchName}` : APP_NAME;
  }

  /* ---------------------------------------------------------------- 数据加载 */

  async function refreshRuns({ silent = false, preferredRun = null } = {}) {
    try {
      const data = await api('/api/runs');
      state.runs = Array.isArray(data.runs) ? data.runs : [];
      state.runsLoaded = true;
      state.runsError = null;
      renderRunSelect();
      renderRunList();
      const available = new Set(state.runs.map((run) => run.id));
      if (!state.currentId || !available.has(state.currentId)) {
        const wanted = [preferredRun, state.currentId, state.runs[0] && state.runs[0].id].find((id) => id && available.has(id));
        if (wanted) await selectRun(wanted, { initial: true });
        else renderAll();
      } else {
        renderRunListHighlight();
      }
    } catch (error) {
      state.runsError = error.message;
      state.runsLoaded = true;
      renderRunList();
      renderFooter();
      if (!state.currentId) renderNoRun();
      if (!silent) toast(`读取批次列表失败：${error.message}`, 'err');
    }
  }

  async function selectRun(runId, { initial = false } = {}) {
    if (!runId) return;
    state.currentId = runId;
    state.view = null;
    state.viewError = null;
    state.sceneFilter = 'all';
    state.shotStatus = 'all';
    state.severity = 'all';
    state.proposalFilter = 'all';
    const select = $('#run-select');
    if (select) select.value = runId;
    renderRunListHighlight();
    writeUrl();
    await loadView({ initial });
  }

  async function loadView({ initial = false, silent = false } = {}) {
    if (!state.currentId) {
      renderAll();
      return;
    }
    const token = ++viewToken;
    state.loading = true;
    try {
      const data = await api(`/api/runs/${encodeURIComponent(state.currentId)}`);
      if (token !== viewToken) return;
      state.view = data;
      state.viewError = null;
      state.lastRefresh = new Date();
      state.fallbackTried = false;
      renderAll({ skipContent: isEditingField() });
      loadJobsForRun({ silent: true });
    } catch (error) {
      if (token !== viewToken) return;
      state.viewError = error.message;
      if (!silent && !initial) toast(`刷新失败：${error.message}`, 'err');
      if (initial && !state.fallbackTried) {
        const fallback = state.runs.find((run) => run.id !== state.currentId);
        state.fallbackTried = true;
        if (fallback) {
          toast(`批次 ${state.currentId} 读取失败，已切到 ${fallback.id}`, 'warn');
          await selectRun(fallback.id, { initial: true });
          return;
        }
      }
      renderAll({ skipContent: isEditingField() });
    } finally {
      if (token === viewToken) state.loading = false;
    }
  }

  async function loadHealth() {
    try {
      state.health = await api('/api/health');
      state.healthError = false;
    } catch {
      state.healthError = true;
    }
    renderFooter();
  }

  async function pollTick() {
    if (document.hidden) return;
    healthTick += 1;
    await loadView({ silent: true });
    if (healthTick % 2 === 1) await loadHealth();
  }

  async function refreshAfterWrite() {
    await loadView({ silent: true });
    await refreshRuns({ silent: true });
    await loadHealth();
  }

  /* ---------------------------------------------------------------- 渲染：顶栏 */

  function renderRunSelect() {
    const select = $('#run-select');
    if (!select) return;
    clear(select);
    if (state.runs.length === 0) {
      select.appendChild(el('option', { value: '', text: state.runsLoaded ? '（没有可用批次）' : '读取中…', disabled: true }));
      select.value = '';
      return;
    }
    for (const run of state.runs) {
      const pending = isNum(run.workbench && run.workbench.pending) ? Number(run.workbench.pending) : null;
      const pendingText = pending !== null && pending > 0 ? `（${pending} 个待执行任务）` : '';
      const sourceText = SOURCE_LABEL[run.source] || '';
      select.appendChild(el('option', { value: run.id, text: `${textZh(run.title, run.id)} · ${run.id}${pendingText}${sourceText ? ` · ${sourceText}` : ''}` }));
    }
    select.value = state.currentId && state.runs.some((run) => run.id === state.currentId) ? state.currentId : state.runs[0].id;
  }

  function metricItem(label, value, title = '') {
    const node = el('div', { class: 'metric' }, el('span', { class: 'metric-label', text: label }), el('span', { class: 'metric-value', text: value }));
    if (title) node.title = title;
    return node;
  }

  function renderTopbar() {
    const view = state.view;
    const badges = clear($('#topbar-badges'));
    const metrics = clear($('#topbar-metrics'));
    if (!view) {
      badges.appendChild(badge('读取中…', 'muted'));
      return;
    }
    const gates = (view.run && view.run.gate) || (view.summary && view.summary.gate) || {};
    const verdict = (view.review && view.review.verdict) || gates.G4_review || (view.summary && view.summary.verdict) || null;
    const ok = view.summary && typeof view.summary.ok === 'boolean' ? view.summary.ok : verdict === 'pass';
    const dryRun = view.brief && typeof view.brief.dry_run === 'boolean' ? view.brief.dry_run : (view.run && typeof view.run.dry_run === 'boolean' ? view.run.dry_run : null);
    const highIssues = view.review && Array.isArray(view.review.issues) ? view.review.issues.filter((issue) => issue && issue.severity === 'high').length : null;
    const readonly = isReadonly();

    badges.appendChild(badge(`自检结论：${zh(VERDICT, verdict)}`, statusTone(verdict), rawTitle(VERDICT, verdict)));
    badges.appendChild(badge(ok ? '总结论：通过' : '总结论：未通过', ok ? 'ok' : 'warn'));
    if (typeof dryRun === 'boolean') badges.appendChild(badge(dryRun ? '试运行：是（未真实出片）' : '试运行：否', dryRun ? 'info' : 'warn', 'dry_run'));
    badges.appendChild(badge(`数据来源：${SOURCE_LABEL[view.source] || '未知'}`, readonly ? 'warn' : 'ok'));
    if (isNum(highIssues) && highIssues > 0) badges.appendChild(badge(`高危问题 ${highIssues} 条`, 'err'));

    const brief = view.brief || {};
    const budget = (view.run && view.run.budget) || (view.summary && view.summary.budget) || {};
    const shots = view.shots && Array.isArray(view.shots.list) ? view.shots.list.length : null;
    metrics.appendChild(metricItem('时长', numZh(brief.duration_sec, 's')));
    metrics.appendChild(metricItem('镜头', numZh(shots)));
    metrics.appendChild(metricItem('预算', `${cnyZh(budget.spent_cny)} / ${cnyZh(budget.cap_cny)}`));
    metrics.appendChild(metricItem('读取时间', state.lastRefresh ? fmtClock(state.lastRefresh) : '—'));
    renderOpsBar();

    const refresh = $('#refresh-time');
    if (refresh) refresh.textContent = state.lastRefresh ? `上次读取 ${fmtClock(state.lastRefresh)}` : '—';
  }

  /* ---------------------------------------------------------------- 渲染：左栏 */

  function runTone(run) {
    if (run.ok) return 'ok';
    const verdict = run.verdict || (run.gate && run.gate.G4_review);
    if (verdict === 'revise') return 'warn';
    if (verdict === 'fail') return 'err';
    return 'muted';
  }

  function renderRunList() {
    const list = clear($('#run-list'));
    const empty = $('#run-list-empty');
    const count = $('#run-count');
    if (count) count.textContent = state.runs.length > 0 ? `${state.runs.length} 个` : '';
    if (empty) empty.classList.toggle('hidden', state.runs.length > 0);

    for (const run of state.runs) {
      const pending = isNum(run.workbench && run.workbench.pending) ? Number(run.workbench.pending) : null;
      const claimed = isNum(run.workbench && run.workbench.claimed) ? Number(run.workbench.claimed) : null;
      const readonly = run.readonly === true || run.source === 'examples';
      const item = el('li', {
        class: `run-item${run.id === state.currentId ? ' active' : ''}${readonly ? ' run-item-readonly' : ''}`,
        dataset: { runId: run.id },
        attrs: { title: `${textZh(run.title, run.id)}\n${textZh(run.rel_dir, '')}`, tabindex: '0', role: 'button' },
      },
        el('span', { class: `run-dot dot-${runTone(run)}`, attrs: { 'aria-hidden': 'true' } }),
        el('div', { class: 'run-item-main' },
          el('div', { class: 'run-item-title', text: textZh(run.title, run.id) }),
          el('div', { class: 'run-item-meta' },
            el('span', { text: run.id }),
            el('span', { text: '·' }),
            el('span', { text: run.shots === null || run.shots === undefined ? '镜头 —' : `镜头 ${run.shots}` }),
            el('span', { text: '·' }),
            el('span', { text: run.duration_sec === null || run.duration_sec === undefined ? '时长 —' : `${run.duration_sec}s` }),
          ),
        ),
        el('div', { class: 'run-item-side' },
          readonly ? badge('只读', 'muted') : null,
          pending !== null && pending > 0 ? badge(`${pending} 待执行`, 'warn', 'pending') : null,
          claimed !== null && claimed > 0 ? badge(`${claimed} 执行中`, 'info', 'claimed') : null,
        ),
      );
      list.appendChild(item);
    }

    if (state.runs.length === 0 && state.runsLoaded && state.runsError) {
      list.appendChild(el('li', { class: 'run-item run-item-error', text: `读取失败：${state.runsError}` }));
    }
  }

  function renderRunListHighlight() {
    for (const item of document.querySelectorAll('#run-list .run-item')) {
      item.classList.toggle('active', item.dataset.runId === state.currentId);
    }
  }

  function currentStages() {
    const view = state.view;
    if (!view) return [];
    const stages = (view.run && Array.isArray(view.run.stages) && view.run.stages) || (view.summary && Array.isArray(view.summary.stages) && view.summary.stages) || [];
    return stages.filter((stage) => stage && typeof stage.id === 'string');
  }

  function currentGates() {
    const view = state.view;
    if (!view) return [];
    const gate = (view.run && typeof view.run.gate === 'object' && view.run.gate) || (view.summary && typeof view.summary.gate === 'object' && view.summary.gate) || {};
    const stageOrder = new Map(currentStages().map((stage, index) => [stage.id, index]));
    return Object.keys(gate)
      .map((key, index) => ({ key, index, value: gate[key] }))
      .sort((a, b) => (stageOrder.has(a.key) ? stageOrder.get(a.key) : 1000 + a.index) - (stageOrder.has(b.key) ? stageOrder.get(b.key) : 1000 + b.index));
  }

  function stepActionButton(stage, status) {
    const kind = STAGE_KIND[stage.id];
    if (!kind) return el('span', { class: 'step-action', attrs: { title: '该阶段无对应任务' }, text: '—' });
    if (status === 'running') return el('button', { class: 'step-action', attrs: { type: 'button', disabled: true }, text: '⏸ 进行中' });
    if (findRunningJob()) return el('button', { class: 'step-action', attrs: { type: 'button', disabled: true }, text: '… 任务中' });
    const label = status === 'pending' ? '▶ 开始' : '↻ 重跑';
    return el('button', {
      class: 'step-action',
      attrs: { type: 'button', disabled: isReadonly() },
      text: label,
      onclick: () => startJob(kind, '阶段 ' + (STAGE_LABELS[stage.id] || stage.id) + ' 手动执行'),
    });
  }

  function renderStepper() {
    const list = clear($('#stage-stepper'));
    const stages = currentStages();
    if (stages.length === 0) {
      list.appendChild(el('li', { class: 'step step-pending', text: '暂无阶段数据（run.json 缺失）' }));
    } else {
      for (const stage of stages) {
        const status = String(stage.status || 'pending');
        list.appendChild(
          el('li', { class: `step step-${status}`, dataset: { stage: String(stage.id) }, attrs: { title: textZh(stage.detail, '') } },
            el('span', { class: 'step-dot', attrs: { 'aria-hidden': 'true' } }),
            el('span', { class: 'step-label', text: STAGE_LABELS[stage.id] || stage.id }),
            el('span', { class: 'step-status', text: zh(STAGE_STATUS, status) }),
            stepActionButton(stage, status),
          ),
        );
      }
    }
    renderGateList();
  }

  function renderGateList() {
    const box = clear($('#gate-list'));
    if (!state.view) return;
    const gates = currentGates();
    if (gates.length === 0) {
      box.appendChild(el('div', { class: 'muted small', text: '暂无门禁记录（run.json 未写入）' }));
      return;
    }
    for (const gate of gates) {
      box.appendChild(
        el('div', { class: 'gate-row', dataset: { gate: gate.key }, attrs: { title: `原始值：${gate.value}` } },
          el('span', { class: 'gate-label', text: GATE_LABELS[gate.key] || gate.key }),
          badge(zh(GATE_VALUE, gate.value), statusTone(gate.value)),
        ),
      );
    }
  }

  function renderQueueMini() {
    const box = clear($('#queue-mini'));
    const view = state.view;
    if (!view) {
      box.appendChild(el('div', { class: 'muted small', text: '等待批次数据…' }));
      return;
    }
    if (isReadonly()) {
      box.appendChild(el('div', { class: 'queue-empty muted small', text: '示例批次只读：不提供任务队列与写操作。' }));
      return;
    }
    const actions = (view.workbench && view.workbench.queue && Array.isArray(view.workbench.queue.actions)) ? view.workbench.queue.actions : [];
    const proposals = (view.workbench && view.workbench.proposals && Array.isArray(view.workbench.proposals.items)) ? view.workbench.proposals.items : [];
    const counts = {
      pending: actions.filter((action) => action.status === 'pending').length,
      claimed: actions.filter((action) => action.status === 'claimed').length,
      done: actions.filter((action) => action.status === 'done').length,
      proposed: proposals.filter((item) => item.status === 'proposed').length,
    };

    box.appendChild(el('div', { class: 'queue-counts' },
      el('div', { class: 'queue-count queue-count-warn' }, el('b', { text: String(counts.pending) }), el('span', { text: '待执行' })),
      el('div', { class: 'queue-count queue-count-info' }, el('b', { text: String(counts.claimed) }), el('span', { text: '执行中' })),
      el('div', { class: 'queue-count queue-count-ok' }, el('b', { text: String(counts.done) }), el('span', { text: '已完成' })),
    ));
    box.appendChild(el('div', { class: 'queue-proposals' },
      el('span', { class: 'muted small', text: '待复核优化建议' }),
      badge(String(counts.proposed), counts.proposed > 0 ? 'warn' : 'muted'),
      el('button', { class: 'link-btn', attrs: { type: 'button' }, text: '去处理 →', onclick: () => switchTab('proposals') }),
    ));

    const active = actions.filter((action) => action.status === 'pending' || action.status === 'claimed').slice(0, 3);
    if (active.length === 0) {
      box.appendChild(el('div', { class: 'queue-empty muted small', text: '队列为空。可在分镜卡「提建议」或自检页「让 AI 检查本轮」。' }));
      return;
    }
    const list = el('ul', { class: 'queue-list' });
    for (const action of active) {
      list.appendChild(el('li', { class: 'queue-item', attrs: { title: textZh(action.message, '') }, onclick: () => switchTab('log') },
        el('span', { class: `queue-dot dot-${action.status === 'claimed' ? 'info' : 'warn'}`, attrs: { 'aria-hidden': 'true' } }),
        el('span', { class: 'queue-text', text: `${zh(ACTION_KIND, action.kind)} · ${targetZh(action.target)}` }),
      ));
    }
    box.appendChild(list);
  }

  function targetZh(target) {
    if (!target || typeof target !== 'object') return '整个批次';
    if (target.shot_id) return `镜头 ${target.shot_id}`;
    if (target.scene_id) return `场景 ${target.scene_id}`;
    if (target.stage) return `阶段 ${STAGE_LABELS[target.stage] || target.stage}`;
    return '整个批次';
  }

  /* ---------------------------------------------------------------- 渲染：底部/Tab 状态 */

  function renderFooter() {
    const health = $('#footer-health');
    const dot = $('#footer-conn');
    const poll = $('#footer-poll');
    if (state.healthError) {
      if (health) health.textContent = '服务连接失败 · 正在重试（请确认 node 服务仍在运行）';
      if (dot) {
        dot.className = 'conn-dot conn-off';
        dot.title = '轮询失败';
      }
    } else if (state.health) {
      const h = state.health;
      if (health) {
        health.textContent = `服务版本 ${h.version} · 批次 ${isNum(h.runs) ? h.runs : '—'} 个 · 根目录 ${textZh(h.root)} · 最后事件 ${fmtTime(h.last_event_at)}`;
        health.title = '';
      }
      if (dot) {
        dot.className = 'conn-dot conn-on';
        dot.title = '轮询正常';
      }
    } else {
      if (health) health.textContent = '连接中…';
      if (dot) dot.className = 'conn-dot';
    }
    if (poll) poll.textContent = `轮询 ${POLL_MS / 1000}s`;
  }

  function renderTabs() {
    for (const button of document.querySelectorAll('#tabs .tab-btn')) {
      const active = button.dataset.tab === state.tab;
      button.classList.toggle('active', active);
      button.setAttribute('aria-selected', active ? 'true' : 'false');
    }
    const source = $('#view-source');
    if (source && state.view) {
      source.textContent = `数据来源：${SOURCE_LABEL[state.view.source] || '未知'} · ${textZh(state.view.rel_dir, '')}`;
    }
  }

  function renderAll({ skipContent = false } = {}) {
    renderTopbar();
    renderRunList();
    renderRunListHighlight();
    renderStepper();
    renderQueueMini();
    renderTabs();
    renderFooter();
    renderJobsDrawer();
    if (!skipContent) renderContent();
    updateTitle();
  }

  /* ---------------------------------------------------------------- 渲染：内容路由 */

  function renderContent() {
    const box = $('#tab-content');
    if (!box) return;
    clear(box);
    if (!state.currentId) {
      box.appendChild(renderNoRun());
      return;
    }
    if (state.viewError && !state.view) {
      box.appendChild(errorCard('读取批次失败', state.viewError, () => loadView({ initial: true })));
      return;
    }
    if (!state.view) {
      box.appendChild(el('div', { class: 'loading-card', text: '正在读取批次工件…' }));
      return;
    }
    if (isReadonly()) box.appendChild(readonlyBanner());
    const renderers = {
      overview: renderOverview,
      script: renderScript,
      bible: renderBible,
      shots: renderShots,
      segments: renderSegments,
      review: renderReview,
      proposals: renderProposals,
      publish: renderPublish,
      log: renderLog,
    };
    try {
      box.appendChild((renderers[state.tab] || renderOverview)());
    } catch (error) {
      box.appendChild(errorCard('页面渲染失败', error && error.message ? error.message : String(error)));
    }
  }

  function readonlyBanner() {
    return el('div', { class: 'readonly-banner' },
      badge('示例批次', 'warn'),
      el('span', { text: '只读：示例数据仅用于查看，提建议 / AI 检查 / 通过驳回 / 复制指令等写操作已禁用。' }),
    );
  }

  function renderNoRun() {
    return el('div', { class: 'empty empty-lg' },
      el('div', { class: 'empty-icon', text: '🎬' }),
      el('h2', { class: 'empty-title', text: '还没有可用批次' }),
      el('p', { class: 'empty-hint', text: `${APP_SHORT}默认只扫描 <项目根>/runs/*，以 run.json 存在性识别批次。先用脚手架生成一个真实批次：` }),
      el('pre', { class: 'empty-code', text: 'node scripts/scaffold-run.mjs --brief briefs/demo-001.brief.json --out runs/<批次目录>\nnode scripts/workbench.mjs --root <项目根> --port 7777' }),
      el('p', { class: 'empty-hint muted', text: '如需查看只读示例批次，请启动时加 --include-examples（示例批次不可写入）。' }),
    );
  }

  function errorCard(title, message, retry) {
    return el('div', { class: 'empty empty-lg' },
      el('div', { class: 'empty-icon', text: '⚠️' }),
      el('h2', { class: 'empty-title', text: title }),
      el('p', { class: 'empty-hint', text: message || '未知错误' }),
      el('div', { class: 'empty-actions' },
        el('button', { class: 'primary-btn', attrs: { type: 'button' }, text: '重试', onclick: retry || (() => loadView({ initial: true })) }),
        el('button', { class: 'ghost-btn', attrs: { type: 'button' }, text: '刷新批次列表', onclick: () => refreshRuns() }),
      ),
    );
  }

  /* ---------------------------------------------------------------- 公共块 */

  function panel(title, { tools = [], className = '' } = {}, ...body) {
    const head = el('header', { class: 'panel-head' }, el('h3', { class: 'panel-title', text: title }));
    if (tools.length > 0) head.appendChild(el('div', { class: 'panel-tools' }, tools));
    return el('section', { class: `panel ${className}`.trim() }, head, el('div', { class: 'panel-body' }, body));
  }

  function kvRows(rows) {
    const dl = el('dl', { class: 'kv' });
    for (const row of rows) {
      if (!row) continue;
      const value = row[1];
      const rowNode = el('div', { class: 'kv-row' },
        el('dt', { class: 'kv-k', text: row[0] }),
        el('dd', { class: 'kv-v', text: value === null || value === undefined || value === '' ? '—' : String(value) }),
      );
      if (row[2]) rowNode.title = String(row[2]);
      dl.appendChild(rowNode);
    }
    return dl;
  }

  function dataTable(headers, rows, { className = '' } = {}) {
    const wrap = el('div', { class: 'table-wrap' });
    const table = el('table', { class: `table ${className}`.trim() });
    table.appendChild(el('thead', {}, el('tr', {}, headers.map((header) => el('th', { text: header })))));
    const tbody = el('tbody');
    for (const row of rows) tbody.appendChild(el('tr', {}, row.map((cell) => el('td', {}, cell instanceof Node ? cell : String(cell ?? '—')))));
    table.appendChild(tbody);
    wrap.appendChild(table);
    return wrap;
  }

  function chips(options, activeValue, onPick, counts = null) {
    const row = el('div', { class: 'chips', attrs: { role: 'group' } });
    for (const option of options) {
      const isActive = option.value === activeValue;
      const count = counts ? counts[option.value] : undefined;
      const label = count === undefined || count === null ? option.label : `${option.label} ${count}`;
      row.appendChild(el('button', { class: `chip${isActive ? ' active' : ''}`, attrs: { type: 'button' }, dataset: { value: option.value }, text: label, onclick: () => onPick(option.value) }));
    }
    return row;
  }

  function emptyState(title, hint, actions = []) {
    return el('div', { class: 'empty' },
      el('div', { class: 'empty-icon', text: '∅' }),
      el('h3', { class: 'empty-title', text: title }),
      el('p', { class: 'empty-hint', text: hint }),
      actions.length > 0 ? el('div', { class: 'empty-actions' }, actions) : null,
    );
  }

  function fileExistsSet() {
    return new Set(((state.view && state.view.files) || []).map((file) => file.path));
  }

  function fileLink(rel, label) {
    if (!fileExistsSet().has(rel)) return el('span', { class: 'file-missing', text: `${label}（缺失）` });
    return el('a', { class: 'link-btn', href: fileUrl(rel), target: '_blank', rel: 'noopener', text: label });
  }

  /* ---------------------------------------------------------------- Tab：概览 */

  function renderOverview() {
    const view = state.view;
    const brief = view.brief || {};
    const script = view.script || {};
    const run = view.run || {};
    const summary = view.summary || {};
    const merged = (view.shots && view.shots.merged) || null;
    const wrap = el('div', { class: 'tab-body' });

    wrap.appendChild(heroCard(brief, run, summary, merged));

    const grid = el('div', { class: 'card-grid two' });
    grid.appendChild(panel('输入需求', {}, kvRows([
      ['标题', brief.title],
      ['批次号', brief.runId || view.run_id],
      ['选题', brief.topic],
      ['画幅 / 平台', brief.aspect || brief.platform ? `${textZh(brief.aspect)} / ${platformZh(brief.platform)}` : '—', brief.platform ? `原始值：${brief.platform}` : ''],
      ['语言 / 受众', brief.language || brief.audience ? `${languageZh(brief.language)} / ${textZh(brief.audience)}` : '—', brief.language ? `原始值：${brief.language}` : ''],
      ['目标时长', isNum(brief.duration_sec) ? `${brief.duration_sec}s` : '—'],
      ['预算', cnyZh(brief.budget_cny)],
      ['试运行', typeof brief.dry_run === 'boolean' ? (brief.dry_run ? '是（未真实出片）' : '否') : '—'],
      ['风格', brief.style],
      ['一句话灵感', brief.logline_hint],
    ])));
    grid.appendChild(panel('剧本概要', {}, [
      el('p', { class: 'logline', text: textZh(script.logline, '（剧本尚未产出）') }),
      script.synopsis ? el('p', { class: 'synopsis', text: script.synopsis }) : null,
      el('div', { class: 'chips' },
        script.genre ? badge(script.genre, 'info') : null,
        script.tone ? badge(script.tone, 'muted') : null,
        run.mode ? badge(`编排：${zh(MODE_LABELS, run.mode)}`, 'muted', `原始值：${run.mode}`) : null,
        merged ? badge(`${numZh(merged.scene_count)} 场 / ${numZh(merged.shot_count)} 镜`, 'muted') : null,
      ),
      el('div', { class: 'panel-links' },
        fileLink('10-script.json', '10-script.json'),
        fileLink('10-script.md', '10-script.md'),
        fileLink('20-shots.json', '20-shots.json'),
      ),
    ]));
    wrap.appendChild(grid);

    const characters = Array.isArray(script.characters) ? script.characters : [];
    wrap.appendChild(panel(`人物（${characters.length}）`, {},
      characters.length > 0
        ? el('div', { class: 'char-grid' }, characters.map((character) => el('article', { class: 'char-card' },
          el('h4', { class: 'char-name', text: textZh(character.name, '未命名') }),
          kvRows([['想要', character.want], ['需要', character.need], ['转变', character.arc]]),
        )))
        : emptyState('还没有人物', '10-script.json 缺失或 characters 为空。'),
    ));

    wrap.appendChild(renderScenesPanel(script.scenes));

    const bottom = el('div', { class: 'card-grid two' });
    bottom.appendChild(renderBudgetPanel(run, summary, brief, view.manifest));
    bottom.appendChild(renderStagePanel(run, summary));
    wrap.appendChild(bottom);

    wrap.appendChild(renderArtifactsPanel());
    wrap.appendChild(renderSummaryPanel(summary));
    return wrap;
  }

  function heroCard(brief, run, summary, merged) {
    const readonly = isReadonly();
    const verdict = (state.view.review && state.view.review.verdict) || (run.gate && run.gate.G4_review) || summary.verdict || null;
    const ok = typeof summary.ok === 'boolean' ? summary.ok : verdict === 'pass';
    const shotCount = merged && isNum(merged.shot_count) ? merged.shot_count : null;
    const sceneCount = merged && isNum(merged.scene_count) ? merged.scene_count : null;
    const duration = isNum(brief.duration_sec) ? brief.duration_sec : (merged && merged.total_duration_sec);
    const actions = el('div', { class: 'hero-actions' },
      readonly
        ? badge('示例批次 · 只读', 'warn')
        : el('button', { class: 'primary-btn', attrs: { type: 'button' }, text: '给智能体提建议', onclick: () => openSuggestion({ scope: 'run' }) }),
      el('button', { class: 'ghost-btn', attrs: { type: 'button' }, text: '重新读取', onclick: () => { loadView(); refreshRuns({ silent: true }); toast('正在刷新…', 'info', 1500); } }),
    );
    return el('section', { class: 'hero' },
      el('div', { class: 'hero-main' },
        el('div', { class: 'hero-kicker', text: `${SOURCE_LABEL[state.view.source] || '未知来源'} · ${textZh(state.view.rel_dir, '')}` }),
        el('h1', { class: 'hero-title', text: textZh(brief.title, textZh(state.view.title, state.view.id)) }),
        el('div', { class: 'hero-badges' },
          badge(`自检结论：${zh(VERDICT, verdict)}`, statusTone(verdict), rawTitle(VERDICT, verdict)),
          badge(ok ? '总结论：通过' : '总结论：未通过', ok ? 'ok' : 'warn'),
          typeof brief.dry_run === 'boolean' ? badge(brief.dry_run ? '试运行：是（未真实出片）' : '试运行：否', brief.dry_run ? 'info' : 'warn', 'dry_run') : null,
          badge(`${isNum(duration) ? `${duration}s` : '时长 —'} · ${numZh(sceneCount)} 场 / ${numZh(shotCount)} 镜`, 'muted'),
        ),
        el('div', { class: 'hero-meta' },
          el('span', { text: `批次号 ${batchNo()}` }),
          el('span', { text: '·' }),
          el('span', { text: `更新 ${textZh(state.view.updated_at)}` }),
          el('span', { text: '·' }),
          el('span', { text: `${Array.isArray(state.view.files) ? state.view.files.length : '—'} 个文件` }),
        ),
      ),
      actions,
    );
  }

  function renderScenesPanel(scenes) {
    const list = Array.isArray(scenes) ? scenes : [];
    if (list.length === 0) return panel('场次', {}, emptyState('还没有场次', '10-script.json 缺失或 scenes 为空。'));
    return panel(`场次（${list.length}）`, { className: 'panel-wide' },
      dataTable(['序号', '场次', '地点', '时间', '目标', '冲突', '价值转变', '预估时长', '节拍'],
        list.map((scene, index) => [
          String(index + 1),
          textZh(scene.scene_id),
          textZh(scene.location),
          textZh(scene.time),
          textZh(scene.goal),
          textZh(scene.conflict),
          textZh(scene.value_shift),
          isNum(scene.est_sec) ? `${scene.est_sec}s` : '—',
          Array.isArray(scene.beats) ? scene.beats.join(' / ') : '—',
        ]),
        { className: 'table-scenes' }),
    );
  }

  function renderBudgetPanel(run, summary, brief, manifest) {
    const budget = (run && run.budget) || (summary && summary.budget) || {};
    const cap = isNum(budget.cap_cny) ? Number(budget.cap_cny) : null;
    const spent = isNum(budget.spent_cny) ? Number(budget.spent_cny) : null;
    const est = isNum(budget.est_cny) ? Number(budget.est_cny) : null;
    const base = spent !== null ? spent : est;
    const ratio = cap !== null && cap > 0 && base !== null ? Math.min(100, Math.round((base / cap) * 100)) : null;
    const stopLine = cap !== null ? cap * 0.8 : null;
    const over = base !== null && stopLine !== null && base > stopLine;
    const bar = ratio === null
      ? el('div', { class: 'budget-bar budget-bar-empty' }, el('div', { class: 'muted small', text: '预算数据缺失，无法估算占用比例' }))
      : el('div', { class: 'budget-bar' },
        el('div', { class: 'budget-fill' + (ratio >= 80 ? ' is-hot' : ''), attrs: { style: `width:${ratio}%` } }),
        el('div', { class: 'budget-stop', attrs: { style: 'left:80%', title: '80% 熔断线' } }),
      );
    return panel('预算与成本', {}, [
      el('div', { class: 'budget-line' },
        el('div', { class: 'budget-line-main' },
          el('span', { class: 'budget-big', text: cnyZh(spent) }),
          el('span', { class: 'muted', text: ` / 预算上限 ${cnyZh(cap)}` }),
        ),
        stopLine === null ? badge('熔断线 —', 'muted') : badge(over ? `已超熔断线 ${cnyZh(stopLine)}` : `熔断线 ${cnyZh(stopLine)}`, over ? 'warn' : 'ok'),
      ),
      bar,
      kvRows([
        ['实际消耗', cnyZh(spent)],
        ['预估成本', cnyZh(est)],
        ['试运行', typeof brief.dry_run === 'boolean' ? (brief.dry_run ? '是（不真实扣费）' : '否') : '—'],
        ['素材成本', manifest ? cnyZh(manifest.total_cost_cny) : '—'],
      ]),
      el('p', { class: 'hint', text: '规则：预估或实际消耗超过预算 80% 时停止新生成；试运行只告警不熔断。' }),
    ]);
  }

  function renderStagePanel(run, summary) {
    const stages = currentStages();
    return panel('阶段与门禁', {}, stages.length === 0
      ? emptyState('还没有阶段记录', 'run.json 缺失或 stages 为空。')
      : [
        el('div', { class: 'stage-detail' }, stages.map((stage) => el('div', { class: 'stage-detail-row', attrs: { title: textZh(stage.detail, '') } },
          el('span', { class: `step-dot dot-${statusTone(stage.status) === 'ok' ? 'ok' : statusTone(stage.status) === 'err' ? 'err' : statusTone(stage.status) === 'warn' ? 'warn' : 'muted'}`, attrs: { 'aria-hidden': 'true' } }),
          el('span', { class: 'stage-detail-name', text: STAGE_LABELS[stage.id] || stage.id }),
          badge(zh(STAGE_STATUS, stage.status), statusTone(stage.status)),
          el('span', { class: 'stage-detail-note muted', text: textZh(stage.artifact, '') }),
        ))),
        el('div', { class: 'gate-table' }, currentGates().map((gate) => el('div', { class: 'gate-table-row', attrs: { title: `原始值：${gate.value}` } },
          el('span', { text: GATE_LABELS[gate.key] || gate.key }),
          badge(zh(GATE_VALUE, gate.value), statusTone(gate.value)),
        ))),
      ]);
  }

  function renderArtifactsPanel() {
    const present = fileExistsSet();
    const rows = EXPECTED_FILES.map((rel) => {
      const exists = present.has(rel);
      return [rel, badge(exists ? '存在' : '缺失', exists ? 'ok' : 'err'), exists ? el('a', { class: 'link-btn', href: fileUrl(rel), target: '_blank', rel: 'noopener', text: '打开' }) : el('span', { class: 'muted', text: '—' })];
    });
    return panel('工件清单', {}, dataTable(['文件', '状态', '操作'], rows, { className: 'table-files' }));
  }

  function renderSummaryPanel(summary) {
    if (!summary || Object.keys(summary).length === 0) return el('div');
    const counts = summary.counts || {};
    const limits = Array.isArray(summary.known_limits) ? summary.known_limits : [];
    const okText = typeof summary.ok === 'boolean' ? (summary.ok ? '通过' : '未通过') : '—';
    return panel('终态摘要（99-summary.json）', {}, [
      el('div', { class: 'chips' },
        badge(`总结论：${okText}`, summary.ok === true ? 'ok' : summary.ok === false ? 'warn' : 'muted'),
        badge(`自检结论：${zh(VERDICT, summary.verdict)}`, statusTone(summary.verdict), rawTitle(VERDICT, summary.verdict)),
        badge(`场景 ${numZh(counts.scenes)}`, 'muted'),
        badge(`镜头 ${numZh(counts.shots)}`, 'muted'),
        badge(`失败镜头 ${numZh(counts.shots_failed)}`, isNum(counts.shots_failed) && counts.shots_failed > 0 ? 'err' : 'muted'),
      ),
      limits.length > 0
        ? el('details', { class: 'details' },
          el('summary', { text: `已知限制（${limits.length}）` }),
          el('ul', { class: 'bullets' }, limits.map((limit) => {
            const node = el('li', { text: proseZh(limit) });
            node.title = String(limit);
            return node;
          })),
        )
        : null,
    ]);
  }

  /* ---------------------------------------------------------------- Tab：分镜预览 */

  function shotList() {
    const view = state.view;
    return (view.shots && Array.isArray(view.shots.list)) ? view.shots.list : [];
  }

  function manifestMap() {
    const manifest = state.view.manifest;
    return new Map(((manifest && manifest.shots) || []).map((shot) => [shot.shot_id, shot]));
  }

  function renderShots() {
    const view = state.view;
    const shots = shotList();
    const byId = manifestMap();
    const videos = view.videos || {};
    const dryRun = Boolean(view.brief && view.brief.dry_run);
    const wrap = el('div', { class: 'tab-body' });

    const scenes = [...new Set(shots.map((shot) => shot.scene_id).filter(Boolean))].sort();
    const statuses = [...new Set(shots.map((shot) => (byId.get(shot.shot_id) || {}).status).filter(Boolean))];
    const sceneCounts = { all: shots.length };
    for (const scene of scenes) sceneCounts[scene] = shots.filter((shot) => shot.scene_id === scene).length;
    const statusCounts = { all: shots.length };
    for (const status of statuses) statusCounts[status] = shots.filter((shot) => (byId.get(shot.shot_id) || {}).status === status).length;

    const filtered = shots.filter((shot) => {
      const status = (byId.get(shot.shot_id) || {}).status;
      if (state.sceneFilter !== 'all' && shot.scene_id !== state.sceneFilter) return false;
      if (state.shotStatus !== 'all' && status !== state.shotStatus) return false;
      return true;
    });

    wrap.appendChild(el('div', { class: 'toolbar' },
      el('div', { class: 'toolbar-group' },
        el('span', { class: 'toolbar-label', text: '场景' }),
        chips([{ value: 'all', label: '全部' }, ...scenes.map((scene) => ({ value: scene, label: scene }))], state.sceneFilter, (value) => {
          state.sceneFilter = value;
          renderContent();
        }, sceneCounts),
      ),
      el('div', { class: 'toolbar-group' },
        el('span', { class: 'toolbar-label', text: '状态' }),
        chips([{ value: 'all', label: '全部' }, ...statuses.map((status) => ({ value: status, label: zh(SHOT_STATUS, status) }))], state.shotStatus, (value) => {
          state.shotStatus = value;
          renderContent();
        }, statusCounts),
      ),
      el('div', { class: 'toolbar-info' },
        el('span', { class: 'muted', text: `${filtered.length} / ${shots.length} 镜` }),
        dryRun ? badge('试运行：无真实视频，展示占位与生成命令', 'info') : null,
      ),
    ));

    if (shots.length === 0) {
      wrap.appendChild(emptyState('还没有分镜', '20-shots.json 缺失或为空。先跑 S2 分镜阶段，或在 20-shots/ 放分镜文件。', isReadonly() ? [] : [
        el('button', { class: 'primary-btn', attrs: { type: 'button' }, text: '给智能体提建议', onclick: () => openSuggestion({ scope: 'run' }) }),
      ]));
      return wrap;
    }

    const groups = groupShotsBySegment(filtered);
    for (const group of groups) {
      if (group.segment) wrap.appendChild(segmentGroupHeader(group.segment));
      const grid = el('div', { class: 'shot-grid' });
      for (const shot of group.shots) grid.appendChild(renderShotCard(shot, byId.get(shot.shot_id), videos[shot.shot_id], dryRun));
      wrap.appendChild(grid);
    }
    return wrap;
  }

  function renderShotCard(shot, manifestShot, videoUrl, dryRun) {
    const readonly = isReadonly();
    const status = (manifestShot && manifestShot.status) || null;
    const cost = manifestShot ? manifestShot.cost_cny : shot.est_cost_cny;
    const commandHint = manifestShot && typeof manifestShot.command_hint === 'string' ? manifestShot.command_hint : null;
    const outputPath = (manifestShot && manifestShot.output_path) || '';

    const media = videoUrl
      ? el('video', { class: 'shot-video', attrs: { controls: true, preload: 'metadata', playsinline: true, src: videoUrl } })
      : el('div', { class: 'shot-placeholder' },
        el('div', { class: 'shot-placeholder-icon', text: '🎬' }),
        el('div', { class: 'shot-placeholder-title', text: dryRun ? '试运行占位 · 未生成视频文件' : '尚未生成视频' }),
        el('div', { class: 'shot-placeholder-path', text: outputPath ? String(outputPath) : '输出路径缺失' }),
        commandHint
          ? el('details', { class: 'shot-cmd' },
            el('summary', { text: '生成命令' }),
            el('pre', { class: 'code-block', text: commandHint }),
            el('button', { class: 'link-btn', attrs: { type: 'button' }, text: '复制命令', onclick: (event) => {
              event.stopPropagation();
              copyText(commandHint, `已复制 ${shot.shot_id} 的生成命令`);
            } }),
          )
          : el('div', { class: 'muted small', text: '生成命令缺失' }),
      );

    const metaBits = [];
    if (shot.camera) metaBits.push(`运镜：${shot.camera}`);
    if (shot.dialogue) metaBits.push(`台词：${shot.dialogue}`);
    if (shot.sfx) metaBits.push(`音效：${shot.sfx}`);
    if (shot.bgm_mood) metaBits.push(`配乐：${shot.bgm_mood}`);
    if (shot.first_frame && shot.first_frame.required) metaBits.push('首帧必填');

    return el('article', { class: 'shot-card', dataset: { shotId: shot.shot_id } },
      el('header', { class: 'shot-head' },
        el('div', { class: 'shot-head-main' },
          el('span', { class: 'shot-id', text: textZh(shot.shot_id) }),
          shot.scene_id ? badge(shot.scene_id, 'muted') : null,
          status ? badge(zh(SHOT_STATUS, status), statusTone(status), `原始值：${status}`) : badge('待补齐', 'muted'),
        ),
        el('div', { class: 'shot-head-meta' },
          el('span', { text: isNum(shot.duration_sec) ? `${shot.duration_sec}s` : '时长 —' }),
          el('span', { text: '·' }),
          el('span', { text: textZh(shot.shot_size) }),
          el('span', { text: '·' }),
          el('span', { text: zh(MODEL_HINT, shot.model_hint), attrs: { title: shot.model_hint ? `原始值：${shot.model_hint}` : '' } }),
        ),
      ),
      media,
      el('div', { class: 'shot-body' },
        el('p', { class: 'shot-prompt', text: textZh(shot.prompt_zh, '（画面提示词缺失）'), attrs: { title: textZh(shot.prompt_zh, '') } }),
        el('div', { class: 'shot-meta', text: metaBits.join('  ｜  ') || '—' }),
        shot.prompt_en ? el('details', { class: 'shot-en' }, el('summary', { text: '英文提示词' }), el('pre', { class: 'code-block', text: shot.prompt_en })) : null,
      ),
      el('footer', { class: 'shot-foot' },
        el('div', { class: 'shot-cost' },
          el('span', { class: 'muted', text: '成本' }),
          el('b', { text: cnyZh(cost) }),
          manifestShot && manifestShot.model ? el('span', { class: 'muted small', text: manifestShot.model }) : null,
        ),
        el('div', { class: 'shot-actions' },
          readonly ? null : el('button', { class: 'ghost-btn small-btn', attrs: { type: 'button' }, text: '提建议', onclick: () => openSuggestion({ scope: 'shot', shot_id: shot.shot_id }) }),
          shot.scene_id ? el('a', { class: 'link-btn', href: fileUrl(`20-shots/scene-${shot.scene_id}.json`), target: '_blank', rel: 'noopener', text: '分镜文件' }) : null,
        ),
      ),
    );
  }

  /* ---------------------------------------------------------------- Tab：定版资产（v2） */

  const BIBLE_STATUS = { locked: '已锁定', draft: '草稿' };
  const STYLE_PURPOSE = { tone: '色调', lens: '镜头', light: '光线' };

  function renderBible() {
    const view = state.view;
    const bible = view.bible;
    const wrap = el('div', { class: 'tab-body' });
    if (!bible) {
      wrap.appendChild(emptyState('定版资产待补齐', '15-bible/bible.json 缺失：v2 批次需先跑 S2 建模定型（角色三视图 / 场景板 / 道具 / 风格帧 / 锚点串）。', []));
      wrap.appendChild(el('div', { class: 'panel-links' },
        fileLink('15-bible/bible.json', 'bible.json'),
        fileLink('15-bible/anchors.md', 'anchors.md'),
      ));
      return wrap;
    }

    const locked = bible.status === 'locked';
    const style = bible.style || {};
    const anchors = bible.anchors && typeof bible.anchors === 'object' ? bible.anchors : {};
    const characters = Array.isArray(bible.characters) ? bible.characters : [];
    const scenes = Array.isArray(bible.scenes) ? bible.scenes : [];
    const props = Array.isArray(bible.props) ? bible.props : [];
    const styleFrames = Array.isArray(bible.style_frames) ? bible.style_frames : [];

    wrap.appendChild(el('div', { class: 'review-head' },
      el('div', { class: 'review-head-main' },
        badge(`定版状态：${zh(BIBLE_STATUS, bible.status)}`, locked ? 'ok' : 'warn', `原始值：${bible.status}`),
        badge(`版本：${textZh(bible.version)}`, 'muted'),
        el('span', { class: 'muted', text: `锁定时间 ${fmtTimeFull(bible.locked_at)}` }),
      ),
      el('div', { class: 'review-head-actions' },
        isReadonly() ? badge('示例批次 · 只读', 'warn') : null,
        fileLink('15-bible/bible.json', 'bible.json'),
        fileLink('15-bible/anchors.md', 'anchors.md'),
      ),
    ));

    wrap.appendChild(panel('风格与色彩', {}, kvRows([
      ['基调', style.tone],
      ['色板', Array.isArray(style.palette) ? style.palette.join(' / ') : '—'],
      ['镜头', style.lens],
      ['光线', style.light],
      ['颗粒', style.grain],
      ['参考风格帧', Array.isArray(style.reference_frames) ? style.reference_frames.join(' / ') : '—'],
      ['统一负向词', anchors.negative],
    ])));

    wrap.appendChild(panel(`角色（${characters.length}）`, {},
      characters.length === 0
        ? emptyState('角色待补齐', 'bible.characters 为空。')
        : el('div', { class: 'bible-grid' }, characters.map((character) => el('article', { class: 'bible-card' },
          el('header', { class: 'bible-head' },
            el('b', { class: 'bible-name', text: textZh(character.name, character.id) }),
            badge(textZh(character.id), 'muted'),
            badge(textZh(character.age), 'info'),
          ),
          el('div', { class: 'asset-views' },
            ['front', 'side', 'three_quarter', 'expression'].map((viewName) => {
              const ref = character.refs && character.refs[viewName];
              return el('span', { class: `asset-view${ref ? '' : ' asset-view-missing'}`, attrs: { title: ref ? `路径：${ref}` : '未定义' } },
                ({ front: '正面', side: '侧面', three_quarter: '四分之三', expression: '表情' })[viewName],
                ref ? ' ✓' : ' —',
              );
            }),
          ),
          el('div', { class: 'chips' }, (Array.isArray(character.wardrobe) ? character.wardrobe : []).map((item) => badge(String(item), 'muted'))),
          el('p', { class: 'bible-anchor', text: textZh(anchors.characters && anchors.characters[character.id], '（锚点串缺失）') }),
          character.negative ? el('p', { class: 'muted small', text: `负向：${character.negative}` }) : null,
        ))),
    ));

    wrap.appendChild(panel(`场景板（${scenes.length}）`, {},
      scenes.length === 0
        ? emptyState('场景板待补齐', 'bible.scenes 为空。')
        : el('div', { class: 'bible-grid' }, scenes.map((scene) => el('article', { class: 'bible-card' },
          el('header', { class: 'bible-head' },
            el('b', { class: 'bible-name', text: textZh(scene.location, scene.id) }),
            badge(textZh(scene.id), 'muted'),
            badge(textZh(scene.time), 'info'),
          ),
          el('div', { class: 'chips' }, (Array.isArray(scene.layout) ? scene.layout : []).map((item) => badge(String(item), 'muted'))),
          el('p', { class: 'bible-anchor', text: textZh(anchors.scenes && anchors.scenes[scene.id], '（锚点串缺失）') }),
          scene.plate ? el('p', { class: 'muted small', text: `场布板：${textZh(scene.plate.prompt)}` }) : null,
          scene.plate && Array.isArray(scene.plate.refs) && scene.plate.refs.length > 0
            ? el('div', { class: 'muted small', text: `参考图：${scene.plate.refs.join(' / ')}` })
            : null,
          Array.isArray(scene.props) && scene.props.length > 0
            ? el('div', { class: 'chips' }, scene.props.map((propId) => badge(`道具 ${propId}`, 'info')))
            : null,
        ))),
    ));

    wrap.appendChild(panel(`道具（${props.length}）`, {},
      props.length === 0
        ? emptyState('道具待补齐', 'bible.props 为空。')
        : el('div', { class: 'bible-grid' }, props.map((prop) => el('article', { class: 'bible-card' },
          el('header', { class: 'bible-head' },
            el('b', { class: 'bible-name', text: textZh(prop.name, prop.id) }),
            badge(textZh(prop.id), 'muted'),
          ),
          el('p', { class: 'bible-anchor', text: textZh(anchors.props && anchors.props[prop.id], '（锚点串缺失）') }),
          prop.desc ? el('p', { class: 'muted small', text: prop.desc }) : null,
          prop.prompt ? el('p', { class: 'muted small', text: `提示词：${prop.prompt}` }) : null,
        ))),
    ));

    wrap.appendChild(panel(`风格帧（${styleFrames.length}）`, {},
      styleFrames.length === 0
        ? emptyState('风格帧待补齐', 'bible.style_frames 为空。')
        : el('div', { class: 'bible-grid' }, styleFrames.map((frame) => el('article', { class: 'bible-card' },
          el('header', { class: 'bible-head' },
            el('b', { class: 'bible-name', text: textZh(frame.id) }),
            badge(zh(STYLE_PURPOSE, frame.purpose), 'info', `原始值：${frame.purpose}`),
          ),
          frame.prompt ? el('p', { class: 'muted small', text: frame.prompt }) : null,
          Array.isArray(frame.refs) && frame.refs.length > 0 ? el('div', { class: 'muted small', text: `参考图：${frame.refs.join(' / ')}` }) : null,
        ))),
    ));

    if (view.anchors) {
      wrap.appendChild(panel('锚点串（anchors.md，人+机可读）', {},
        el('pre', { class: 'code-block', text: String(view.anchors).slice(0, 6000) }),
      ));
    }
    return wrap;
  }

  /* ---------------------------------------------------------------- Tab：分片（v2） */

  function segmentList() {
    const view = state.view;
    const list = view.segments && Array.isArray(view.segments.list) ? view.segments.list : [];
    if (list.length > 0) return list;
    const merged = view.segments && view.segments.merged;
    return merged && Array.isArray(merged.segments) ? merged.segments : [];
  }

  function renderSegments() {
    const view = state.view;
    const merged = view.segments && view.segments.merged ? view.segments.merged : null;
    const segments = segmentList();
    const manifest = view.manifest || null;
    const manifestSegments = new Map(((manifest && manifest.segments) || []).map((item) => [item.segment_id, item]));
    const shotStatus = new Map(((manifest && manifest.shots) || []).map((item) => [item.shot_id, item]));
    const wrap = el('div', { class: 'tab-body' });

    if (segments.length === 0) {
      wrap.appendChild(emptyState('分片待补齐', '25-segments.json 与 25-segments/*.json 缺失：v2 批次需先跑 S3 分镜+分片（每场 1 段、2–5 镜、8–25s、段内首尾帧成链）。', []));
      wrap.appendChild(el('div', { class: 'panel-links' }, fileLink('25-segments.json', '25-segments.json')));
      return wrap;
    }

    wrap.appendChild(el('div', { class: 'toolbar' },
      el('div', { class: 'toolbar-group' },
        el('span', { class: 'toolbar-label', text: '分片' }),
        badge(`片段 ${segments.length} 个`, 'muted'),
        badge(`镜头 ${numZh(merged && merged.shot_count)}`, 'muted'),
        badge(`总时长 ${isNum(merged && merged.total_duration_sec) ? `${merged.total_duration_sec}s` : '—'}`, 'muted'),
        badge(`预估成本 ${cnyZh(merged && merged.total_est_cost_cny)}`, 'muted'),
      ),
      el('div', { class: 'toolbar-info' },
        merged && merged.merged_at ? el('span', { class: 'muted', text: `合并时间 ${fmtTime(merged.merged_at)}` }) : null,
      ),
    ));

    const grid = el('div', { class: 'segment-grid' });
    for (const segment of segments) {
      const stats = manifestSegments.get(segment.segment_id) || null;
      const chainOk = stats ? stats.chain_ok === true : segment.chain && segment.chain.links ? frameChainOk(segment) : false;
      const shotsList = Array.isArray(segment.shots) ? segment.shots : [];
      const chain = segment.chain && typeof segment.chain === 'object' ? segment.chain : null;
      const links = chain && Array.isArray(chain.links) ? chain.links : [];
      const chainText = shotsList.length > 0 ? shotsList.join(' → ') : '—';
      const shotChips = shotsList.map((shotId) => {
        const entry = shotStatus.get(shotId);
        return badge(`${shotId} ${entry ? zh(SHOT_STATUS, entry.status) : '待补齐'}`, entry ? statusTone(entry.status) : 'muted', entry ? `原始值：${entry.status}` : '');
      });
      grid.appendChild(el('article', { class: 'segment-card', dataset: { segmentId: segment.segment_id } },
        el('header', { class: 'segment-head' },
          el('div', { class: 'segment-head-main' },
            el('b', { class: 'segment-id', text: textZh(segment.segment_id) }),
            badge(`场景 ${textZh(segment.scene_id)}`, 'muted'),
            badge(`chain_ok：${chainOk ? '已连接' : '未连接'}`, chainOk ? 'ok' : 'warn'),
            badge(`${isNum(segment.duration) ? `${segment.duration}s` : '—'}`, 'info'),
            badge(`成本 ${cnyZh(segment.est_cost)}`, 'muted'),
          ),
          el('span', { class: 'muted small', text: `${shotsList.length} 镜` }),
        ),
        el('div', { class: 'segment-chain', text: chainText }),
        el('div', { class: 'chips' }, shotChips),
        chain
          ? el('div', { class: 'segment-meta muted small', text: `首帧：${textZh(chain.first_frame && chain.first_frame.shot_id)}（${textZh(chain.first_frame && chain.first_frame.mode)}） ｜ 尾帧：${textZh(chain.last_frame && chain.last_frame.shot_id)} ｜ 链接 ${links.length} 条` })
          : el('div', { class: 'segment-meta muted small', text: 'chain 数据缺失' }),
      ));
    }
    wrap.appendChild(grid);

    if (merged) {
      wrap.appendChild(el('div', { class: 'panel-links' },
        fileLink('25-segments.json', '25-segments.json'),
        fileLink('30-assets/manifest.json', 'manifest.json'),
      ));
    }
    return wrap;
  }

  function frameChainOk(segment) {
    const shots = Array.isArray(segment.shots) ? segment.shots : [];
    const links = segment.chain && Array.isArray(segment.chain.links) ? segment.chain.links : [];
    if (shots.length === 0) return false;
    if (links.length !== shots.length - 1) return false;
    return links.every((link, index) => link && link.from === shots[index] && link.to === shots[index + 1] && link.mode === 'fl2v');
  }

  function groupShotsBySegment(list) {
    const segments = segmentList();
    if (segments.length === 0) return [{ segment: null, shots: list }];
    const shotToSegment = new Map();
    for (const segment of segments) for (const shotId of Array.isArray(segment.shots) ? segment.shots : []) shotToSegment.set(shotId, segment);
    const groups = [];
    const seen = new Set();
    for (const shot of list) {
      const segment = shotToSegment.get(shot.shot_id) || null;
      const key = segment ? segment.segment_id : '__ungrouped__';
      let group = groups.find((item) => item.key === key);
      if (!group) {
        group = { key, segment, shots: [] };
        groups.push(group);
      }
      group.shots.push(shot);
      seen.add(shot.shot_id);
    }
    return groups;
  }

  function segmentGroupHeader(segment) {
    const chainOk = frameChainOk(segment);
    const shots = Array.isArray(segment.shots) ? segment.shots : [];
    return el('div', { class: 'segment-group-head' },
      badge(`片段 ${textZh(segment.segment_id)}`, 'info'),
      badge(`场景 ${textZh(segment.scene_id)}`, 'muted'),
      el('span', { class: 'segment-chain muted', text: shots.join(' → ') || '—' }),
      badge(chainOk ? '首尾帧已连接' : '首尾帧未连接', chainOk ? 'ok' : 'warn'),
      badge(`${isNum(segment.duration) ? `${segment.duration}s` : '—'}`, 'muted'),
    );
  }

  /* ---------------------------------------------------------------- 发布（v2 双平台） */

  const PLATFORM_LABEL = { douyin: '抖音', hongguo: '红果短剧' };

  function renderPlatformPublish(packages) {
    const grid = el('div', { class: 'platform-grid' });
    for (const platformId of ['douyin', 'hongguo']) {
      grid.appendChild(renderPlatformCard(platformId, packages[platformId]));
    }
    return grid;
  }

  function renderPlatformCard(platformId, pkg) {
    const name = PLATFORM_LABEL[platformId] || platformId;
    const head = el('header', { class: 'panel-head' },
      el('h3', { class: 'panel-title', text: name }),
      el('div', { class: 'panel-tools' },
        pkg
          ? badge(`状态：${zh(PUBLISH_STATUS, pkg.status)}`, statusTone(pkg.status), `原始值：${pkg.status}`)
          : badge('待补齐', 'muted'),
      ),
    );
    if (!pkg) {
      return el('section', { class: 'panel platform-card' }, head,
        el('div', { class: 'panel-body' },
          emptyState(`${name}发布包未产出`, `50-publish/${platformId}.json 缺失：S7 发布阶段未执行或该平台未启用。`, []),
        ));
    }
    const checklist = Array.isArray(pkg.checklist) ? pkg.checklist : [];
    const drama = pkg.drama && typeof pkg.drama === 'object' ? pkg.drama : null;
    const episodeInfo = pkg.episode && typeof pkg.episode === 'object' ? pkg.episode : null;
    const body = [];
    if (payloadHas(pkg, 'title_options')) {
      body.push(el('h4', { class: 'block-title', text: '标题候选' }),
        el('ol', { class: 'bullets' }, (Array.isArray(pkg.title_options) ? pkg.title_options : []).map((title) => el('li', { text: String(title) }))));
    }
    if (payloadHas(pkg, 'description')) body.push(el('h4', { class: 'block-title', text: '发布文案' }), el('p', { class: 'publish-desc', text: textZh(pkg.description) }));
    if (Array.isArray(pkg.hashtags) && pkg.hashtags.length > 0) body.push(el('div', { class: 'chips' }, pkg.hashtags.map((tag) => badge(String(tag), 'info'))));
    if (drama) {
      body.push(el('h4', { class: 'block-title', text: '剧集信息' }),
        kvRows([
          ['剧名', drama.name],
          ['总集数', isNum(drama.total_episodes) ? String(drama.total_episodes) : '—'],
          ['题材', Array.isArray(drama.genres) ? drama.genres.join(' / ') : '—'],
          ['角色表', Array.isArray(drama.cast) ? drama.cast.map((item) => (typeof item === 'string' ? item : `${textZh(item.role)}${item.actor ? `（${item.actor}）` : ''}`)).join(' / ') : '—'],
        ]));
    }
    if (episodeInfo) {
      body.push(el('h4', { class: 'block-title', text: '本集信息' }),
        kvRows([
          ['本集序号', isNum(episodeInfo.index) ? String(episodeInfo.index) : '—'],
          ['本集标题', episodeInfo.title],
          ['简介', episodeInfo.synopsis],
          ['时长', isNum(episodeInfo.duration_sec) ? `${episodeInfo.duration_sec}s` : '—'],
        ]));
    }
    body.push(el('h4', { class: 'block-title', text: '封面' }),
      kvRows([
        ['封面大字', pkg.cover && pkg.cover.text],
        ['封面提示词', pkg.cover && pkg.cover.prompt],
        ['最佳发布时间', pkg.best_time],
        ['目标时长', isNum(pkg.duration_sec) ? `${pkg.duration_sec}s` : '—'],
      ]));
    body.push(el('h4', { class: 'block-title', text: '发布前检查清单' }),
      dataTable(['检查项', '结果'], checklist.map((item) => [textZh(item.item), badge(item.ok === true ? '通过' : '未通过', item.ok === true ? 'ok' : 'err')])));
    body.push(el('div', { class: 'panel-links' },
      fileLink(`50-publish/${platformId}.json`, `${platformId}.json`),
      fileLink('50-publish/publish.md', 'publish.md'),
    ));
    return el('section', { class: 'panel platform-card' }, head, el('div', { class: 'panel-body' }, body));
  }

  function payloadHas(object, key) {
    return Object.prototype.hasOwnProperty.call(object, key) && object[key] !== null && object[key] !== undefined;
  }


  /* ---------------------------------------------------------------- 可操作化：任务 / 新建批次 / 剧本 */

  const STAGE_KIND = {
    S1_script: 'write_script',
    S2_bible: 'bible',
    S3_storyboard: 'storyboard',
    S4_assets: 'assets',
    S5_assembly: 'assembly',
    S6_review: 'review',
    S7_publish: 'publish',
    S2_storyboard: 'storyboard',
    S3_assets: 'assets',
    S4_review: 'review',
    S5_publish: 'publish',
  };
  const JOB_KIND_LABEL = {
    run_pipeline: '跑全流程',
    write_script: 'AI 写剧本',
    bible: '建模定型',
    storyboard: '分镜+分片',
    assets: '分片产出',
    assembly: '组装',
    review: '内容自检',
    publish: '双平台发布',
    resume_review: '从自检续跑',
  };
  const JOB_STATUS = { running: '进行中', done: '已完成', failed: '失败' };
  const SPEND_KINDS = ['assets', 'publish', 'run_pipeline'];

  function jobTone(status) {
    return status === 'done' ? 'ok' : status === 'failed' ? 'err' : 'info';
  }

  function currentRunIsDry() {
    const brief = state.view && state.view.brief;
    return !brief || brief.dry_run !== false;
  }

  function findRunningJob() {
    return (state.jobs || []).find((job) => job.status === 'running') || null;
  }

  async function loadJobsForRun({ silent = true } = {}) {
    if (!state.currentId) return;
    try {
      const data = await api(`/api/runs/${encodeURIComponent(state.currentId)}/jobs`);
      state.jobs = Array.isArray(data.jobs) ? data.jobs : [];
      state.jobsError = null;
    } catch (error) {
      state.jobsError = error.message;
      if (!silent) toast(`读取任务失败：${error.message}`, 'err');
    }
    renderOpsBar();
    renderJobsDrawer();
    renderStepper();
  }

  async function startJob(kind, note) {
    if (!state.currentId) return;
    if (isReadonly()) {
      toast('示例批次只读，不能执行任务', 'warn');
      return;
    }
    if (!currentRunIsDry() && SPEND_KINDS.includes(kind)) {
      openRealCallModal(kind, note);
      return;
    }
    await postJob(kind, note, false);
  }

  async function postJob(kind, note, confirmRealCall) {
    try {
      const job = await api(`/api/runs/${encodeURIComponent(state.currentId)}/jobs`, {
        method: 'POST',
        body: { kind, note: note || null, ...(confirmRealCall ? { confirm_real_call: true } : {}) },
      });
      toast(`任务已启动：${JOB_KIND_LABEL[kind] || kind}（${job.id}）`, 'ok', 4000);
      state.jobsOpen = true;
      await loadJobsForRun();
      await loadView({ silent: true });
    } catch (error) {
      toast(`任务启动失败：${error.message}`, 'err', 6000);
    }
  }

  async function stopJob(jobId) {
    try {
      await api(`/api/runs/${encodeURIComponent(state.currentId)}/jobs/${encodeURIComponent(jobId)}/stop`, { method: 'POST', body: {} });
      toast('已停止该任务', 'warn');
      await loadJobsForRun();
      await loadView({ silent: true });
    } catch (error) {
      toast(`停止失败：${error.message}`, 'err');
    }
  }

  function renderOpsBar() {
    const box = $('#topbar-ops');
    if (!box) return;
    clear(box);
    const readonly = isReadonly();
    const running = findRunningJob();
    if (running) {
      box.appendChild(badge(`任务进行中：${JOB_KIND_LABEL[running.kind] || running.kind}`, 'info'));
      box.appendChild(el('button', { class: 'danger-btn small-btn', attrs: { type: 'button' }, text: '⏹ 停止', onclick: () => stopJob(running.id) }));
    } else {
      box.appendChild(el('button', { class: 'ghost-btn small-btn', attrs: { type: 'button', disabled: readonly }, text: '＋ 新建批次', onclick: openProjectModal }));
      box.appendChild(el('button', { class: 'primary-btn small-btn', attrs: { type: 'button', disabled: readonly || !state.currentId }, text: '▶ 跑全流程', onclick: () => startJob('run_pipeline', '从当前工作台启动完整流水线') }));
      box.appendChild(el('button', { class: 'ghost-btn small-btn', attrs: { type: 'button', disabled: readonly || !state.currentId }, text: '↻ 从自检续跑', onclick: () => startJob('resume_review', '自检后继续发布') }));
    }
    box.appendChild(el('button', { class: running ? 'ghost-btn small-btn' : 'ghost-btn small-btn', attrs: { type: 'button' }, text: `任务（${(state.jobs || []).length}）`, onclick: () => { state.jobsOpen = !state.jobsOpen; renderJobsDrawer(); } }));
  }

  function renderJobsDrawer() {
    const drawer = $('#jobs-drawer');
    if (!drawer) return;
    drawer.classList.toggle('hidden', !state.jobsOpen);
    if (!state.jobsOpen) return;
    const list = clear($('#jobs-list'));
    const jobs = state.jobs || [];
    if (jobs.length === 0) {
      list.appendChild(el('div', { class: 'empty small-empty' }, el('p', { class: 'empty-hint', text: '当前批次还没有任务。点阶段步进器上的「▶ 开始」或「跑全流程」发起。' })));
      return;
    }
    for (const job of jobs) {
      const duration = job.started_at && job.finished_at ? Math.max(1, Math.round((new Date(job.finished_at) - new Date(job.started_at)) / 1000)) : null;
      const line = el('div', { class: 'job-head' },
        badge(JOB_STATUS[job.status] || job.status, jobTone(job.status), `原始值：${job.status}`),
        el('span', { class: 'job-kind', text: JOB_KIND_LABEL[job.kind] || job.kind }),
        el('span', { class: 'muted small', text: [job.id, duration !== null ? `${duration}s` : null, job.exit_code !== null && job.exit_code !== undefined ? `exit ${job.exit_code}` : null].filter(Boolean).join(' · ') }),
        job.status === 'running'
          ? el('button', { class: 'danger-btn small-btn', attrs: { type: 'button' }, text: '停止', onclick: () => stopJob(job.id) })
          : el('button', { class: 'link-btn', attrs: { type: 'button' }, text: '刷新', onclick: () => loadJobsForRun() }),
      );
      const errorLine = job.error ? el('div', { class: 'job-error', text: `错误摘要：${String(job.error).slice(0, 400)}` }) : null;
      const log = el('details', { class: 'job-log' },
        el('summary', { text: '查看日志（尾部 200 行）' }),
        el('pre', { class: 'code-block', text: String(job.log_tail || '（暂无日志）').slice(-20000) }),
      );
      list.appendChild(el('div', { class: 'job-card', dataset: { jobId: job.id } }, line, errorLine, log));
    }
  }

  function openProjectModal() {
    const backdrop = $('#project-modal-backdrop');
    if (!backdrop) return;
    const form = $('#project-form');
    if (form) form.reset();
    const dry = $('#project-dry-run');
    if (dry) dry.checked = true;
    const real = $('#project-real-confirm');
    if (real) real.checked = false;
    const realWrap = $('#project-real-fields');
    if (realWrap) realWrap.classList.add('hidden');
    const hongguo = $('#project-platform-hongguo');
    if (hongguo) hongguo.checked = true;
    const epWrap = $('#project-episode-fields');
    if (epWrap) epWrap.classList.remove('hidden');
    const douyin = $('#project-platform-douyin');
    if (douyin) douyin.checked = true;
    backdrop.classList.remove('hidden');
    document.body.classList.add('modal-open');
    state.projectModalOpen = true;
    const title = $('#project-title');
    if (title) setTimeout(() => title.focus(), 30);
  }

  function closeProjectModal() {
    const backdrop = $('#project-modal-backdrop');
    if (!backdrop) return;
    backdrop.classList.add('hidden');
    document.body.classList.remove('modal-open');
    state.projectModalOpen = false;
  }

  async function submitProject(event) {
    event.preventDefault();
    const title = String($('#project-title')?.value || '').trim();
    const topic = String($('#project-topic')?.value || '').trim();
    const logline = String($('#project-logline')?.value || '').trim();
    const duration = Number($('#project-duration')?.value);
    const budget = Number($('#project-budget')?.value);
    const platforms = [];
    if ($('#project-platform-douyin')?.checked) platforms.push('douyin');
    if ($('#project-platform-hongguo')?.checked) platforms.push('hongguo');
    const dryRun = $('#project-dry-run')?.checked !== false;
    const realConfirm = $('#project-real-confirm')?.checked === true;
    const confirmBudget = Number($('#project-confirm-budget')?.value);
    if (!title) return toast('请填写标题', 'warn');
    if (!(duration >= 15 && duration <= 180)) return toast('时长需在 15-180 秒', 'warn');
    if (!(budget > 0)) return toast('预算需为正数', 'warn');
    if (platforms.length === 0) return toast('至少选择一个平台', 'warn');
    if (!dryRun && (!realConfirm || !(confirmBudget >= budget))) {
      return toast('真实出片需勾选确认，且确认预算不得低于预算上限', 'err');
    }
    const episode = platforms.includes('hongguo')
      ? {
        series_name: String($('#project-series-name')?.value || '').trim(),
        index: Number($('#project-episode-index')?.value) || 1,
        title: String($('#project-episode-title')?.value || '').trim(),
        total_planned: Number($('#project-total-planned')?.value) || 1,
      }
      : undefined;
    const submit = $('#project-form button[type="submit"]');
    if (submit) submit.disabled = true;
    try {
      const created = await api('/api/projects', {
        method: 'POST',
        body: { title, topic, logline, duration_sec: duration, platforms, budget_cny: budget, dry_run: dryRun, episode },
      });
      closeProjectModal();
      toast(`批次已创建：${created.runId}。下一步：点「AI 写剧本」`, 'ok', 6000);
      await refreshRuns({ silent: true });
      await selectRun(created.runId, { initial: true });
      state.tab = 'script';
      writeUrl();
      renderTabs();
      renderContent();
    } catch (error) {
      toast(`新建批次失败：${error.message}`, 'err', 6000);
    } finally {
      if (submit) submit.disabled = false;
    }
  }

  function openRealCallModal(kind, note) {
    const backdrop = $('#real-modal-backdrop');
    if (!backdrop) return;
    state.pendingRealJob = { kind, note };
    const info = $('#real-modal-info');
    if (info) info.textContent = `即将执行「${JOB_KIND_LABEL[kind] || kind}」，本批次 dry_run=false，会真实调用付费 API。`;
    const confirm = $('#real-confirm');
    if (confirm) confirm.checked = false;
    const budgetInput = $('#real-confirm-budget');
    if (budgetInput) budgetInput.value = '';
    backdrop.classList.remove('hidden');
    document.body.classList.add('modal-open');
  }

  function closeRealCallModal() {
    const backdrop = $('#real-modal-backdrop');
    if (!backdrop) return;
    backdrop.classList.add('hidden');
    document.body.classList.remove('modal-open');
    state.pendingRealJob = null;
  }

  async function submitRealCall(event) {
    event.preventDefault();
    const confirm = $('#real-confirm')?.checked === true;
    const budget = Number($('#real-confirm-budget')?.value);
    const cap = Number(state.view?.brief?.budget_cny);
    if (!confirm) return toast('请先勾选确认真实调用付费 API', 'warn');
    if (!(budget >= cap)) return toast(`确认预算不得低于预算上限 ¥${cap}`, 'warn');
    const pending = state.pendingRealJob;
    closeRealCallModal();
    if (pending) await postJob(pending.kind, pending.note, true);
  }

  /* ---------------------------------------------------------------- 剧本页签 */

  async function loadScript({ force = false } = {}) {
    if (!state.currentId) return;
    if (!force && state.scriptLoadedFor === state.currentId && state.scriptMd !== null) return;
    try {
      const data = await api(`/api/runs/${encodeURIComponent(state.currentId)}/script`);
      state.scriptMd = typeof data.md === 'string' ? data.md : '';
      state.scriptJsonExists = data.json_exists === true;
      state.scriptLoadedFor = state.currentId;
      renderScript();
    } catch (error) {
      toast(`读取剧本失败：${error.message}`, 'err');
    }
  }

  function renderScript() {
    const view = state.view;
    if (state.currentId && state.scriptLoadedFor !== state.currentId) {
      if (!state.scriptLoading) {
        state.scriptLoading = true;
        loadScript().finally(() => { state.scriptLoading = false; });
      }
      return el('div', { class: 'tab-body' }, el('div', { class: 'loading-card', text: '正在读取剧本…' }));
    }
    const wrap = el('div', { class: 'tab-body' });
    const readonly = isReadonly();
    const running = findRunningJob();
    const textarea = el('textarea', {
      id: 'script-editor',
      class: 'script-editor',
      attrs: { spellcheck: 'false', placeholder: '还没有剧本。点「AI 写剧本」，或在这里手写 Markdown 剧本后保存。' },
      disabled: readonly,
    });
    textarea.value = state.scriptMd === null || state.scriptMd === undefined ? '' : String(state.scriptMd);
    textarea.addEventListener('input', () => { state.scriptMd = textarea.value; });

    const toolbarInfo = el('div', { class: 'toolbar-info' });
    if (readonly) toolbarInfo.appendChild(badge('示例批次 · 只读', 'warn'));
    else {
      toolbarInfo.appendChild(el('button', { class: 'primary-btn small-btn', attrs: { type: 'button', disabled: Boolean(running) }, text: running ? '任务进行中…' : '✍ AI 写剧本', onclick: () => startJob('write_script', '在剧本页签发起 AI 写剧本') }));
      toolbarInfo.appendChild(el('button', { class: 'ghost-btn small-btn', attrs: { type: 'button', disabled: Boolean(running) }, text: '🩺 AI 诊断', onclick: () => startJob('review', 'AI 诊断剧本与工件一致性（S6 自检）') }));
      toolbarInfo.appendChild(el('button', { class: 'ghost-btn small-btn', attrs: { type: 'button', disabled: Boolean(running) }, text: '💾 保存', onclick: saveScript }));
    }
    wrap.appendChild(el('div', { class: 'toolbar' },
      el('div', { class: 'toolbar-group' },
        el('span', { class: 'toolbar-label', text: '剧本 10-script.md' }),
        badge(state.scriptJsonExists ? '结构化剧本：存在' : '结构化剧本：待生成（点「AI 写剧本」）', state.scriptJsonExists ? 'ok' : 'warn'),
        el('span', { class: 'muted small', text: `${(state.scriptMd || '').length} 字` }),
      ),
      toolbarInfo,
    ));
    wrap.appendChild(textarea);
    wrap.appendChild(el('div', { class: 'panel-links' },
      fileLink('10-script.json', '10-script.json'),
      fileLink('10-script.md', '10-script.md'),
      el('span', { class: 'muted small', text: '提示：手动保存只写 .md；结构化 10-script.json 由「AI 写剧本」重建。' }),
    ));
    return wrap;
  }

  async function saveScript() {
    if (isReadonly()) return toast('示例批次只读，不能保存', 'warn');
    if (!state.currentId) return;
    const editor = $('#script-editor');
    const md = editor ? editor.value : state.scriptMd;
    try {
      const result = await api(`/api/runs/${encodeURIComponent(state.currentId)}/script`, { method: 'PUT', body: { md } });
      state.scriptMd = md;
      toast(`已保存 10-script.md（${result.bytes} 字节）`, 'ok');
    } catch (error) {
      toast(`保存失败：${error.message}`, 'err');
    }
  }


  /* ---------------------------------------------------------------- Tab：自检 */

  function renderReview() {
    const view = state.view;
    const review = view.review || {};
    const wrap = el('div', { class: 'tab-body' });
    if (!review || Object.keys(review).length === 0) {
      wrap.appendChild(emptyState('还没有自检结果', '40-review/review.json 缺失：先跑 S4 内容自检。', isReadonly() ? [] : [
        el('button', { class: 'primary-btn', attrs: { type: 'button' }, text: '让 AI 检查本轮', onclick: (event) => requestAiReview(event.currentTarget) }),
      ]));
      return wrap;
    }

    const scores = review.scores || {};
    const verdict = review.verdict || null;
    const issues = Array.isArray(review.issues) ? review.issues : [];
    const regen = Array.isArray(review.regen_shots) ? review.regen_shots : [];
    const blocking = Array.isArray(review.blocking) ? review.blocking : [];
    const severityCounts = { all: issues.length };
    for (const severity of Object.keys(SEVERITY)) severityCounts[severity] = issues.filter((issue) => issue && issue.severity === severity).length;
    const presentSeverities = Object.keys(SEVERITY).filter((severity) => severityCounts[severity] > 0);
    const filteredIssues = state.severity === 'all' ? issues : issues.filter((issue) => issue && issue.severity === state.severity);

    wrap.appendChild(el('div', { class: 'review-head' },
      el('div', { class: 'review-head-main' },
        badge(`自检结论：${zh(VERDICT, verdict)}`, statusTone(verdict), rawTitle(VERDICT, verdict)),
        el('span', { class: 'muted', text: `第 ${numZh(review.review_round)} 轮 · ${zh(REVIEW_MODE, review.mode)} · 评审时间 ${fmtTimeFull(review.reviewed_at)}` }),
      ),
      el('div', { class: 'review-head-actions' },
        isReadonly() ? badge('示例批次 · 只读', 'warn') : el('button', { class: 'primary-btn', attrs: { type: 'button' }, text: '让 AI 检查本轮', onclick: (event) => requestAiReview(event.currentTarget) }),
        fileLink('40-review/summary.md', '汇总报告'),
      ),
    ));

    const scoreGrid = el('div', { class: 'score-grid' });
    for (const key of Object.keys(SCORE_LABELS)) {
      const value = isNum(scores[key]) ? Number(scores[key]) : null;
      const pct = value === null ? 0 : Math.max(0, Math.min(100, (value / 10) * 100));
      const low = value === null || value < 6;
      scoreGrid.appendChild(el('div', { class: `score-card${low ? ' score-low' : ''}` },
        el('div', { class: 'score-head' },
          el('span', { class: 'score-name', text: SCORE_LABELS[key], attrs: { title: `字段名：${key}` } }),
          el('span', { class: 'score-num', text: value === null ? '—' : String(value) }),
          badge(value === null ? '未评分' : low ? '低于 6 分' : '不低于 6 分', value === null ? 'muted' : low ? 'err' : 'ok'),
        ),
        el('div', { class: 'score-track' }, el('div', { class: 'score-fill', attrs: { style: `width:${pct}%` } })),
        el('div', { class: 'score-foot muted small', text: value === null ? '—' : `${value} / 10` }),
      ));
    }
    wrap.appendChild(scoreGrid);

    if (blocking.length > 0) {
      wrap.appendChild(panel(`阻断项（${blocking.length}）`, {}, el('ol', { class: 'bullets blocking-list' }, blocking.map((item) => {
        const node = el('li', { text: proseZh(item) });
        node.title = `原文：${String(item)}`;
        return node;
      }))));
    }
    if (regen.length > 0) {
      wrap.appendChild(panel('需重出镜头', {}, el('div', { class: 'chips' }, regen.map((shotId) => badge(shotId, 'warn')))));
    }

    wrap.appendChild(panel(`问题清单（${filteredIssues.length} / ${issues.length}）`, {
      tools: [
        chips([{ value: 'all', label: '全部' }, ...presentSeverities.map((severity) => ({ value: severity, label: zh(SEVERITY, severity) }))], state.severity, (value) => {
          state.severity = value;
          renderContent();
        }, severityCounts),
      ],
    }, filteredIssues.length > 0
      ? el('div', { class: 'issue-list' }, filteredIssues.map((issue) => renderIssue(issue)))
      : emptyState('该级别下没有问题', '换一个筛选条件看看。')));

    wrap.appendChild(el('div', { class: 'panel-links' },
      fileLink('40-review/story.md', '故事报告'),
      fileLink('40-review/visual.md', '画面报告'),
      fileLink('40-review/platform.md', '平台报告'),
      fileLink('40-review/review.json', 'review.json'),
    ));
    return wrap;
  }

  function renderIssue(issue) {
    const severity = issue && issue.severity ? issue.severity : 'low';
    return el('article', { class: `issue-row issue-${severity}` },
      el('header', { class: 'issue-head' },
        badge(zh(SEVERITY, severity), statusTone(severity), `原始值：${severity}`),
        el('span', { class: 'issue-shot', text: textZh(issue && issue.shot_id, '全局') }),
        el('span', { class: 'issue-text', text: proseZh(textZh(issue && issue.issue, '（无描述）')), attrs: { title: textZh(issue && issue.issue, '') } }),
      ),
      issue && issue.fix ? el('div', { class: 'issue-fix', attrs: { title: String(issue.fix) } }, el('span', { class: 'muted', text: '改法：' }), el('span', { text: proseZh(issue.fix) })) : null,
    );
  }

  async function requestAiReview(button) {
    if (isReadonly()) {
      toast('示例批次只读，不能发起 AI 检查', 'warn');
      return;
    }
    if (!state.currentId) return;
    await runWrite(button, '提交中…', async () => {
      const data = await api(`/api/runs/${encodeURIComponent(state.currentId)}/ai-review`, { method: 'POST', body: { target: { scope: 'run' } } });
      toast(`已入队：${data.action ? data.action.id : 'AI 检查请求'}（智能体用 actions.mjs list 领取）`, 'ok', 6000);
    });
  }

  /* ---------------------------------------------------------------- Tab：优化建议 */

  function renderProposals() {
    const view = state.view;
    const wrap = el('div', { class: 'tab-body' });
    const proposals = (view.workbench && view.workbench.proposals && Array.isArray(view.workbench.proposals.items)) ? view.workbench.proposals.items : [];
    const counts = { all: proposals.length, proposed: 0, approved: 0, rejected: 0, applied: 0 };
    for (const item of proposals) if (Object.prototype.hasOwnProperty.call(counts, item.status)) counts[item.status] += 1;
    const filtered = state.proposalFilter === 'all' ? proposals : proposals.filter((item) => item.status === state.proposalFilter);

    wrap.appendChild(el('div', { class: 'toolbar' },
      el('div', { class: 'toolbar-group' },
        el('span', { class: 'toolbar-label', text: '状态' }),
        chips([{ value: 'all', label: '全部' }, { value: 'proposed', label: '待复核' }, { value: 'approved', label: '已通过' }, { value: 'rejected', label: '已驳回' }, { value: 'applied', label: '已应用' }], state.proposalFilter, (value) => {
          state.proposalFilter = value;
          renderContent();
        }, counts),
      ),
      el('div', { class: 'toolbar-info' },
        view.workbench && view.workbench.proposals && view.workbench.proposals.updated_at ? el('span', { class: 'muted', text: `更新 ${fmtTime(view.workbench.proposals.updated_at)}` }) : null,
        isReadonly() ? badge('示例批次 · 只读', 'warn') : el('button', { class: 'ghost-btn small-btn', attrs: { type: 'button' }, text: '让 AI 检查本轮', onclick: (event) => requestAiReview(event.currentTarget) }),
      ),
    ));

    if (proposals.length === 0) {
      wrap.appendChild(emptyState('还没有优化建议', isReadonly() ? '示例批次只读，不提供优化建议队列。' : '点「让 AI 检查本轮」后，智能体会读自检报告产出建议；也可用 actions.mjs propose 直接写入。', isReadonly() ? [] : [
        el('button', { class: 'primary-btn', attrs: { type: 'button' }, text: '让 AI 检查本轮', onclick: (event) => requestAiReview(event.currentTarget) }),
      ]));
      return wrap;
    }

    const grid = el('div', { class: 'proposal-grid' });
    for (const item of filtered) grid.appendChild(renderProposalCard(item));
    wrap.appendChild(grid);
    if (filtered.length === 0) wrap.appendChild(emptyState('该状态下没有建议', '换一个筛选条件看看。'));
    return wrap;
  }

  function renderProposalCard(item) {
    const statusText = zh(PROPOSAL_STATUS, item.status);
    const riskTone = item.risk === 'high' ? 'err' : item.risk === 'medium' ? 'warn' : 'muted';
    const riskText = { high: '高', medium: '中', low: '低' }[item.risk] || '—';
    const patch = item.patch && typeof item.patch === 'object' ? item.patch : {};
    const patchLines = [];
    if (Array.isArray(patch.prompt_replace)) {
      for (const replacement of patch.prompt_replace) {
        if (!replacement || typeof replacement !== 'object') continue;
        patchLines.push(el('div', { class: 'patch-line' },
          el('span', { class: 'patch-from', text: textZh(replacement.from, '') }),
          el('span', { class: 'patch-arrow', text: '→' }),
          el('span', { class: 'patch-to', text: textZh(replacement.to, '') }),
        ));
      }
    }
    if (patch.prompt_add) patchLines.push(el('div', { class: 'patch-extra', text: `追加：${patch.prompt_add}` }));
    if (patch.script_edit) patchLines.push(el('div', { class: 'patch-extra', text: `剧本改动：${typeof patch.script_edit === 'string' ? patch.script_edit : JSON.stringify(patch.script_edit)}` }));
    if (patch.notes) patchLines.push(el('div', { class: 'patch-note muted', text: `备注：${patch.notes}` }));

    return el('article', { class: `proposal-card proposal-${item.status}`, dataset: { proposalId: item.id } },
      el('header', { class: 'proposal-head' },
        el('div', { class: 'proposal-head-main' },
          el('span', { class: 'proposal-id', text: item.id }),
          badge(statusText, statusTone(item.status), `原始值：${item.status}`),
          item.shot_id ? badge(item.shot_id, 'muted') : badge('整个批次', 'muted'),
          badge(zh(PROPOSAL_ACTION, item.action), 'info', `原始值：${item.action}`),
          badge(`风险 ${riskText}`, riskTone, `原始值：${item.risk}`),
        ),
        el('div', { class: 'proposal-cost' }, el('span', { class: 'muted', text: '预估成本' }), el('b', { text: cnyZh(item.cost_cny) })),
      ),
      el('h4', { class: 'proposal-title', text: textZh(item.title, '未命名建议') }),
      el('div', { class: 'proposal-section' }, el('span', { class: 'proposal-label', text: '诊断' }), el('p', { text: proseZh(textZh(item.diagnosis, '（无）')), attrs: { title: textZh(item.diagnosis, '') } })),
      el('div', { class: 'proposal-section' }, el('span', { class: 'proposal-label', text: '改法' }), el('div', { class: 'patch' }, patchLines.length > 0 ? patchLines : el('p', { class: 'muted', text: '（未给出结构化改法）' }))),
      el('div', { class: 'proposal-section' }, el('span', { class: 'proposal-label', text: '预期收益' }), el('p', { text: proseZh(textZh(item.expected_gain, '（无）')), attrs: { title: textZh(item.expected_gain, '') } })),
      item.decided_at ? el('div', { class: 'proposal-decision muted small', text: `决策：${statusText} · ${fmtTime(item.decided_at)}${item.decision_note ? ` · ${item.decision_note}` : ''}` }) : null,
      el('footer', { class: 'proposal-foot' },
        item.status === 'proposed' && !isReadonly()
          ? [
            el('button', { class: 'primary-btn small-btn', attrs: { type: 'button' }, text: '通过', onclick: (event) => decideProposal(event.currentTarget, item, 'approve') }),
            el('button', { class: 'danger-btn small-btn', attrs: { type: 'button' }, text: '驳回', onclick: (event) => decideProposal(event.currentTarget, item, 'reject') }),
          ]
          : el('span', { class: 'muted small', text: isReadonly() ? '示例批次只读' : '已决策，等待智能体执行后回写' }),
        el('span', { class: 'muted small', text: item.created_at ? `创建 ${fmtTime(item.created_at)}` : '' }),
      ),
    );
  }

  async function decideProposal(button, item, decision) {
    if (isReadonly()) {
      toast('示例批次只读，不能决策建议', 'warn');
      return;
    }
    if (!state.currentId) return;
    const note = decision === 'approve' ? `${APP_SHORT}通过（人工复核）` : `${APP_SHORT}驳回（人工复核）`;
    await runWrite(button, decision === 'approve' ? '通过中…' : '驳回中…', async () => {
      const data = await api(`/api/runs/${encodeURIComponent(state.currentId)}/proposals/${encodeURIComponent(item.id)}/decision`, { method: 'POST', body: { decision, note } });
      toast(decision === 'approve' ? `已通过 ${item.id}${data.action ? `，已入队 ${data.action.id}` : ''}` : `已驳回 ${item.id}`, decision === 'approve' ? 'ok' : 'info');
    });
  }

  /* ---------------------------------------------------------------- Tab：发布包 */

  function renderPublish() {
    const view = state.view;
    const packages = view.platform_publish || {};
    const hasPlatformPackages = Boolean(packages.douyin || packages.hongguo);
    const publish = view.publish;
    const wrap = el('div', { class: 'tab-body' });

    if (hasPlatformPackages) {
      wrap.appendChild(panel('双平台发布包（v2）', {
        tools: [
          badge(`数据来源：${hasPlatformPackages ? 'v2 双平台' : 'v1 单包'}`, 'info'),
        ],
      }, renderPlatformPublish(packages)));
    }

    if (publish) {
      wrap.appendChild(panel('发布包（50-publish/publish.json）', {
        tools: [badge(`状态：${zh(PUBLISH_STATUS, publish.status)}`, statusTone(publish.status), `原始值：${publish.status}`), badge(`平台 ${textZh(publish.platform)}`, 'muted')],
      },
      el('div', { class: 'publish-grid' },
        el('div', { class: 'publish-block' },
          el('h4', { class: 'block-title', text: '标题候选' }),
          el('ol', { class: 'bullets' }, (Array.isArray(publish.title_options) ? publish.title_options : []).map((title) => el('li', { text: String(title) }))),
          el('h4', { class: 'block-title', text: '发布文案' }),
          el('p', { class: 'publish-desc', text: textZh(publish.description, '（无）') }),
          el('div', { class: 'chips' }, (Array.isArray(publish.hashtags) ? publish.hashtags : []).map((tag) => badge(String(tag), 'info'))),
        ),
        el('div', { class: 'publish-block' },
          el('h4', { class: 'block-title', text: '封面' }),
          kvRows([
            ['封面大字', publish.cover && publish.cover.text],
            ['封面提示词', publish.cover && publish.cover.prompt],
            ['建议发布时间', publish.best_time],
            ['时长', isNum(publish.duration_sec) ? `${publish.duration_sec}s` : '—'],
          ]),
        ),
      ),
      el('h4', { class: 'block-title', text: '发布前检查清单' }),
      dataTable(['检查项', '结果'], (Array.isArray(publish.checklist) ? publish.checklist : []).map((item) => [textZh(item.item), badge(item.ok === true ? '通过' : '未通过', item.ok === true ? 'ok' : 'err')])),
      el('div', { class: 'panel-links' },
        fileLink('50-publish/publish.md', 'publish.md'),
        fileLink('50-publish/publish.json', 'publish.json'),
      ),
      ));
      return wrap;
    }

    if (hasPlatformPackages) {
      wrap.appendChild(el('div', { class: 'panel-links' },
        fileLink('50-publish/publish.md', 'publish.md'),
      ));
      return wrap;
    }

    const isV2 = view.pipeline_version === '2.0';
    const gateKey = isV2 ? 'G7_publish' : 'G5_publish';
    const publishGate = currentGates().find((gate) => gate.key === gateKey);
    const gateText = publishGate ? `${GATE_LABELS[publishGate.key] || publishGate.key}：${zh(GATE_VALUE, publishGate.value)}` : '未记录';
    wrap.appendChild(emptyState(
      isV2 ? 'S7 发布未执行' : '发布包未产出',
      isV2
        ? `50-publish/douyin.json 与 hongguo.json 都不存在（${gateText}）。按 v2 规格，S6 自检未通过时 S7 不执行；等自检通过后重跑 S7。`
        : `50-publish/publish.json 不存在（${gateText}）。按契约，自检未通过时发布阶段不执行；等自检通过后重跑 S5。`,
      isReadonly() ? [] : [
        el('button', { class: 'primary-btn', attrs: { type: 'button' }, text: '让 AI 检查本轮', onclick: (event) => requestAiReview(event.currentTarget) }),
        fileLink('50-publish/publish.md', '查看发布文档'),
      ],
    ));
    return wrap;
  }


  /* ---------------------------------------------------------------- Tab：活动日志 */

  function renderLog() {
    const view = state.view;
    const wrap = el('div', { class: 'tab-body' });
    const queue = (view.workbench && view.workbench.queue) || { actions: [], updated_at: null, exists: false };
    const actions = Array.isArray(queue.actions) ? [...queue.actions] : [];
    actions.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
    const history = (view.workbench && Array.isArray(view.workbench.history)) ? view.workbench.history : [];
    const readonly = isReadonly();
    const dirName = batchDirName();
    const command = readonly ? '' : actionsCommand(`list --run ${dirName}`);

    if (readonly) {
      wrap.appendChild(panel('给智能体的指令', {}, emptyState('示例批次只读', '示例批次不提供任务队列与指令复制；真实批次才可领取/执行任务。')));
    } else {
      wrap.appendChild(panel('给智能体的指令', {},
        el('p', { class: 'hint', text: `把下面这条命令复制给智能体（在 DSH 会话里直接粘贴），它会读取队列里的待执行任务。参数用批次目录名 ${dirName}（批次号 ${batchNo()}）：` }),
        el('div', { class: 'cmd-box' },
          el('pre', { class: 'code-block', text: command }),
          el('button', { class: 'ghost-btn small-btn', attrs: { type: 'button' }, text: '复制', onclick: () => copyText(command, '已复制任务列表命令') }),
        ),
        el('div', { class: 'panel-links' },
          el('button', { class: 'link-btn', attrs: { type: 'button' }, text: '复制工件快照命令', onclick: () => copyText(actionsCommand(`snapshot --run ${dirName} --tag before-fix`), '已复制快照命令') }),
          el('button', { class: 'link-btn', attrs: { type: 'button' }, text: '刷新任务队列', onclick: () => loadView() }),
        ),
      ));
    }

    if (actions.length === 0) {
      wrap.appendChild(emptyState('任务队列为空', readonly ? '示例批次只读，无任务队列。' : '还没有任何任务。可在分镜卡「提建议」或在自检页「让 AI 检查本轮」发起；智能体执行后这里会出现时间线。', readonly ? [] : [
        el('button', { class: 'primary-btn', attrs: { type: 'button' }, text: '给智能体提建议', onclick: () => openSuggestion({ scope: 'run' }) }),
      ]));
    } else {
      const timeline = el('ol', { class: 'timeline' });
      for (const action of actions) timeline.appendChild(renderActionItem(action, dirName, readonly));
      wrap.appendChild(panel(`任务时间线（${actions.length}）`, {}, timeline));
    }

    if (history.length > 0) {
      wrap.appendChild(panel(`最近事件（${history.length}）`, {},
        el('ul', { class: 'event-list' }, history.slice(0, 60).map((event) => el('li', { class: 'event-item', attrs: { title: `原始事件：${textZh(event.event, '')}` } },
          el('span', { class: 'event-ts', text: fmtTime(event.ts) }),
          badge(zh(EVENT_LABELS, event.event), 'muted'),
          el('span', { class: 'event-actor', text: textZh(event.actor, '') }),
          el('span', { class: 'event-detail', text: textZh(event.detail, '') }),
        ))),
      ));
    }
    return wrap;
  }

  function renderActionItem(action, dirName, readonly) {
    const statusText = zh(ACTION_STATUS, action.status);
    const rows = [];
    if (action.message) rows.push(el('p', { class: 'tl-message', text: action.message }));
    const meta = [`目标：${targetZh(action.target)}`, `来源：${action.created_by === 'ai' ? 'AI' : '人工'}`];
    if (action.created_at) meta.push(`创建：${fmtTimeFull(action.created_at)}`);
    if (action.agent) meta.push(`领取：${action.agent}`);
    if (action.claimed_at) meta.push(`领取于 ${fmtTime(action.claimed_at)}`);
    if (action.done_at) meta.push(`完成于 ${fmtTime(action.done_at)}`);
    rows.push(el('div', { class: 'tl-meta', text: meta.join(' ｜ ') }));
    if (action.note) rows.push(el('div', { class: 'tl-note', text: `备注：${action.note}` }));
    if (action.result) rows.push(el('pre', { class: 'code-block tl-result', text: JSON.stringify(action.result, null, 2) }));

    const copyClaim = !readonly && action.status === 'pending' ? actionsCommand(`claim ${action.id} --run ${dirName} --agent <角色名>`) : '';
    const copyDone = !readonly && ['pending', 'claimed'].includes(action.status) ? actionsCommand(`done ${action.id} --run ${dirName} --note "..."`) : '';

    return el('li', { class: `tl-item tl-${action.status}` },
      el('span', { class: `tl-dot dot-${statusTone(action.status) === 'ok' ? 'ok' : statusTone(action.status) === 'info' ? 'info' : statusTone(action.status) === 'err' ? 'err' : 'warn'}`, attrs: { 'aria-hidden': 'true' } }),
      el('div', { class: 'tl-body' },
        el('header', { class: 'tl-head' },
          badge(statusText, action.status === 'done' ? 'ok' : action.status === 'failed' ? 'err' : action.status === 'claimed' ? 'info' : 'warn', `原始值：${action.status}`),
          el('span', { class: 'tl-kind', text: zh(ACTION_KIND, action.kind) }),
          el('span', { class: 'tl-id muted small', text: action.id }),
          action.proposal_id ? badge(action.proposal_id, 'muted') : null,
        ),
        ...rows,
        el('div', { class: 'tl-actions' },
          copyClaim ? el('button', { class: 'link-btn', attrs: { type: 'button' }, text: '复制领取命令', onclick: () => copyText(copyClaim, '已复制领取命令') }) : null,
          copyDone ? el('button', { class: 'link-btn', attrs: { type: 'button' }, text: '复制完成命令', onclick: () => copyText(copyDone, '已复制完成命令') }) : null,
        ),
      ),
    );
  }

  /* ---------------------------------------------------------------- Modal：提建议 */

  function openSuggestion(target) {
    if (isReadonly()) {
      toast('示例批次只读，不能提交建议', 'warn');
      return;
    }
    if (!state.view) {
      toast('还没有选中批次', 'warn');
      return;
    }
    const backdrop = $('#modal-backdrop');
    const select = $('#suggestion-target');
    const message = $('#suggestion-message');
    const title = $('#modal-title');
    if (!backdrop || !select || !message) return;

    clear(select);
    select.appendChild(el('option', { value: 'run', text: '整个批次（全局建议）' }));
    const scenes = [...new Set(shotList().map((shot) => shot.scene_id).filter(Boolean))].sort();
    for (const scene of scenes) select.appendChild(el('option', { value: `scene:${scene}`, text: `场景 ${scene}` }));
    for (const shot of shotList()) {
      const label = `镜头 ${shot.shot_id}（${isNum(shot.duration_sec) ? `${shot.duration_sec}s` : '时长 —'} · ${textZh(shot.shot_size)}）`;
      select.appendChild(el('option', { value: `shot:${shot.shot_id}`, text: label }));
    }
    const wanted = target && target.scope === 'shot' && target.shot_id ? `shot:${target.shot_id}` : target && target.scope === 'scene' && target.scene_id ? `scene:${target.scene_id}` : 'run';
    if ([...select.options].some((option) => option.value === wanted)) select.value = wanted;
    if (title) title.textContent = wanted === 'run' ? '给智能体提建议（整个批次）' : `给智能体提建议 · ${wanted.replace(':', ' ')}`;
    message.value = '';
    backdrop.classList.remove('hidden');
    backdrop.setAttribute('aria-hidden', 'false');
    document.body.classList.add('modal-open');
    state.modalOpen = true;
    setTimeout(() => message.focus(), 30);
  }

  function closeSuggestion() {
    const backdrop = $('#modal-backdrop');
    if (!backdrop) return;
    backdrop.classList.add('hidden');
    backdrop.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('modal-open');
    state.modalOpen = false;
  }

  async function submitSuggestion(event) {
    event.preventDefault();
    if (isReadonly()) {
      toast('示例批次只读，不能提交建议', 'warn');
      closeSuggestion();
      return;
    }
    const select = $('#suggestion-target');
    const messageInput = $('#suggestion-message');
    const submit = $('#suggestion-form button[type="submit"]');
    if (!select || !messageInput) return;
    const message = String(messageInput.value || '').trim();
    if (!message) {
      toast('请先写清要让智能体改什么', 'warn');
      messageInput.focus();
      return;
    }
    const raw = String(select.value || 'run');
    const target = raw === 'run' ? { scope: 'run' } : raw.startsWith('shot:') ? { scope: 'shot', shot_id: raw.slice(5) } : { scope: 'scene', scene_id: raw.slice(6) };

    await runWrite(submit, '提交中…', async () => {
      const data = await api(`/api/runs/${encodeURIComponent(state.currentId)}/feedback`, { method: 'POST', body: { target, message, created_by: 'human' } });
      closeSuggestion();
      toast(`已提交给智能体：${data.action ? data.action.id : ''}（智能体用 actions.mjs list 领取）`, 'ok', 6000);
    });
  }

  /* ---------------------------------------------------------------- 写操作节流 */

  async function runWrite(button, busyText, task) {
    if (state.busy) {
      toast('上一个操作还在进行中，请稍候', 'warn', 2200);
      return;
    }
    state.busy = true;
    const originalText = button ? button.textContent : null;
    if (button) {
      button.disabled = true;
      button.textContent = busyText;
    }
    try {
      await task();
      await refreshAfterWrite();
    } catch (error) {
      toast(`操作失败：${error && error.message ? error.message : error}`, 'err', 6000);
    } finally {
      state.busy = false;
      if (button) {
        button.disabled = false;
        if (originalText !== null) button.textContent = originalText;
      }
    }
  }

  /* ---------------------------------------------------------------- Tab 切换 */

  function switchTab(tab) {
    if (!TABS.includes(tab)) return;
    state.tab = tab;
    writeUrl();
    renderTabs();
    renderContent();
  }

  /* ---------------------------------------------------------------- 事件绑定 */

  function bindEvents() {
    const select = $('#run-select');
    if (select) {
      select.addEventListener('change', () => {
        const next = select.value;
        if (next && next !== state.currentId) selectRun(next);
      });
    }

    const refresh = $('#refresh-btn');
    if (refresh) {
      refresh.addEventListener('click', async () => {
        await loadView();
        await refreshRuns({ silent: true });
        await loadHealth();
        toast('已刷新', 'ok', 1600);
      });
    }

    const tabs = $('#tabs');
    if (tabs) {
      tabs.addEventListener('click', (event) => {
        const button = event.target.closest('.tab-btn');
        if (button) switchTab(button.dataset.tab);
      });
    }

    const runList = $('#run-list');
    if (runList) {
      const activate = (event) => {
        const item = event.target.closest('[data-run-id]');
        if (!item) return;
        if (event.type === 'keydown' && event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        const runId = item.dataset.runId;
        if (runId && runId !== state.currentId) selectRun(runId);
        else if (runId) switchTab('overview');
      };
      runList.addEventListener('click', activate);
      runList.addEventListener('keydown', activate);
    }

    const modal = $('#modal-backdrop');
    if (modal) modal.addEventListener('click', (event) => { if (event.target === modal) closeSuggestion(); });
    const cancel = $('#suggestion-cancel');
    if (cancel) cancel.addEventListener('click', closeSuggestion);
    const form = $('#suggestion-form');
    if (form) form.addEventListener('submit', submitSuggestion);

    const projectForm = $('#project-form');
    if (projectForm) projectForm.addEventListener('submit', submitProject);
    const projectCancel = $('#project-cancel');
    if (projectCancel) projectCancel.addEventListener('click', closeProjectModal);
    const projectBackdrop = $('#project-modal-backdrop');
    if (projectBackdrop) projectBackdrop.addEventListener('click', (event) => { if (event.target === projectBackdrop) closeProjectModal(); });
    const dryToggle = $('#project-dry-run');
    if (dryToggle) dryToggle.addEventListener('change', () => { const wrap = $('#project-real-fields'); if (wrap) wrap.classList.toggle('hidden', dryToggle.checked); });
    const hongguoToggle = $('#project-platform-hongguo');
    if (hongguoToggle) hongguoToggle.addEventListener('change', () => { const wrap = $('#project-episode-fields'); if (wrap) wrap.classList.toggle('hidden', !hongguoToggle.checked); });

    const realForm = $('#real-call-form');
    if (realForm) realForm.addEventListener('submit', submitRealCall);
    const realCancel = $('#real-cancel');
    if (realCancel) realCancel.addEventListener('click', closeRealCallModal);
    const realBackdrop = $('#real-modal-backdrop');
    if (realBackdrop) realBackdrop.addEventListener('click', (event) => { if (event.target === realBackdrop) closeRealCallModal(); });
    const jobsClose = $('#jobs-close');
    if (jobsClose) jobsClose.addEventListener('click', () => { state.jobsOpen = false; renderJobsDrawer(); });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && state.modalOpen) closeSuggestion();
      if (event.key === 'Escape' && state.projectModalOpen) closeProjectModal();
    });

    window.addEventListener('popstate', () => {
      const url = readUrl();
      if (url.tab && TABS.includes(url.tab)) state.tab = url.tab;
      if (url.run && url.run !== state.currentId) selectRun(url.run);
      else {
        renderTabs();
        renderContent();
      }
    });
  }

  /* ---------------------------------------------------------------- 启动 */

  function boot() {
    const brandTitle = document.querySelector('.brand-title');
    const brandSub = document.querySelector('.brand-sub');
    if (brandTitle) brandTitle.textContent = APP_NAME;
    if (brandSub) brandSub.textContent = APP_TAGLINE;
    const url = readUrl();
    if (url.tab && TABS.includes(url.tab)) state.tab = url.tab;
    bindEvents();
    renderFooter();
    renderAll();
    loadHealth();
    refreshRuns({ initial: true, preferredRun: url.run });
    loadJobsForRun({ silent: true });
    state.pollTimer = setInterval(pollTick, POLL_MS);
    state.listPollTimer = setInterval(() => refreshRuns({ silent: true }), LIST_POLL_MS);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
