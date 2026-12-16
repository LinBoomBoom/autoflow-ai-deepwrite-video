/**
 * dsh-autoflow-workbench — client half (browser).
 *
 * 在左侧栏注册「制片台」入口，并在主面板用全尺寸 iframe 内嵌 DeepWrite 制片台：
 *   http://127.0.0.1:7777/?tab=overview
 *
 * 事实依据（照抄本机同类插件，不自创 API）：
 *   - capabilities-loop-bundle/client.js：window.__ModuleLoader__.load({id, factory(require)})，
 *     factory 返回 { inject, apply }，ctx.slots.inject('main'|'sidebar.panellist', () => ctx.slots.register({...}, Comp))；
 *   - dsh-client-ui-schedule/lib/client.js L7473/L7484：main 用 key，sidebar.panellist 用 id/order/label；
 *   - dsh-version-panel/lib/client.js：ctx.effect(() => ctx.locale.register(NS, { zh, en }))。
 *
 * 防御：没有 react / 没有 slots / 没有 locale 时全部 try/catch 静默降级，绝不抛错拖垮 UI。
 */
window.__ModuleLoader__.load({
  id: 'dsh-autoflow-workbench',
  factory: (require) => {
    let react = null
    try {
      react = require('react')
    } catch {
      react = null
    }
    if (!react) return { inject: [], apply() {} }

    const h = react.createElement
    const APP_NAME = 'DeepWrite 制片台'
    const APP_SHORT = '制片台'
    const APP_TAGLINE = '剧本 · 分镜 · 出片 · 自检 · 发布'
    const PANEL_ID = 'autoflow-workbench'
    const NS = 'autoflow-workbench'
    const DEFAULT_PORT = 7777

    const zh = {
      panel: APP_SHORT,
      title: APP_NAME,
      external: '在浏览器打开',
      reload: '重新加载',
      hint: `本地制片台（127.0.0.1:7777）· ${APP_TAGLINE}`,
    }
    const en = {
      panel: 'Production Desk',
      title: 'DeepWrite Production Desk',
      external: 'Open in browser',
      reload: 'Reload',
      hint: 'Local production desk (127.0.0.1:7777) · Script · Storyboard · Generation · QC · Publish',
    }
    let t = (key) => (zh[key] === undefined ? key : zh[key])

    // primitives 在第三方插件里通常不可 require（它被编进 shell），失败就用内联 SVG。
    let primitives = null
    try {
      primitives = require('@deepseek-ai/dsh-client-ui-primitives')
    } catch {
      primitives = null
    }
    const PRIMITIVE_ICONS = ['IconFilmOutlineRegular', 'IconPlayOutlineRegular', 'IconLayoutOutlineRegular', 'IconVideoOutlineRegular']
    const PrimitiveIcon = primitives
      ? PRIMITIVE_ICONS.map((key) => primitives[key]).find((value) => typeof value === 'function') || null
      : null

    /** 侧栏图标：优先用 primitives 现有图标，否则内联「胶片」SVG（尺寸/选中色跟随侧栏）。 */
    function WorkbenchIcon(props) {
      const size = props && typeof props.size === 'number' ? props.size : 16
      if (PrimitiveIcon) {
        try {
          return h(PrimitiveIcon, { size, active: Boolean(props && props.active) })
        } catch {
          /* 降级到内联 SVG */
        }
      }
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 24 24',
          fill: 'none',
          'aria-hidden': true,
          focusable: 'false',
        },
        h('rect', { x: 3, y: 5, width: 18, height: 14, rx: 2.5, stroke: 'currentColor', strokeWidth: 1.8 }),
        h('path', { d: 'M3 9h18M3 15h18', stroke: 'currentColor', strokeWidth: 1.4, opacity: 0.5 }),
        h('path', { d: 'M8 5v14M16 5v14', stroke: 'currentColor', strokeWidth: 1.4, opacity: 0.5 }),
        h('path', { d: 'M10.5 11.2v3.6l3.1-1.8-3.1-1.8Z', fill: 'currentColor' }),
      )
    }

    /** 主面板：全尺寸 iframe（无顶栏、无边框），端口优先读 host 插件的同源配置。 */
    function WorkbenchPage() {
      const [port, setPort] = react.useState(DEFAULT_PORT)
      const [nonce, setNonce] = react.useState(0)

      react.useEffect(() => {
        let alive = true
        try {
          fetch('/autoflow-workbench/config', { cache: 'no-store', headers: { accept: 'application/json' } })
            .then((response) => (response.ok ? response.json() : null))
            .then((config) => {
              if (!alive || !config) return
              const next = Number(config.port)
              if (Number.isInteger(next) && next > 0) setPort(next)
            })
            .catch(() => { /* 用默认 7777 */ })
        } catch {
          /* 忽略 */
        }
        const onMessage = (event) => {
          // 制片台页面内点「刷新」等可以 postMessage，这里只做重载。
          if (event && event.data && event.data.type === 'autoflow-workbench:reload') setNonce((value) => value + 1)
        }
        window.addEventListener('message', onMessage)
        return () => {
          alive = false
          window.removeEventListener('message', onMessage)
        }
      }, [])

      const src = 'http://127.0.0.1:' + port + '/?tab=overview&embed=dsh'
      return h(
        'div',
        {
          style: {
            position: 'relative',
            width: '100%',
            height: '100%',
            minHeight: 'calc(100vh - 120px)',
            background: '#0b0d12',
            overflow: 'hidden',
          },
        },
        h('iframe', {
          key: nonce,
          src,
          title: t('title'),
          style: { position: 'absolute', inset: 0, width: '100%', height: '100%', border: '0', background: '#0b0d12', display: 'block' },
          allow: 'clipboard-write; fullscreen',
          referrerPolicy: 'no-referrer',
        }),
      )
    }

    function apply(ctx) {
      // locale：有就注册，没有就退回内置中文。
      try {
        if (ctx && ctx.locale && typeof ctx.locale.register === 'function') {
          if (typeof ctx.effect === 'function') ctx.effect(() => ctx.locale.register(NS, { zh, en }))
          else ctx.locale.register(NS, { zh, en })
          if (typeof ctx.locale.bind === 'function') {
            try {
              const bound = ctx.locale.bind(NS)
              if (typeof bound === 'function') t = bound
            } catch {
              /* 用内置 zh */
            }
          }
        }
      } catch {
        /* locale 不可用时静默降级 */
      }

      // 主面板
      try {
        if (ctx && ctx.slots && typeof ctx.slots.inject === 'function') {
          ctx.slots.inject('main', () =>
            ctx.slots.register({ name: 'main', key: PANEL_ID, locale: NS }, WorkbenchPage),
          )
        }
      } catch (error) {
        try { console.warn('[autoflow-workbench] 注册主面板失败：', error) } catch { /* ignore */ }
      }

      // 左侧栏入口
      try {
        if (ctx && ctx.slots && typeof ctx.slots.inject === 'function') {
          ctx.slots.inject('sidebar.panellist', () =>
            ctx.slots.register(
              { name: 'sidebar.panellist', id: PANEL_ID, order: 8, locale: NS, label: () => t('panel') },
              WorkbenchIcon,
            ),
          )
        }
      } catch (error) {
        try { console.warn('[autoflow-workbench] 注册左侧栏入口失败：', error) } catch { /* ignore */ }
      }
    }

    return { inject: ['slots', 'locale'], apply }
  },
})
