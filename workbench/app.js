/* =============================================================================
 * workbench/app.js — autoflow-ai-deepwrite-video 本地工作台前端
 * 原生 JS，零依赖、零构建；DOM 全部按 workbench/index.html 的 id/class 填充。
 * 协议：references/workbench.md（API §4、UI §7）
 * 数据来源：GET /api/runs、/api/runs/:id、/api/health；写操作直接 POST 并刷新。
 * 刷新策略：3 秒轮询当前 run（用户正在编辑表单时跳过内容重绘，不覆盖输入）。
 * ========================================================================== */
(() => {
  'use strict';

  /* ---------------------------------------------------------------- 常量 */

  const POLL_MS = 3000;
  const LIST_POLL_MS = 15000;
  const TABS = ['overview', 'shots', 'review', 'proposals', 'publish', 'log'];
  const STAGE_ORDER = ['G0_brief', 'S1_script', 'S2_storyboard', 'S3_assets', 'S4_review', 'S5_publish'];
  const STAGE_LABEL = {
    G0_brief: 'G0 需求',
    S1_script: 'S1 剧本',
    S2_storyboard: 'S2 分镜',
    S3_assets: 'S3 出片',
    S4_review: 'S4 自检',
    S5_publish: 'S5 发布',
  };
  const GATE_LABEL = {
    G0_brief: 'G0 需求',
    G1_script: 'G1 剧本',
    G2_storyboard: 'G2 分镜',
    G3_assets: 'G3 出片',
    G4_review: 'G4 自检',
    G5_publish: 'G5 发布',
  };
  const SEVERITIES = ['high', 'medium', 'low'];
  const SEVERITY_LABEL = { high: '高', medium: '中', low: '低' };
  const ACTION_STATUS = {
    pending: { text: '待执行', tone: 'warn' },
    claimed: { text: '执行中', tone: 'info' },
    done: { text: '已完成', tone: 'ok' },
    failed: { text: '失败', tone: 'err' },
    rejected: { text: '已驳回', tone: 'muted' },
  };
  const KIND_LABEL = {
    human_suggestion: '人工建议',
    ai_review_request: 'AI 检查请求',
    proposal_decision: '提案决策',
    regen_request: '重出请求',
    publish_request: '发布请求',
  };
  const PROPOSAL_STATUS = {
    proposed: { text: '待复核', tone: 'warn' },
    approved: { text: '已通过', tone: 'info' },
    rejected: { text: '已驳回', tone: 'muted' },
    applied: { text: '已应用', tone: 'ok' },
  };
  const PROPOSAL_ACTION = {
    regen_shot: '重出镜头',
    rewrite_script: '改剧本',
    fix_prompt: '修提示词',
    reorder_shots: '调镜头顺序',
    publish_fix: '修发布包',
  };
  const TONE_CLASS = { ok: 'badge-ok', warn: 'badge-warn', err: 'badge-err', info: 'badge-info', muted: 'badge-muted' };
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
    modalOpen: false,
    busy: false,
    pollTimer: null,
    listPollTimer: null,
    fallbackTried: false,
  };

  let viewToken = 0;
  let healthTick = 0;

  /* ---------------------------------------------------------------- 小工具 */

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
      else if (key === 'html') node.innerHTML = value;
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

  function badge(text, tone = 'muted', extraClass = '') {
    return el('span', { class: `badge ${TONE_CLASS[tone] || TONE_CLASS.muted} ${extraClass}`.trim(), text });
  }

  const pad2 = (n) => String(n).padStart(2, '0');
  const fmtNum = (value, fallback = '—') => (Number.isFinite(Number(value)) ? String(Number(value)) : fallback);
  const fmtCny = (value) => `¥${(Number(value) || 0).toFixed(2)}`;
  const fmtSec = (value) => (Number.isFinite(Number(value)) ? `${Number(value)}s` : '—');
  const clip = (value, max = 120) => {
    const text = String(value ?? '');
    return text.length > max ? `${text.slice(0, max)}…` : text;
  };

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

  function shortPath(value) {
    const text = String(value ?? '');
    return text.length > 46 ? `…${text.slice(-46)}` : text;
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
      if (!response.ok) {
        throw new Error((data && data.error) || `HTTP ${response.status} ${response.statusText}`);
      }
      if (data && data.ok === false) throw new Error(data.error || '接口返回异常');
      return data ?? {};
    } finally {
      clearTimeout(timer);
    }
  }

  /* ---------------------------------------------------------------- toast */

  function toast(message, tone = 'info', ms = 4200) {
    const box = $('#toast-container');
    if (!box) return;
    const node = el('div', { class: `toast toast-${tone}`, role: 'status' });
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

  /* ---------------------------------------------------------------- 路径/命令 */

  function fileUrl(relPath) {
    if (!state.currentId) return '#';
    const encoded = String(relPath)
      .split('/')
      .map((segment) => encodeURIComponent(segment))
      .join('/');
    return `/files/${encodeURIComponent(state.currentId)}/${encoded}`;
  }

  function assetRoot() {
    return (state.view && state.view.server && state.view.server.asset_root) || '.';
  }

  function actionsCommand(rest) {
    const root = String(assetRoot()).replace(/\//g, '\\');
    return `node "${root}\\scripts\\actions.mjs" ${rest}`;
  }

  function humanRunId() {
    if (!state.view) return state.currentId || '';
    return state.view.run_id || state.view.id || state.currentId || '';
  }

  /* ---------------------------------------------------------------- 编辑态/URL */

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
      /* file:// 等环境忽略 */
    }
  }

  function updateTitle() {
    const title = state.view && state.view.title;
    const runId = humanRunId();
    const dirId = state.currentId;
    const dirSuffix = dirId && dirId !== runId ? ` (${dirId})` : '';
    document.title = title && runId ? `${title} · ${runId}${dirSuffix} · 本地工作台` : '本地工作台 · autoflow-ai-deepwrite-video';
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
      if (!silent) toast(`读取 run 列表失败：${error.message}`, 'err');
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
    } catch (error) {
      if (token !== viewToken) return;
      state.viewError = error.message;
      if (!silent && !initial) toast(`刷新失败：${error.message}`, 'err');
      if (initial && !state.fallbackTried) {
        const fallback = state.runs.find((run) => run.id !== state.currentId);
        state.fallbackTried = true;
        if (fallback) {
          toast(`run ${state.currentId} 读取失败，已切到 ${fallback.id}`, 'warn');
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
    const previous = select.value;
    clear(select);
    if (state.runs.length === 0) {
      select.appendChild(el('option', { value: '', text: state.runsLoaded ? '（没有可用 run）' : '读取中…', disabled: true }));
      select.value = '';
      return;
    }
    for (const run of state.runs) {
      const pending = run.workbench && run.workbench.pending ? run.workbench.pending : 0;
      const label = `${run.title || run.id} · ${run.id}${pending ? `（${pending} 待办）` : ''}`;
      select.appendChild(el('option', { value: run.id, text: label }));
    }
    select.value = state.currentId && state.runs.some((run) => run.id === state.currentId) ? state.currentId : state.runs[0].id;
  }

  function renderTopbar() {
    const view = state.view;
    const badges = clear($('#topbar-badges'));
    const metrics = clear($('#topbar-metrics'));

    if (!view) {
      badges.appendChild(badge('读取中…', 'muted'));
      return;
    }
    const summary = view.run && view.run.gate ? view.run.gate : {};
    const verdict = (view.review && view.review.verdict) || summary.G4_review || (view.summary && view.summary.verdict) || null;
    const ok = view.summary && typeof view.summary.ok === 'boolean' ? view.summary.ok : verdict === 'pass';
    const dryRun = view.brief && typeof view.brief.dry_run === 'boolean' ? view.brief.dry_run : view.run && view.run.dry_run;
    const highIssues = view.review && Array.isArray(view.review.issues) ? view.review.issues.filter((issue) => issue && issue.severity === 'high').length : 0;

    badges.appendChild(verdict ? badge(verdict === 'pass' ? '✓ PASS' : `! ${verdict.toUpperCase()}`, verdict === 'pass' ? 'ok' : 'warn') : badge('未自检', 'muted'));
    badges.appendChild(ok ? badge('ok=true', 'ok') : badge('ok=false', 'warn'));
    if (typeof dryRun === 'boolean') badges.appendChild(badge(dryRun ? 'dry_run' : '真实出片', dryRun ? 'info' : 'err'));
    if (view.source) badges.appendChild(badge(view.source === 'examples' ? '示例 run' : '运行 run', 'muted'));
    if (highIssues > 0) badges.appendChild(badge(`high ${highIssues}`, 'err'));

    const brief = view.brief || {};
    const budget = (view.run && view.run.budget) || (view.summary && view.summary.budget) || { cap_cny: brief.budget_cny, spent_cny: 0, est_cny: 0 };
    const cap = Number(budget.cap_cny || brief.budget_cny || 0);
    const spent = Number(budget.spent_cny || 0);
    const est = Number(budget.est_cny || 0);
    const ratio = cap > 0 ? Math.min(100, Math.round((Number(budget.spent_cny || est) / cap) * 100)) : 0;

    metrics.appendChild(metricItem('时长', fmtSec(brief.duration_sec ?? (view.shots && view.shots.merged && view.shots.merged.total_duration_sec))));
    metrics.appendChild(metricItem('镜头', fmtNum(view.shots && view.shots.list ? view.shots.list.length : null)));
    metrics.appendChild(
      el('div', { class: 'metric metric-budget' },
        el('span', { class: 'metric-label', text: '预算' }),
        el('span', { class: 'metric-value', text: `${fmtCny(spent)} / ${fmtCny(cap)}` }),
        el('span', { class: 'budget-mini', attrs: { title: `预估 ${fmtCny(est)}，上限 ${fmtCny(cap)}` } },
          el('span', { class: 'budget-mini-fill' + (ratio >= 80 ? ' is-hot' : ''), attrs: { style: `width:${ratio}%` } }),
        ),
      ),
    );

    const refresh = $('#refresh-time');
    if (refresh) refresh.textContent = state.lastRefresh ? `刷新 ${fmtClock(state.lastRefresh)}` : '—';
  }

  function metricItem(label, value) {
    return el('div', { class: 'metric' },
      el('span', { class: 'metric-label', text: label }),
      el('span', { class: 'metric-value', text: value }),
    );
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
      const pending = run.workbench ? run.workbench.pending : 0;
      const claimed = run.workbench ? run.workbench.claimed : 0;
      const item = el('li', {
        class: `run-item${run.id === state.currentId ? ' active' : ''}`,
        dataset: { runId: run.id },
        attrs: { title: `${run.title || run.id}\n${run.rel_dir || ''}`, tabindex: '0', role: 'button' },
      },
        el('span', { class: `run-dot dot-${runTone(run)}`, attrs: { 'aria-hidden': 'true' } }),
        el('div', { class: 'run-item-main' },
          el('div', { class: 'run-item-title', text: run.title || run.id }),
          el('div', { class: 'run-item-meta' },
            el('span', { text: run.id }),
            el('span', { text: '·' }),
            el('span', { text: `${fmtNum(run.shots)} 镜` }),
            el('span', { text: '·' }),
            el('span', { text: fmtSec(run.duration_sec) }),
          ),
        ),
        el('div', { class: 'run-item-side' },
          pending > 0 ? badge(String(pending), 'warn', 'run-pending') : null,
          claimed > 0 ? badge(`${claimed}…`, 'info', 'run-pending') : null,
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

  function renderStepper() {
    const list = clear($('#stage-stepper'));
    const view = state.view;
    const stages = (view && ((view.run && view.run.stages) || (view.summary && view.summary.stages))) || [];
    const byId = new Map(stages.map((stage) => [stage && stage.id, stage || {}]));
    for (const id of STAGE_ORDER) {
      const stage = byId.get(id) || { status: 'pending' };
      const status = String(stage.status || 'pending');
      list.appendChild(
        el('li', { class: `step step-${status}`, dataset: { stage: id } },
          el('span', { class: 'step-dot', attrs: { 'aria-hidden': 'true' } }),
          el('span', { class: 'step-label', text: STAGE_LABEL[id] || id }),
          el('span', { class: 'step-status', text: status, attrs: { title: stage.detail || '' } }),
        ),
      );
    }
    renderGateList();
  }

  function renderGateList() {
    const box = clear($('#gate-list'));
    const view = state.view;
    if (!view) return;
    const gate = (view.run && view.run.gate) || (view.summary && view.summary.gate) || {};
    const keys = Object.keys(GATE_LABEL).filter((key) => Object.prototype.hasOwnProperty.call(gate, key));
    if (keys.length === 0) {
      box.appendChild(el('div', { class: 'muted small', text: '暂无 gate 记录（run.json 未写入）' }));
      return;
    }
    for (const key of keys) {
      const value = String(gate[key]);
      const tone = value === 'pass' ? 'ok' : value === 'revise' || value === 'blocked' ? 'warn' : value === 'fail' ? 'err' : 'muted';
      box.appendChild(
        el('div', { class: 'gate-row', dataset: { gate: key } },
          el('span', { class: 'gate-label', text: GATE_LABEL[key] }),
          badge(value, tone),
        ),
      );
    }
  }

  function renderQueueMini() {
    const box = clear($('#queue-mini'));
    const view = state.view;
    if (!view) {
      box.appendChild(el('div', { class: 'muted small', text: '等待 run 数据…' }));
      return;
    }
    const actions = (view.workbench && view.workbench.queue && Array.isArray(view.workbench.queue.actions)) ? view.workbench.queue.actions : [];
    const proposals = (view.workbench && view.workbench.proposals && Array.isArray(view.workbench.proposals.items)) ? view.workbench.proposals.items : [];
    const counts = {
      pending: actions.filter((action) => action.status === 'pending').length,
      claimed: actions.filter((action) => action.status === 'claimed').length,
      done: actions.filter((action) => action.status === 'done').length,
      failed: actions.filter((action) => action.status === 'failed').length,
      proposed: proposals.filter((item) => item.status === 'proposed').length,
    };

    box.appendChild(
      el('div', { class: 'queue-counts' },
        queueCount(counts.pending, '待执行', 'warn'),
        queueCount(counts.claimed, '执行中', 'info'),
        queueCount(counts.done, '已完成', 'ok'),
      ),
    );
    box.appendChild(
      el('div', { class: 'queue-proposals' },
        el('span', { class: 'muted small', text: '优化建议待复核' }),
        badge(String(counts.proposed), counts.proposed > 0 ? 'warn' : 'muted'),
        el('button', { class: 'link-btn', attrs: { type: 'button' }, text: '去处理 →', onclick: () => switchTab('proposals') }),
      ),
    );

    const active = actions.filter((action) => action.status === 'pending' || action.status === 'claimed').slice(0, 3);
    if (active.length === 0) {
      box.appendChild(el('div', { class: 'queue-empty muted small', text: '队列为空。在分镜卡「提建议」或自检页「让 AI 检查本轮」。' }));
      return;
    }
    const list = el('ul', { class: 'queue-list' });
    for (const action of active) {
      list.appendChild(
        el('li', { class: 'queue-item', attrs: { title: action.message || '' }, onclick: () => switchTab('log') },
          el('span', { class: `queue-dot dot-${action.status === 'claimed' ? 'info' : 'warn'}`, attrs: { 'aria-hidden': 'true' } }),
          el('span', { class: 'queue-text', text: `${KIND_LABEL[action.kind] || action.kind} · ${targetLabel(action.target)}` }),
        ),
      );
    }
    box.appendChild(list);
  }

  function queueCount(value, label, tone) {
    return el('div', { class: `queue-count queue-count-${tone}` },
      el('b', { text: String(value) }),
      el('span', { text: label }),
    );
  }

  function targetLabel(target) {
    if (!target || typeof target !== 'object') return '整个 run';
    if (target.shot_id) return `镜头 ${target.shot_id}`;
    if (target.scene_id) return `场景 ${target.scene_id}`;
    if (target.stage) return `阶段 ${target.stage}`;
    return '整个 run';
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
        health.textContent = `服务 v${h.version} · ${h.runs} 个 run · 根目录 ${shortPath(h.root)} · 最后事件 ${h.last_event_at ? fmtTime(h.last_event_at) : '—'}`;
      }
      if (dot) {
        dot.className = 'conn-dot conn-on';
        dot.title = '轮询正常';
      }
    } else {
      if (health) health.textContent = '连接中…';
      if (dot) dot.className = 'conn-dot';
    }
    if (poll) poll.textContent = '轮询 3s';
  }

  function renderTabs() {
    for (const button of document.querySelectorAll('#tabs .tab-btn')) {
      const active = button.dataset.tab === state.tab;
      button.classList.toggle('active', active);
      button.setAttribute('aria-selected', active ? 'true' : 'false');
    }
    const source = $('#view-source');
    if (source && state.view) {
      source.textContent = `数据源 ${state.view.rel_dir || state.currentId} · ${state.view.source || ''}`;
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
      box.appendChild(errorCard('读取 run 失败', state.viewError, () => loadView({ initial: true })));
      return;
    }
    if (!state.view) {
      box.appendChild(el('div', { class: 'loading-card', text: '正在读取 run 工件…' }));
      return;
    }
    const renderers = {
      overview: renderOverview,
      shots: renderShots,
      review: renderReview,
      proposals: renderProposals,
      publish: renderPublish,
      log: renderLog,
    };
    const renderer = renderers[state.tab] || renderOverview;
    try {
      box.appendChild(renderer());
    } catch (error) {
      box.appendChild(errorCard('页面渲染失败', error && error.message ? error.message : String(error)));
    }
  }

  function renderNoRun() {
    const card = el('div', { class: 'empty empty-lg' },
      el('div', { class: 'empty-icon', text: '🎬' }),
      el('h2', { class: 'empty-title', text: '还没有可用的 run' }),
      el('p', { class: 'empty-hint', text: '工作台扫描 <root>/runs/* 与 <root>/examples/*。先用脚手架生成一个 run，或把已有 run 目录放进 runs/：' }),
      el('pre', { class: 'empty-code', text: 'node scripts/scaffold-run.mjs --brief briefs/demo-001.brief.json --out runs/20261216-demo\nnode scripts/workbench.mjs --root . --port 7777' }),
      el('p', { class: 'empty-hint muted', text: '本仓库自带演示数据：examples/demo-run（用 --root . 启动即可看到）。' }),
    );
    return card;
  }

  function errorCard(title, message, retry) {
    return el('div', { class: 'empty empty-lg' },
      el('div', { class: 'empty-icon', text: '⚠️' }),
      el('h2', { class: 'empty-title', text: title }),
      el('p', { class: 'empty-hint', text: message || '未知错误' }),
      el('div', { class: 'empty-actions' },
        el('button', { class: 'primary-btn', attrs: { type: 'button' }, text: '重试', onclick: retry || (() => loadView({ initial: true })) }),
        el('button', { class: 'ghost-btn', attrs: { type: 'button' }, text: '刷新 run 列表', onclick: () => refreshRuns() }),
      ),
    );
  }

  /* ---------------------------------------------------------------- 渲染：公共块 */

  function panel(title, { tools = [], className = '' } = {}, ...body) {
    const head = el('header', { class: 'panel-head' }, el('h3', { class: 'panel-title', text: title }));
    if (tools.length > 0) head.appendChild(el('div', { class: 'panel-tools' }, tools));
    return el('section', { class: `panel ${className}`.trim() }, head, el('div', { class: 'panel-body' }, body));
  }

  function kvRows(rows) {
    const dl = el('dl', { class: 'kv' });
    for (const row of rows) {
      if (!row) continue;
      dl.appendChild(el('div', { class: 'kv-row' },
        el('dt', { class: 'kv-k', text: row[0] }),
        el('dd', { class: 'kv-v', text: row[1] === undefined || row[1] === null || row[1] === '' ? '—' : String(row[1]) }),
      ));
    }
    return dl;
  }

  function dataTable(headers, rows, { className = '' } = {}) {
    const wrap = el('div', { class: 'table-wrap' });
    const table = el('table', { class: `table ${className}`.trim() });
    const thead = el('thead', {}, el('tr', {}, headers.map((header) => el('th', { text: header }))));
    const tbody = el('tbody');
    for (const row of rows) {
      tbody.appendChild(el('tr', {}, row.map((cell) => el('td', {}, cell instanceof Node ? cell : String(cell ?? '—')))));
    }
    table.appendChild(thead);
    table.appendChild(tbody);
    wrap.appendChild(table);
    return wrap;
  }

  function chips(options, activeValue, onPick, counts = null) {
    const row = el('div', { class: 'chips', attrs: { role: 'group' } });
    for (const option of options) {
      const isActive = option.value === activeValue;
      const count = counts && counts[option.value];
      const label = count === undefined ? option.label : `${option.label}${count !== null && count !== undefined ? ` ${count}` : ''}`;
      row.appendChild(el('button', {
        class: `chip${isActive ? ' active' : ''}`,
        attrs: { type: 'button' },
        dataset: { value: option.value },
        text: label,
        onclick: () => onPick(option.value),
      }));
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

  function fileLink(rel, label, exists = null) {
    const ok = exists === null ? fileExistsSet().has(rel) : exists;
    if (!ok) return el('span', { class: 'file-missing', text: `${label}（缺）` });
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

    const topGrid = el('div', { class: 'card-grid two' });
    topGrid.appendChild(panel('输入 brief', {}, kvRows([
      ['标题', brief.title],
      ['runId', brief.runId || view.run_id],
      ['选题', brief.topic],
      ['画幅 / 平台', `${brief.aspect || '—'} / ${brief.platform || '—'}`],
      ['语言 / 受众', `${brief.language || '—'} / ${brief.audience || '—'}`],
      ['目标时长', fmtSec(brief.duration_sec)],
      ['预算', fmtCny(brief.budget_cny)],
      ['dry_run', typeof brief.dry_run === 'boolean' ? String(brief.dry_run) : '—'],
      ['风格', brief.style],
      ['一句话灵感', brief.logline_hint],
    ])));
    topGrid.appendChild(panel('剧本概要', {}, [
      el('p', { class: 'logline', text: script.logline || '（10-script.json 缺失：剧本尚未产出）' }),
      script.synopsis ? el('p', { class: 'synopsis', text: script.synopsis }) : null,
      el('div', { class: 'chips' },
        script.genre ? badge(script.genre, 'info') : null,
        script.tone ? badge(script.tone, 'muted') : null,
        run.mode ? badge(`mode: ${run.mode}`, 'muted') : null,
        merged ? badge(`${fmtNum(merged.scene_count)} 场 / ${fmtNum(merged.shot_count)} 镜`, 'muted') : null,
      ),
      el('div', { class: 'panel-links' },
        fileLink('10-script.json', '10-script.json'),
        fileLink('10-script.md', '10-script.md'),
        fileLink('20-shots.json', '20-shots.json'),
      ),
    ]));
    wrap.appendChild(topGrid);

    wrap.appendChild(panel(`人物（${Array.isArray(script.characters) ? script.characters.length : 0}）`, {},
      Array.isArray(script.characters) && script.characters.length > 0
        ? el('div', { class: 'char-grid' }, script.characters.map((character) => el('article', { class: 'char-card' },
          el('h4', { class: 'char-name', text: character.name || '未命名' }),
          kvRows([
            ['want', character.want],
            ['need', character.need],
            ['arc', character.arc],
          ]),
        )))
        : emptyState('还没有人物', '10-script.json 的 characters 为空或文件缺失。'),
    ));

    wrap.appendChild(renderScenesPanel(script.scenes));

    const bottomGrid = el('div', { class: 'card-grid two' });
    bottomGrid.appendChild(renderBudgetPanel(run, summary, brief, view.manifest));
    bottomGrid.appendChild(renderGatePanel(run, summary));
    wrap.appendChild(bottomGrid);

    wrap.appendChild(renderArtifactsPanel());
    wrap.appendChild(renderSummaryPanel(summary));
    return wrap;
  }

  function heroCard(brief, run, summary, merged) {
    const gates = run.gate || summary.gate || {};
    const verdict = (state.view.review && state.view.review.verdict) || gates.G4_review || summary.verdict || null;
    const totalDuration = brief.duration_sec ?? (merged && merged.total_duration_sec);
    const shotCount = (merged && merged.shot_count)
      || (state.view.shots && Array.isArray(state.view.shots.list) ? state.view.shots.list.length : null);
    const sceneCount = (merged && merged.scene_count)
      || (state.view.shots && Array.isArray(state.view.shots.scenes) ? state.view.shots.scenes.length : null);
    const actions = el('div', { class: 'hero-actions' },
      el('button', { class: 'primary-btn', attrs: { type: 'button' }, text: '给 Agent 提建议', onclick: () => openSuggestion({ scope: 'run' }) }),
      el('button', { class: 'ghost-btn', attrs: { type: 'button' }, text: '重新拉取', onclick: () => { loadView(); refreshRuns({ silent: true }); toast('正在刷新…', 'info', 1500); } }),
    );
    return el('section', { class: 'hero' },
      el('div', { class: 'hero-main' },
        el('div', { class: 'hero-kicker', text: `${state.view.source === 'examples' ? '示例 run' : '运行 run'} · ${state.view.rel_dir || ''}` }),
        el('h1', { class: 'hero-title', text: brief.title || state.view.title || state.view.id }),
        el('div', { class: 'hero-badges' },
          verdict ? badge(verdict === 'pass' ? '✓ 自检通过' : `! 自检 ${verdict}`, verdict === 'pass' ? 'ok' : 'warn') : badge('未自检', 'muted'),
          typeof brief.dry_run === 'boolean' ? badge(brief.dry_run ? 'dry_run（mock 素材）' : '真实出片', brief.dry_run ? 'info' : 'err') : null,
          badge(`${fmtSec(totalDuration)} · ${fmtNum(sceneCount)} 场 / ${fmtNum(shotCount)} 镜`, 'muted'),
        ),
        el('div', { class: 'hero-meta' },
          el('span', { text: `runId ${humanRunId()}` }),
          el('span', { text: '·' }),
          el('span', { text: `更新 ${state.view.updated_at || '—'}` }),
          el('span', { text: '·' }),
          el('span', { text: `${Array.isArray(state.view.files) ? state.view.files.length : 0} 个文件` }),
        ),
      ),
      actions,
    );
  }

  function renderScenesPanel(scenes) {
    const list = Array.isArray(scenes) ? scenes : [];
    if (list.length === 0) return panel('场次', {}, emptyState('还没有场次', '10-script.json 的 scenes 为空或文件缺失。'));
    return panel(`场次（${list.length}）`, { className: 'panel-wide' },
      dataTable(
        ['#', '场景', '地点', '时间', '目标', '冲突', '价值转变', '预估', '节拍'],
        list.map((scene, index) => [
          String(index + 1),
          scene.scene_id || '—',
          scene.location || '—',
          scene.time || '—',
          scene.goal || '—',
          scene.conflict || '—',
          scene.value_shift || '—',
          fmtSec(scene.est_sec),
          Array.isArray(scene.beats) ? scene.beats.join(' / ') : '—',
        ]),
        { className: 'table-scenes' },
      ),
    );
  }

  function renderBudgetPanel(run, summary, brief, manifest) {
    const budget = run.budget || summary.budget || {};
    const cap = Number(budget.cap_cny ?? brief.budget_cny ?? 0);
    const spent = Number(budget.spent_cny ?? 0);
    const est = Number(budget.est_cny ?? 0);
    const base = spent > 0 ? spent : est;
    const ratio = cap > 0 ? Math.min(100, Math.round((base / cap) * 100)) : 0;
    const stopLine = cap * 0.8;
    const over = base > stopLine;
    return panel('预算与成本', {}, [
      el('div', { class: 'budget-line' },
        el('div', { class: 'budget-line-main' },
          el('span', { class: 'budget-big', text: fmtCny(spent) }),
          el('span', { class: 'muted', text: `/ 上限 ${fmtCny(cap)}` }),
        ),
        badge(over ? `超熔断线 ${fmtCny(stopLine)}` : `熔断线 ${fmtCny(stopLine)}`, over ? 'warn' : 'ok'),
      ),
      el('div', { class: 'budget-bar' },
        el('div', { class: 'budget-fill' + (ratio >= 80 ? ' is-hot' : ''), attrs: { style: `width:${ratio}%` } }),
        el('div', { class: 'budget-stop', attrs: { style: 'left:80%', title: '80% 熔断线' } }),
      ),
      kvRows([
        ['实际消耗', fmtCny(spent)],
        ['预估成本', fmtCny(est)],
        ['dry_run', brief.dry_run ? '是（不真实扣费）' : '否'],
        ['素材合计', manifest ? fmtCny(manifest.total_cost_cny) : '—'],
      ]),
      el('p', { class: 'hint', text: '规则：预估/实际超过预算 80% 时 S3 停止新生成；dry_run 下只告警不熔断（实际成本 0）。' }),
    ]);
  }

  function renderGatePanel(run, summary) {
    const gate = run.gate || summary.gate || {};
    const stages = run.stages || summary.stages || [];
    const rows = Object.keys(GATE_LABEL).map((key) => {
      const value = gate[key] ?? 'pending';
      const tone = value === 'pass' ? 'ok' : value === 'revise' || value === 'blocked' ? 'warn' : value === 'fail' ? 'err' : 'muted';
      return [GATE_LABEL[key], badge(String(value), tone)];
    });
    return panel('门禁与阶段', {}, [
      el('div', { class: 'gate-table' }, rows.map((row) => el('div', { class: 'gate-table-row' }, el('span', { text: row[0] }), row[1]))),
      stages.length > 0
        ? el('div', { class: 'stage-detail' }, stages.map((stage) => el('div', { class: 'stage-detail-row' },
          el('span', { class: `step-dot dot-${stage.status === 'done' ? 'ok' : stage.status === 'failed' ? 'err' : stage.status === 'skipped' ? 'muted' : 'warn'}`, attrs: { 'aria-hidden': 'true' } }),
          el('span', { class: 'stage-detail-name', text: STAGE_LABEL[stage.id] || stage.id }),
          badge(String(stage.status || 'pending'), stage.status === 'done' ? 'ok' : stage.status === 'failed' ? 'err' : 'muted'),
          el('span', { class: 'stage-detail-note muted', text: stage.detail || stage.agent || '' }),
        )))
        : null,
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
    return panel('终态摘要（99-summary.json）', {}, [
      el('div', { class: 'chips' },
        badge(`ok=${summary.ok}`, summary.ok ? 'ok' : 'warn'),
        badge(`verdict=${summary.verdict || '—'}`, summary.verdict === 'pass' ? 'ok' : 'warn'),
        badge(`场景 ${fmtNum(counts.scenes)}`, 'muted'),
        badge(`镜头 ${fmtNum(counts.shots)}`, 'muted'),
        badge(`失败 ${fmtNum(counts.shots_failed)}`, Number(counts.shots_failed) > 0 ? 'err' : 'muted'),
      ),
      limits.length > 0
        ? el('details', { class: 'details' },
          el('summary', { text: `已知限制（${limits.length}）` }),
          el('ul', { class: 'bullets' }, limits.map((limit) => el('li', { text: limit }))),
        )
        : null,
    ]);
  }

  /* ---------------------------------------------------------------- Tab：分镜预览 */

  function renderShots() {
    const view = state.view;
    const shots = (view.shots && Array.isArray(view.shots.list)) ? view.shots.list : [];
    const manifest = view.manifest || null;
    const manifestMap = new Map(((manifest && manifest.shots) || []).map((shot) => [shot.shot_id, shot]));
    const videos = view.videos || {};
    const dryRun = Boolean((view.brief && view.brief.dry_run) || (manifest && manifest.dry_run));

    const wrap = el('div', { class: 'tab-body' });
    const scenes = [...new Set(shots.map((shot) => shot.scene_id).filter(Boolean))].sort();
    const statuses = ['ok', 'mock', 'failed'];

    const sceneCounts = { all: shots.length };
    for (const scene of scenes) sceneCounts[scene] = shots.filter((shot) => shot.scene_id === scene).length;
    const statusCounts = { all: shots.length };
    for (const status of statuses) statusCounts[status] = shots.filter((shot) => (manifestMap.get(shot.shot_id) || {}).status === status).length;

    const filtered = shots.filter((shot) => {
      const status = (manifestMap.get(shot.shot_id) || {}).status;
      if (state.sceneFilter !== 'all' && shot.scene_id !== state.sceneFilter) return false;
      if (state.shotStatus !== 'all' && status !== state.shotStatus) return false;
      return true;
    });

    const toolbar = el('div', { class: 'toolbar' },
      el('div', { class: 'toolbar-group' },
        el('span', { class: 'toolbar-label', text: '场景' }),
        chips([{ value: 'all', label: '全部' }, ...scenes.map((scene) => ({ value: scene, label: scene }))], state.sceneFilter, (value) => {
          state.sceneFilter = value;
          renderContent();
        }, sceneCounts),
      ),
      el('div', { class: 'toolbar-group' },
        el('span', { class: 'toolbar-label', text: '状态' }),
        chips([{ value: 'all', label: '全部' }, ...statuses.map((status) => ({ value: status, label: status }))], state.shotStatus, (value) => {
          state.shotStatus = value;
          renderContent();
        }, statusCounts),
      ),
      el('div', { class: 'toolbar-info' },
        el('span', { class: 'muted', text: `${filtered.length} / ${shots.length} 镜` }),
        dryRun ? badge('dry_run：无真实 mp4，显示占位与生成命令', 'info') : null,
      ),
    );
    wrap.appendChild(toolbar);

    if (shots.length === 0) {
      wrap.appendChild(emptyState('还没有分镜', '20-shots.json 缺失或为空。先跑 S2 分镜阶段，或在 runs/<runId>/20-shots/ 放 scene-*.json。', [
        el('button', { class: 'primary-btn', attrs: { type: 'button' }, text: '给 Agent 提建议', onclick: () => openSuggestion({ scope: 'run' }) }),
      ]));
      return wrap;
    }

    const grid = el('div', { class: 'shot-grid' });
    for (const shot of filtered) {
      grid.appendChild(renderShotCard(shot, manifestMap.get(shot.shot_id), videos[shot.shot_id], dryRun));
    }
    wrap.appendChild(grid);
    return wrap;
  }

  function renderShotCard(shot, manifestShot, videoUrl, dryRun) {
    const status = (manifestShot && manifestShot.status) || null;
    const statusTone = status === 'ok' ? 'ok' : status === 'mock' ? 'info' : status === 'failed' ? 'err' : 'muted';
    const cost = manifestShot ? manifestShot.cost_cny : shot.est_cost_cny;
    const commandHint = manifestShot && manifestShot.command_hint;
    const outputPath = (manifestShot && manifestShot.output_path) || '';

    const media = videoUrl
      ? el('video', { class: 'shot-video', attrs: { controls: true, preload: 'metadata', playsinline: true, src: videoUrl } })
      : el('div', { class: 'shot-placeholder' },
        el('div', { class: 'shot-placeholder-icon', text: '🎬' }),
        el('div', { class: 'shot-placeholder-title', text: dryRun ? 'dry_run 占位 · 未生成 mp4' : '尚未生成视频' }),
        el('div', { class: 'shot-placeholder-path', text: outputPath ? clip(outputPath, 58) : 'output_path 缺失' }),
        commandHint
          ? el('details', { class: 'shot-cmd' },
            el('summary', { text: '生成命令' }),
            el('pre', { class: 'code-block', text: commandHint }),
            el('button', {
              class: 'link-btn',
              attrs: { type: 'button' },
              text: '复制命令',
              onclick: (event) => {
                event.stopPropagation();
                copyText(commandHint, `已复制 ${shot.shot_id} 的生成命令`);
              },
            }),
          )
          : el('div', { class: 'muted small', text: 'manifest.command 缺失' }),
      );

    const metaBits = [];
    if (shot.camera) metaBits.push(`运镜 ${shot.camera}`);
    if (shot.dialogue) metaBits.push(`台词：${shot.dialogue}`);
    if (shot.sfx) metaBits.push(`音效：${shot.sfx}`);
    if (shot.bgm_mood) metaBits.push(`BGM：${shot.bgm_mood}`);
    if (shot.first_frame && shot.first_frame.required) metaBits.push('首帧必填');

    return el('article', { class: 'shot-card', dataset: { shotId: shot.shot_id } },
      el('header', { class: 'shot-head' },
        el('div', { class: 'shot-head-main' },
          el('span', { class: 'shot-id', text: shot.shot_id || '—' }),
          shot.scene_id ? badge(shot.scene_id, 'muted') : null,
          status ? badge(status, statusTone) : badge('待补齐', 'muted'),
        ),
        el('div', { class: 'shot-head-meta' },
          el('span', { text: fmtSec(shot.duration_sec) }),
          el('span', { text: '·' }),
          el('span', { text: shot.shot_size || '—' }),
          el('span', { text: '·' }),
          el('span', { text: shot.model_hint || '—' }),
        ),
      ),
      media,
      el('div', { class: 'shot-body' },
        el('p', { class: 'shot-prompt', text: shot.prompt_zh || '（prompt_zh 缺失）', attrs: { title: shot.prompt_zh || '' } }),
        el('div', { class: 'shot-meta', text: metaBits.join('  ｜  ') || '—' }),
        shot.prompt_en ? el('details', { class: 'shot-en' }, el('summary', { text: '英文提示词' }), el('pre', { class: 'code-block', text: shot.prompt_en })) : null,
      ),
      el('footer', { class: 'shot-foot' },
        el('div', { class: 'shot-cost' },
          el('span', { class: 'muted', text: '成本' }),
          el('b', { text: fmtCny(cost) }),
          manifestShot && manifestShot.model ? el('span', { class: 'muted small', text: manifestShot.model }) : null,
        ),
        el('div', { class: 'shot-actions' },
          el('button', { class: 'ghost-btn small-btn', attrs: { type: 'button' }, text: '提建议', onclick: () => openSuggestion({ scope: 'shot', shot_id: shot.shot_id }) }),
          shot.scene_id ? el('a', { class: 'link-btn', href: fileUrl(`20-shots/scene-${shot.scene_id}.json`), target: '_blank', rel: 'noopener', text: '分镜文件' }) : null,
        ),
      ),
    );
  }

  /* ---------------------------------------------------------------- Tab：自检 */

  function renderReview() {
    const view = state.view;
    const review = view.review || {};
    const wrap = el('div', { class: 'tab-body' });
    if (!review || Object.keys(review).length === 0) {
      wrap.appendChild(emptyState('还没有自检结果', '40-review/review.json 缺失：先跑 S4 内容自检，再回来看四分数与 issues。', [
        el('button', { class: 'primary-btn', attrs: { type: 'button' }, text: '让 AI 检查本轮', onclick: (event) => requestAiReview(event.currentTarget) }),
      ]));
      return wrap;
    }

    const scores = review.scores || {};
    const verdict = review.verdict || '—';
    const issues = Array.isArray(review.issues) ? review.issues : [];
    const regen = Array.isArray(review.regen_shots) ? review.regen_shots : [];
    const blocking = Array.isArray(review.blocking) ? review.blocking : [];
    const severityCounts = { all: issues.length };
    for (const severity of SEVERITIES) severityCounts[severity] = issues.filter((issue) => issue && issue.severity === severity).length;
    const filteredIssues = state.severity === 'all' ? issues : issues.filter((issue) => issue && issue.severity === state.severity);

    const head = el('div', { class: 'review-head' },
      el('div', { class: 'review-head-main' },
        badge(verdict === 'pass' ? '✓ PASS' : `! ${String(verdict).toUpperCase()}`, verdict === 'pass' ? 'ok' : 'warn'),
        el('span', { class: 'muted', text: `第 ${review.review_round || '—'} 轮 · ${review.mode || '—'} · ${review.reviewed_at ? fmtTimeFull(review.reviewed_at) : '未记录时间'}` }),
      ),
      el('div', { class: 'review-head-actions' },
        el('button', {
          class: 'primary-btn',
          attrs: { type: 'button' },
          text: '让 AI 检查本轮',
          onclick: (event) => requestAiReview(event.currentTarget),
        }),
        fileLink('40-review/summary.md', '汇总报告'),
      ),
    );
    wrap.appendChild(head);

    const scoreGrid = el('div', { class: 'score-grid' });
    for (const key of ['story', 'visual', 'compliance', 'publish_ready']) {
      const value = Number(scores[key]);
      const has = Number.isFinite(value);
      const pct = has ? Math.max(0, Math.min(100, (value / 10) * 100)) : 0;
      const low = !has || value < 6;
      const label = { story: '故事 story', visual: '画面 visual', compliance: '合规 compliance', publish_ready: '可发布 publish_ready' }[key];
      scoreGrid.appendChild(el('div', { class: `score-card${low ? ' score-low' : ''}` },
        el('div', { class: 'score-head' },
          el('span', { class: 'score-name', text: label }),
          el('span', { class: 'score-num', text: has ? `${value}` : '—' }),
          badge(low ? '< 6 不过门' : '≥ 6 通过', low ? 'err' : 'ok'),
        ),
        el('div', { class: 'score-track' }, el('div', { class: 'score-fill', attrs: { style: `width:${pct}%` } })),
        el('div', { class: 'score-foot muted small', text: has ? `${value} / 10` : '未评分' }),
      ));
    }
    wrap.appendChild(scoreGrid);

    if (blocking.length > 0) {
      wrap.appendChild(panel(`blocking（${blocking.length}）`, {},
        el('ol', { class: 'bullets blocking-list' }, blocking.map((item) => el('li', { text: item }))),
      ));
    }

    if (regen.length > 0) {
      wrap.appendChild(panel('regen_shots（需回灌 S3 重出）', {},
        el('div', { class: 'chips' }, regen.map((shotId) => badge(shotId, 'warn'))),
      ));
    }

    wrap.appendChild(panel(`issues（${filteredIssues.length} / ${issues.length}）`, {
      tools: [
        chips([{ value: 'all', label: '全部' }, ...SEVERITIES.map((severity) => ({ value: severity, label: SEVERITY_LABEL[severity] }))], state.severity, (value) => {
          state.severity = value;
          renderContent();
        }, severityCounts),
      ],
    },
    filteredIssues.length > 0
      ? el('div', { class: 'issue-list' }, filteredIssues.map((issue) => renderIssue(issue)))
      : emptyState('该 severity 下没有问题', '换一个过滤条件看看。'),
    ));

    wrap.appendChild(el('div', { class: 'panel-links' },
      fileLink('40-review/story.md', 'story.md'),
      fileLink('40-review/visual.md', 'visual.md'),
      fileLink('40-review/platform.md', 'platform.md'),
      fileLink('40-review/review.json', 'review.json'),
    ));
    return wrap;
  }

  function renderIssue(issue) {
    const severity = issue && issue.severity ? issue.severity : 'low';
    const tone = severity === 'high' ? 'err' : severity === 'medium' ? 'warn' : 'muted';
    return el('article', { class: `issue-row issue-${severity}` },
      el('header', { class: 'issue-head' },
        badge(severity, tone),
        el('span', { class: 'issue-shot', text: issue && issue.shot_id ? issue.shot_id : 'global' }),
        el('span', { class: 'issue-text', text: (issue && issue.issue) || '（无描述）', attrs: { title: (issue && issue.issue) || '' } }),
      ),
      issue && issue.fix ? el('div', { class: 'issue-fix' }, el('span', { class: 'muted', text: '改法：' }), el('span', { text: issue.fix })) : null,
    );
  }

  async function requestAiReview(button) {
    if (!state.currentId) return;
    await runWrite(button, '提交中…', async () => {
      const data = await api(`/api/runs/${encodeURIComponent(state.currentId)}/ai-review`, {
        method: 'POST',
        body: { target: { scope: 'run' } },
      });
      toast(`已入队：${data.action ? data.action.id : 'AI 检查请求'}（Agent 用 actions.mjs list 领取）`, 'ok', 6000);
    });
  }

  /* ---------------------------------------------------------------- Tab：优化建议 */

  function renderProposals() {
    const view = state.view;
    const wrap = el('div', { class: 'tab-body' });
    const proposals = (view.workbench && view.workbench.proposals && Array.isArray(view.workbench.proposals.items))
      ? view.workbench.proposals.items
      : [];
    const counts = { all: proposals.length, proposed: 0, approved: 0, rejected: 0, applied: 0 };
    for (const item of proposals) if (Object.prototype.hasOwnProperty.call(counts, item.status)) counts[item.status] += 1;
    const filtered = state.proposalFilter === 'all' ? proposals : proposals.filter((item) => item.status === state.proposalFilter);

    wrap.appendChild(el('div', { class: 'toolbar' },
      el('div', { class: 'toolbar-group' },
        el('span', { class: 'toolbar-label', text: '状态' }),
        chips(
          [{ value: 'all', label: '全部' }, { value: 'proposed', label: '待复核' }, { value: 'approved', label: '已通过' }, { value: 'rejected', label: '已驳回' }, { value: 'applied', label: '已应用' }],
          state.proposalFilter,
          (value) => {
            state.proposalFilter = value;
            renderContent();
          },
          counts,
        ),
      ),
      el('div', { class: 'toolbar-info' },
        view.workbench && view.workbench.proposals && view.workbench.proposals.updated_at
          ? el('span', { class: 'muted', text: `更新 ${fmtTime(view.workbench.proposals.updated_at)}` })
          : null,
        el('button', {
          class: 'ghost-btn small-btn',
          attrs: { type: 'button' },
          text: '让 AI 检查本轮',
          onclick: (event) => requestAiReview(event.currentTarget),
        }),
      ),
    ));

    if (proposals.length === 0) {
      wrap.appendChild(emptyState('还没有优化提案', '点「让 AI 检查本轮」后，Agent 会读 review.json + manifest.json 产出提案；也可用 actions.mjs propose 直接写入。', [
        el('button', { class: 'primary-btn', attrs: { type: 'button' }, text: '让 AI 检查本轮', onclick: (event) => requestAiReview(event.currentTarget) }),
      ]));
      return wrap;
    }

    const grid = el('div', { class: 'proposal-grid' });
    for (const item of filtered) grid.appendChild(renderProposalCard(item));
    wrap.appendChild(grid);
    if (filtered.length === 0) wrap.appendChild(emptyState('该状态下没有提案', '换一个过滤条件看看。'));
    return wrap;
  }

  function renderProposalCard(item) {
    const status = PROPOSAL_STATUS[item.status] || PROPOSAL_STATUS.proposed;
    const riskTone = item.risk === 'high' ? 'err' : item.risk === 'medium' ? 'warn' : 'muted';
    const patch = item.patch && typeof item.patch === 'object' ? item.patch : {};
    const patchLines = [];

    if (Array.isArray(patch.prompt_replace)) {
      for (const replacement of patch.prompt_replace) {
        if (!replacement || typeof replacement !== 'object') continue;
        patchLines.push(el('div', { class: 'patch-line' },
          el('span', { class: 'patch-from', text: replacement.from || '' }),
          el('span', { class: 'patch-arrow', text: '→' }),
          el('span', { class: 'patch-to', text: replacement.to || '' }),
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
          badge(status.text, status.tone),
          item.shot_id ? badge(item.shot_id, 'muted') : badge(item.scope || 'run', 'muted'),
          badge(PROPOSAL_ACTION[item.action] || item.action || '—', 'info'),
          badge(`风险 ${item.risk || '—'}`, riskTone),
        ),
        el('div', { class: 'proposal-cost' }, el('span', { class: 'muted', text: '预估成本' }), el('b', { text: fmtCny(item.cost_cny) })),
      ),
      el('h4', { class: 'proposal-title', text: item.title || '未命名提案' }),
      el('div', { class: 'proposal-section' }, el('span', { class: 'proposal-label', text: '诊断' }), el('p', { text: item.diagnosis || '（无）' })),
      el('div', { class: 'proposal-section' }, el('span', { class: 'proposal-label', text: '改法' }), el('div', { class: 'patch' }, patchLines.length > 0 ? patchLines : el('p', { class: 'muted', text: '（未给出结构化 patch）' }))),
      el('div', { class: 'proposal-section' }, el('span', { class: 'proposal-label', text: '预期收益' }), el('p', { text: item.expected_gain || '（无）' })),
      item.decided_at
        ? el('div', { class: 'proposal-decision muted small', text: `决策：${item.status} @ ${fmtTime(item.decided_at)}${item.decision_note ? ` · ${item.decision_note}` : ''}` })
        : null,
      el('footer', { class: 'proposal-foot' },
        item.status === 'proposed'
          ? [
            el('button', { class: 'primary-btn small-btn', attrs: { type: 'button' }, text: '通过', onclick: (event) => decideProposal(event.currentTarget, item, 'approve') }),
            el('button', { class: 'danger-btn small-btn', attrs: { type: 'button' }, text: '驳回', onclick: (event) => decideProposal(event.currentTarget, item, 'reject') }),
          ]
          : el('span', { class: 'muted small', text: '已决策，等待 Agent 执行后回写 applied' }),
        el('span', { class: 'muted small', text: item.created_at ? `创建 ${fmtTime(item.created_at)}` : '' }),
      ),
    );
  }

  async function decideProposal(button, item, decision) {
    if (!state.currentId) return;
    const note = decision === 'approve' ? '工作台通过（人工复核）' : '工作台驳回（人工复核）';
    await runWrite(button, decision === 'approve' ? '通过中…' : '驳回中…', async () => {
      const data = await api(`/api/runs/${encodeURIComponent(state.currentId)}/proposals/${encodeURIComponent(item.id)}/decision`, {
        method: 'POST',
        body: { decision, note },
      });
      toast(
        decision === 'approve'
          ? `已通过 ${item.id}${data.action ? `，已入队 ${data.action.id}` : ''}`
          : `已驳回 ${item.id}`,
        decision === 'approve' ? 'ok' : 'info',
      );
    });
  }

  /* ---------------------------------------------------------------- Tab：发布包 */

  function renderPublish() {
    const view = state.view;
    const publish = view.publish;
    const wrap = el('div', { class: 'tab-body' });
    if (!publish) {
      const gate = (view.run && view.run.gate) || (view.summary && view.summary.gate) || {};
      const g5 = gate.G5_publish || 'pending';
      wrap.appendChild(emptyState(
        'S5 发布包未产出',
        `50-publish/publish.json 不存在（gate G5_publish=${g5}）。按契约，S4 判 revise 时发布阶段不执行；等自检通过后重跑 S5 再回来看。`,
        [
          el('button', { class: 'primary-btn', attrs: { type: 'button' }, text: '让 AI 检查本轮', onclick: (event) => requestAiReview(event.currentTarget) }),
          fileLink('50-publish/publish.md', '查看 publish.md'),
        ],
      ));
      return wrap;
    }

    wrap.appendChild(panel('发布包（50-publish/publish.json）', {
      tools: [badge(`status: ${publish.status || '—'}`, publish.status === 'ready' ? 'ok' : 'warn'), badge(`平台 ${publish.platform || '—'}`, 'muted')],
    },
    el('div', { class: 'publish-grid' },
      el('div', { class: 'publish-block' },
        el('h4', { class: 'block-title', text: '标题候选' }),
        el('ol', { class: 'bullets' }, (Array.isArray(publish.title_options) ? publish.title_options : []).map((title) => el('li', { text: title }))),
        el('h4', { class: 'block-title', text: '发布文案' }),
        el('p', { class: 'publish-desc', text: publish.description || '（无）' }),
        el('div', { class: 'chips' }, (Array.isArray(publish.hashtags) ? publish.hashtags : []).map((tag) => badge(tag, 'info'))),
      ),
      el('div', { class: 'publish-block' },
        el('h4', { class: 'block-title', text: '封面' }),
        kvRows([
          ['封面大字', publish.cover && publish.cover.text],
          ['提示词', publish.cover && publish.cover.prompt],
          ['建议发布时间', publish.best_time],
          ['时长', fmtSec(publish.duration_sec)],
        ]),
      ),
    ),
    el('h4', { class: 'block-title', text: '发布前 checklist' }),
    dataTable(['检查项', '状态'], (Array.isArray(publish.checklist) ? publish.checklist : []).map((item) => [item.item || '—', badge(item.ok === true ? 'ok' : 'FAIL', item.ok === true ? 'ok' : 'err')])),
    el('div', { class: 'panel-links' },
      fileLink('50-publish/publish.md', 'publish.md'),
      fileLink('50-publish/publish.json', 'publish.json'),
    ),
    ));
    return wrap;
  }

  /* ---------------------------------------------------------------- Tab：活动日志 */

  function renderLog() {
    const view = state.view;
    const wrap = el('div', { class: 'tab-body' });
    const queue = (view.workbench && view.workbench.queue) || { actions: [], updated_at: null };
    const actions = Array.isArray(queue.actions) ? [...queue.actions] : [];
    actions.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
    const history = (view.workbench && Array.isArray(view.workbench.history)) ? view.workbench.history : [];
    // 注意：actions.mjs 的 --run 要的是 run 目录名（/api/runs 的 id），不是 00-brief.json 的 runId。
    const cliRunId = state.currentId || '';
    const displayRunId = humanRunId();
    const command = actionsCommand(`list --run ${cliRunId}`);

    wrap.appendChild(panel('给 Agent 的指令', {},
      el('p', { class: 'hint', text: `把下面这条命令复制给 Agent（DSH 会话里直接贴），它会读取队列里的 pending 动作。--run 用 run 目录名 ${cliRunId}（对应 runId ${displayRunId}）：` }),
      el('div', { class: 'cmd-box' },
        el('pre', { class: 'code-block', text: command }),
        el('button', {
          class: 'ghost-btn small-btn',
          attrs: { type: 'button' },
          text: '复制',
          onclick: () => copyText(command, '已复制 actions.mjs list 命令'),
        }),
      ),
      el('div', { class: 'panel-links' },
        el('button', { class: 'link-btn', attrs: { type: 'button' }, text: '复制 snapshot 命令', onclick: () => copyText(actionsCommand(`snapshot --run ${cliRunId} --tag before-fix`), '已复制 snapshot 命令') }),
        el('button', { class: 'link-btn', attrs: { type: 'button' }, text: '刷新队列', onclick: () => loadView() }),
      ),
    ));

    if (actions.length === 0) {
      wrap.appendChild(emptyState('队列为空', '还没有任何 Action。用左侧「工作台队列」或在分镜卡「提建议」发起；Agent 执行后这里会出现时间线。', [
        el('button', { class: 'primary-btn', attrs: { type: 'button' }, text: '给 Agent 提建议', onclick: () => openSuggestion({ scope: 'run' }) }),
      ]));
    } else {
      const timeline = el('ol', { class: 'timeline' });
      for (const action of actions) timeline.appendChild(renderActionItem(action, cliRunId));
      wrap.appendChild(panel(`Action 时间线（${actions.length}）`, {}, timeline));
    }

    if (history.length > 0) {
      wrap.appendChild(panel(`最近事件（${history.length}）`, {},
        el('ul', { class: 'event-list' }, history.slice(0, 60).map((event) => el('li', { class: 'event-item' },
          el('span', { class: 'event-ts', text: fmtTime(event.ts) }),
          badge(eventLabel(event.event), eventTone(event.event)),
          el('span', { class: 'event-actor', text: event.actor || '' }),
          el('span', { class: 'event-detail', text: event.detail || '' }),
        ))),
      ));
    }
    return wrap;
  }

  function eventLabel(event) {
    const map = {
      action_created: '创建 Action',
      action_claimed: '领取',
      action_done: '完成',
      action_failed: '失败',
      proposal_created: '新建提案',
      proposal_approved: '通过提案',
      proposal_rejected: '驳回提案',
      snapshot_created: '工件快照',
    };
    return map[event] || String(event || '事件');
  }

  function eventTone(event) {
    if (event === 'action_done') return 'ok';
    if (event === 'action_failed') return 'err';
    if (event === 'proposal_approved' || event === 'action_created') return 'info';
    if (event === 'proposal_rejected') return 'muted';
    return 'muted';
  }

  function renderActionItem(action, runId) {
    const status = ACTION_STATUS[action.status] || ACTION_STATUS.pending;
    const rows = [];
    if (action.message) rows.push(el('p', { class: 'tl-message', text: action.message }));
    const meta = [];
    meta.push(`目标：${targetLabel(action.target)}`);
    meta.push(`来源：${action.created_by === 'ai' ? 'AI' : '人工'}`);
    if (action.created_at) meta.push(`创建：${fmtTimeFull(action.created_at)}`);
    if (action.agent) meta.push(`领取：${action.agent}`);
    if (action.claimed_at) meta.push(`领取于 ${fmtTime(action.claimed_at)}`);
    if (action.done_at) meta.push(`完成于 ${fmtTime(action.done_at)}`);
    rows.push(el('div', { class: 'tl-meta', text: meta.join(' ｜ ') }));
    if (action.note) rows.push(el('div', { class: 'tl-note', text: `备注：${action.note}` }));
    if (action.result) rows.push(el('pre', { class: 'code-block tl-result', text: JSON.stringify(action.result, null, 2) }));

    const copyCommand = action.status === 'pending'
      ? actionsCommand(`claim ${action.id} --run ${runId} --agent <角色名>`)
      : null;
    const doneCommand = ['pending', 'claimed'].includes(action.status)
      ? actionsCommand(`done ${action.id} --run ${runId} --note "..."`)
      : null;

    return el('li', { class: `tl-item tl-${action.status}` },
      el('span', { class: `tl-dot dot-${status.tone}`, attrs: { 'aria-hidden': 'true' } }),
      el('div', { class: 'tl-body' },
        el('header', { class: 'tl-head' },
          badge(status.text, status.tone),
          el('span', { class: 'tl-kind', text: KIND_LABEL[action.kind] || action.kind || '—' }),
          el('span', { class: 'tl-id muted small', text: action.id }),
          action.proposal_id ? badge(action.proposal_id, 'muted') : null,
        ),
        ...rows,
        el('div', { class: 'tl-actions' },
          copyCommand ? el('button', { class: 'link-btn', attrs: { type: 'button' }, text: '复制 claim 命令', onclick: () => copyText(copyCommand, '已复制 claim 命令') }) : null,
          doneCommand ? el('button', { class: 'link-btn', attrs: { type: 'button' }, text: '复制 done 命令', onclick: () => copyText(doneCommand, '已复制 done 命令') }) : null,
        ),
      ),
    );
  }

  /* ---------------------------------------------------------------- Modal：提建议 */

  function openSuggestion(target) {
    if (!state.view) {
      toast('还没有选中 run', 'warn');
      return;
    }
    const backdrop = $('#modal-backdrop');
    const select = $('#suggestion-target');
    const message = $('#suggestion-message');
    const title = $('#modal-title');
    if (!backdrop || !select || !message) return;

    clear(select);
    select.appendChild(el('option', { value: 'run', text: '整个 run（全局建议）' }));
    const scenes = [...new Set(((state.view.shots && state.view.shots.list) || []).map((shot) => shot.scene_id).filter(Boolean))].sort();
    for (const scene of scenes) select.appendChild(el('option', { value: `scene:${scene}`, text: `场景 ${scene}` }));
    for (const shot of (state.view.shots && state.view.shots.list) || []) {
      const label = `镜头 ${shot.shot_id}（${fmtSec(shot.duration_sec)} · ${shot.shot_size || '—'}）`;
      select.appendChild(el('option', { value: `shot:${shot.shot_id}`, text: label }));
    }
    const wanted = target && target.scope === 'shot' && target.shot_id
      ? `shot:${target.shot_id}`
      : target && target.scope === 'scene' && target.scene_id
        ? `scene:${target.scene_id}`
        : 'run';
    if ([...select.options].some((option) => option.value === wanted)) select.value = wanted;

    if (title) title.textContent = wanted === 'run' ? '给 Agent 提建议（整个 run）' : `给 Agent 提建议 · ${wanted.replace(':', ' ')}`;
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
    const select = $('#suggestion-target');
    const messageInput = $('#suggestion-message');
    const submit = $('#suggestion-form button[type="submit"]');
    if (!select || !messageInput) return;
    const message = String(messageInput.value || '').trim();
    if (!message) {
      toast('请先写清要让 Agent 改什么', 'warn');
      messageInput.focus();
      return;
    }
    const raw = String(select.value || 'run');
    const target = raw === 'run'
      ? { scope: 'run' }
      : raw.startsWith('shot:')
        ? { scope: 'shot', shot_id: raw.slice(5) }
        : { scope: 'scene', scene_id: raw.slice(6) };

    await runWrite(submit, '提交中…', async () => {
      const data = await api(`/api/runs/${encodeURIComponent(state.currentId)}/feedback`, {
        method: 'POST',
        body: { target, message, created_by: 'human' },
      });
      closeSuggestion();
      toast(`已提交给 Agent：${data.action ? data.action.id : ''}（Agent 用 actions.mjs list 领取）`, 'ok', 6000);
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
        if (!button) return;
        switchTab(button.dataset.tab);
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
    if (modal) {
      modal.addEventListener('click', (event) => {
        if (event.target === modal) closeSuggestion();
      });
    }
    const cancel = $('#suggestion-cancel');
    if (cancel) cancel.addEventListener('click', closeSuggestion);
    const form = $('#suggestion-form');
    if (form) form.addEventListener('submit', submitSuggestion);

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && state.modalOpen) closeSuggestion();
      if (event.key === '1' && event.altKey) switchTab('overview');
      if (event.key === '2' && event.altKey) switchTab('shots');
      if (event.key === '3' && event.altKey) switchTab('review');
      if (event.key === '4' && event.altKey) switchTab('proposals');
      if (event.key === '5' && event.altKey) switchTab('publish');
      if (event.key === '6' && event.altKey) switchTab('log');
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
    const url = readUrl();
    if (url.tab && TABS.includes(url.tab)) state.tab = url.tab;
    bindEvents();
    renderFooter();
    renderAll();
    loadHealth();
    refreshRuns({ initial: true, preferredRun: url.run });
    state.pollTimer = setInterval(pollTick, POLL_MS);
    state.listPollTimer = setInterval(() => refreshRuns({ silent: true }), LIST_POLL_MS);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
