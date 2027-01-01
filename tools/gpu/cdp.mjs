// Shared helpers for real-GPU (CDP attach) mode.
//
// GPU_CDP_URL / CDP_ENDPOINT: CDP endpoint of an already running Chrome/Edge, e.g.
//   http://127.0.0.1:9222 (local, or reached through an SSH tunnel).
// DEV_URL: the Vite dev server as the MCP host sees it (default http://127.0.0.1:5173).
// GPU_DEV_URL: the dev server as the attached browser sees it (defaults to DEV_URL).
// GPU_BRIDGE_PORT: port of the Three.js DevTools bridge proxy (default 9333; 9222 is left for CDP).
// GPU_BRIDGE_URL: the bridge proxy as the attached browser sees it (default http://127.0.0.1:<bridge port>).
import dns from 'node:dns'
import net from 'node:net'
import { chromium } from '@playwright/test'

export const DEFAULT_CDP_URL = 'http://127.0.0.1:9222'

export function cdpUrl(env = process.env) {
  return env.GPU_CDP_URL || env.CDP_ENDPOINT || DEFAULT_CDP_URL
}

export function bridgePort(env = process.env) {
  return Number(env.GPU_BRIDGE_PORT || env.BRIDGE_PORT) || 9333
}

export function devUrl(env = process.env) {
  return env.DEV_URL || 'http://127.0.0.1:5173'
}

export function browserDevUrl(env = process.env) {
  return env.GPU_DEV_URL || devUrl(env)
}

export function browserBridgeUrl(env = process.env) {
  return env.GPU_BRIDGE_URL || `http://127.0.0.1:${bridgePort(env)}`
}

export function isGpuMode(env = process.env) {
  return (
    env.GPU_MODE === '1' ||
    Boolean(env.GPU_CDP_URL || env.CDP_ENDPOINT) ||
    Boolean(env.npm_lifecycle_event?.endsWith(':gpu'))
  )
}

/** Normalizes an endpoint to an http(s) base URL and returns its /json/version URL. */
export function versionUrl(endpoint) {
  const url = new URL(endpoint.replace(/^ws:/, 'http:').replace(/^wss:/, 'https:'))
  if (!url.pathname.endsWith('/json/version')) {
    url.pathname = url.pathname.replace(/\/?$/, '/') + 'json/version'
  }
  return url
}

/**
 * Reads /json/version. Chrome only serves CDP to loopback Host headers, so when the endpoint is
 * reached through another name (host.docker.internal, a Docker bridge IP) retry with Host: localhost.
 */
export async function probeCdp(endpoint, timeoutMs = 5000) {
  const url = versionUrl(endpoint)
  const attempts = [{}, { Host: `localhost:${url.port || 80}` }, { Host: 'localhost' }]
  let lastError = ''
  for (const headers of attempts) {
    try {
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(timeoutMs) })
      if (res.ok) {
        const info = await res.json()
        return { ok: true, info, hostHeader: headers.Host ?? null }
      }
      lastError = `HTTP ${res.status}`
    } catch (e) {
      lastError = e.cause?.code || e.message
    }
  }
  return { ok: false, error: lastError }
}

/** Connects Playwright to the endpoint, retrying with a loopback Host header when needed. */
export async function connectCdp(endpoint, timeout = 15000) {
  try {
    return await chromium.connectOverCDP(endpoint, { timeout })
  } catch (first) {
    try {
      return await chromium.connectOverCDP(endpoint, { timeout, headers: { Host: 'localhost' } })
    } catch {
      throw first
    }
  }
}

export function cdpHelp(endpoint, error) {
  return (
    `Cannot reach a Chrome DevTools Protocol endpoint at ${endpoint}${error ? ` (${error})` : ''}.\n` +
    'Start Chrome/Edge with --remote-debugging-port=9222 and a separate --user-data-dir, ' +
    'or set GPU_CDP_URL to the tunnelled endpoint. See docs/GPU.md.\n' +
    'No GPU browser available? Use the headless software path instead: npm run mcp / npm run mcp:three.'
  )
}

/**
 * Resolves host names to an IPv4 address. Playwright looks up A and AAAA records together, and in
 * Docker containers the AAAA lookup for host.docker.internal can hang until the connection times out.
 * IP literals skip that lookup. Set GPU_CDP_RESOLVE=0 to disable.
 */
export async function resolveCdpUrl(endpoint, timeoutMs = 3000) {
  if (process.env.GPU_CDP_RESOLVE === '0') return endpoint
  let url
  try {
    url = new URL(endpoint)
  } catch {
    return endpoint
  }
  const host = url.hostname.replace(/^\[|\]$/g, '')
  if (net.isIP(host) || host === 'localhost') return endpoint
  try {
    const lookup = dns.promises.lookup(host, { family: 4 })
    const timer = new Promise((_, reject) =>
      setTimeout(() => reject(new Error('dns timeout')), timeoutMs),
    )
    const { address } = await Promise.race([lookup, timer])
    url.hostname = address
    return url.toString().replace(/\/$/, '')
  } catch {
    return endpoint
  }
}
