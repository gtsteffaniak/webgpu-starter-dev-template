import { spawn } from 'node:child_process'
import { chromium } from '@playwright/test'
import {
  bridgePort,
  browserBridgeUrl,
  cdpHelp,
  cdpUrl,
  connectCdp,
  devUrl,
  isGpuMode,
  probeCdp,
  resolveCdpUrl,
} from '../../tools/gpu/cdp.mjs'

// Default / headless path: threejs-devtools-mcp launches its own browser.
// GPU path (GPU_MODE=1, GPU_CDP_URL or CDP_ENDPOINT, e.g. `npm run mcp:three:gpu`): the server runs
// with BROWSER=none and its bridge proxy on GPU_BRIDGE_PORT (default 9333). The launcher then opens
// that bridge URL as a tab in the already running Chrome/Edge over CDP. Note: in
// threejs-devtools-mcp 0.5.0, CDP_PORT makes the server *launch* a browser with a debugging port;
// it does not attach to an existing one, so it is not used here.
const gpu = isGpuMode()
const env = {
  ...process.env,
  CHROME_PATH: process.env.CHROME_PATH || process.env.CHROME || chromium.executablePath(),
}

if (gpu) {
  env.BROWSER = 'none'
  env.BRIDGE_PORT = String(bridgePort())
  env.DEV_URL = devUrl()
  delete env.HEADLESS
  delete env.CDP_PORT
} else {
  env.DEV_URL =
    process.env.DEV_URL ||
    (process.env.SOFTWARE_GPU === '1'
      ? 'http://127.0.0.1:5173/?offscreen'
      : 'http://127.0.0.1:5173')
  if (process.env.SOFTWARE_GPU === '1' && !env.HEADLESS && !env.BROWSER) {
    env.HEADLESS = 'true'
  }
}

async function openBridgeTab() {
  const endpoint = await resolveCdpUrl(cdpUrl())
  const probe = await probeCdp(endpoint)
  if (!probe.ok) {
    console.error(`[mcp:three:gpu] ${cdpHelp(endpoint, probe.error)}`)
    return
  }
  const bridge = browserBridgeUrl()
  // Wait for the bridge proxy to listen.
  // threejs-devtools-mcp moves to a free port when BRIDGE_PORT is busy, which breaks published
  // Docker ports and SSH tunnels, so check which port actually answered.
  const local = `http://127.0.0.1:${bridgePort()}/__devtools_status`
  let status = null
  for (let i = 0; i < 50 && !status; i++) {
    try {
      const res = await fetch(local)
      if (res.ok) status = await res.json()
    } catch {}
    if (!status) await new Promise((r) => setTimeout(r, 200))
  }
  if (status && status.port !== bridgePort()) {
    console.error(
      `[mcp:three:gpu] Bridge is on port ${status.port}, not ${bridgePort()}. Port ${bridgePort()} is probably ` +
        'used by another DevTools MCP instance; stop it or choose another GPU_BRIDGE_PORT.',
    )
  }
  try {
    const browser = await connectCdp(endpoint)
    const context = browser.contexts()[0] ?? (await browser.newContext())
    const origin = new URL(bridge).origin
    let page = context.pages().find((p) => p.url().startsWith(origin))
    if (!page) {
      page = await context.newPage()
      await page.goto(bridge, { waitUntil: 'domcontentloaded', timeout: 30000 })
    }
    console.error(
      `[mcp:three:gpu] Opened ${bridge} in ${probe.info.Browser} at ${endpoint}. ` +
        'Run `npm run gpu:check` to confirm it uses a real GPU.',
    )
    // Disconnect without closing the user's browser or tab.
  } catch (e) {
    console.error(`[mcp:three:gpu] Could not open ${bridge} over CDP: ${e.message}`)
  }
}

if (gpu) {
  const endpoint = await resolveCdpUrl(cdpUrl())
  const probe = await probeCdp(endpoint)
  if (!probe.ok) {
    console.error(`[mcp:three:gpu] ${cdpHelp(endpoint, probe.error)}`)
    process.exit(2)
  }
}

const child = spawn(process.execPath, ['node_modules/threejs-devtools-mcp/dist/index.js'], {
  stdio: 'inherit',
  env,
})
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => child.kill(signal))
child.on('exit', (code) => {
  process.exitCode = code ?? 1
})
if (gpu && process.env.GPU_OPEN_TAB !== '0') openBridgeTab()
