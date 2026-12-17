/**
 * dsh-autoflow-workbench — host half.
 *
 * 职责：在 DSH web 进程启动时保证「本地制片台」服务在跑：
 *   1) 先 GET http://127.0.0.1:<port>/api/health 探测，已在跑就复用；
 *   2) 否则 spawn `<skillDir>/scripts/workbench.mjs --root <root> --port <port> [--dsh-bin <bin>]`；
 *   3) 通过 profile 插件的 ctx.effect 在插件卸载时 kill 子进程；
 *   4) 暴露 GET /autoflow-workbench/config 给浏览器半个插件读实际端口（同源）。
 *
 * 纪律：任何失败只打日志，绝不抛错拖垮 DSH 启动（fail-open）。
 */

import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export const name = 'autoflow-workbench'

/** 只需要 webServer 来暴露 /autoflow-workbench/config；tui/headless 下不激活。 */
export const inject = ['webServer']

const DEFAULT_PORT = 7777
const CONFIG_PATH = '/autoflow-workbench/config'

function text(value, fallback = '') {
  return typeof value === 'string' ? value.trim() : fallback
}

function normalizeConfig(raw) {
  const source = raw && typeof raw === 'object' ? raw : {}
  const port = Number(source.port)
  return {
    port: Number.isInteger(port) && port >= 1 && port <= 65535 ? port : DEFAULT_PORT,
    root: text(source.root, ''),
    skillDir: text(source.skillDir, ''),
    dshBin: text(source.dshBin, ''),
  }
}

function warn(ctx, message) {
  try {
    const logger = ctx && ctx.logger
    if (logger && typeof logger.warn === 'function') {
      logger.warn(`[autoflow-workbench] ${message}`)
      return
    }
  } catch {
    /* fall through */
  }
  console.warn(`[autoflow-workbench] ${message}`)
}

function info(ctx, message) {
  try {
    const logger = ctx && ctx.logger
    if (logger && typeof logger.info === 'function') {
      logger.info(`[autoflow-workbench] ${message}`)
      return
    }
  } catch {
    /* fall through */
  }
  console.log(`[autoflow-workbench] ${message}`)
}

/** 探测制片台是否已在运行；成功返回 health JSON，否则 null。 */
async function probeHealth(port, timeoutMs = 1500) {
  const signal = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
    ? AbortSignal.timeout(timeoutMs)
    : undefined
  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/health`, { signal, cache: 'no-store' })
    if (!response.ok) return null
    const payload = await response.json()
    return payload && payload.ok ? payload : null
  } catch {
    return null
  }
}

/** 启动制片台服务；脚本不存在时只 warn，返回 null。 */
function startServer({ ctx, port, root, skillDir, dshBin }) {
  const script = join(skillDir, 'scripts', 'workbench.mjs')
  if (!existsSync(script)) {
    warn(ctx, `未找到制片台服务脚本：${script}（先安装 autoflow-ai-deepwrite-video 技能，或改 config.skillDir）`)
    return null
  }
  try {
    const args = [script, '--root', root, '--port', String(port)]
    if (dshBin) args.push('--dsh-bin', dshBin)
    const child = spawn(process.execPath, args, {
      stdio: 'ignore',
      windowsHide: true,
      detached: false,
    })
    child.on('error', (error) => warn(ctx, `制片台子进程启动失败：${error && error.message ? error.message : error}`))
    child.on('exit', (code, signal) => {
      if (code !== 0 && signal !== 'SIGTERM' && signal !== 'SIGKILL' && signal !== null) {
        warn(ctx, `制片台子进程退出：code=${code} signal=${signal}`)
      }
    })
    child.unref()
    return child
  } catch (error) {
    warn(ctx, `spawn 制片台失败：${error && error.message ? error.message : error}`)
    return null
  }
}

function sendJson(res, body) {
  const payload = JSON.stringify(body)
  res.writeHead(200, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(payload),
  })
  res.end(payload)
}

export function apply(ctx, config = {}) {
  const options = normalizeConfig(config)
  const root = options.root || process.cwd()
  const skillDir = options.skillDir || join(homedir(), '.dsh', 'skills', 'autoflow-ai-deepwrite-video')
  let child = null
  let disposed = false

  const ensureRunning = async () => {
    if (disposed) return
    const health = await probeHealth(options.port)
    if (health) {
      info(ctx, `复用已在运行的制片台 http://127.0.0.1:${options.port}（v${health.version || '?'}，${health.runs ?? '?'} 个 run）`)
      return
    }
    if (disposed) return
    child = startServer({ ctx, port: options.port, root, skillDir, dshBin: options.dshBin })
    if (child) info(ctx, `已启动制片台 http://127.0.0.1:${options.port}（root=${root}，pid=${child.pid}${options.dshBin ? `，dshBin=${options.dshBin}` : ''}）`)
  }

  ensureRunning().catch((error) => warn(ctx, `初始化失败：${error && error.message ? error.message : error}`))

  // 给浏览器半个插件读实际端口（同源，无鉴权，仅回显本插件配置）。
  try {
    const webServer = ctx && ctx.webServer
    if (webServer && typeof webServer.register === 'function') {
      const off = webServer.register({
        kind: 'exact',
        path: CONFIG_PATH,
        handler: (req, res) => {
          if (req.method !== 'GET' && req.method !== 'HEAD') {
            res.writeHead(405, { allow: 'GET, HEAD' })
            res.end()
            return
          }
          sendJson(res, { ok: true, port: options.port, root, skillDir, dsh_bin: options.dshBin || null })
        },
      })
      if (typeof ctx.effect === 'function') ctx.effect(() => () => { try { off() } catch { /* ignore */ } })
    }
  } catch (error) {
    warn(ctx, `注册 /autoflow-workbench/config 失败（不影响 iframe 默认端口 7777）：${error && error.message ? error.message : error}`)
  }

  try {
    if (typeof ctx.effect === 'function') {
      ctx.effect(() => () => {
        disposed = true
        try {
          if (child && !child.killed) child.kill()
        } catch {
          /* ignore */
        }
      })
    }
  } catch {
    /* ignore */
  }
}
