import { spawn } from 'node:child_process'
import { chromium } from '@playwright/test'
import { cdpHelp, cdpUrl, isGpuMode, probeCdp, resolveCdpUrl } from '../../tools/gpu/cdp.mjs'

// Default / headless path: Playwright MCP launches its own (headless) browser.
// GPU path (GPU_MODE=1, GPU_CDP_URL or CDP_ENDPOINT, e.g. `npm run mcp:gpu`): attach to an
// already running Chrome/Edge over CDP instead of launching a browser.
let args
if (isGpuMode()) {
  const endpoint = await resolveCdpUrl(cdpUrl())
  const probe = await probeCdp(endpoint)
  if (!probe.ok) {
    console.error(`[mcp:gpu] ${cdpHelp(endpoint, probe.error)}`)
    process.exit(2)
  }
  console.error(
    `[mcp:gpu] Attaching Playwright MCP to ${probe.info.Browser} at ${endpoint}. ` +
      'Run `npm run gpu:check` to confirm it uses a real GPU.',
  )
  args = ['node_modules/@playwright/mcp/cli.js', '--cdp-endpoint', endpoint]
} else {
  args = [
    'node_modules/@playwright/mcp/cli.js',
    '--isolated',
    '--headless',
    ...(process.env.SOFTWARE_GPU === '1' ? ['--config', 'tests/e2e/software.json'] : []),
    '--executable-path',
    process.env.CHROME || chromium.executablePath(),
  ]
}

const child = spawn(process.execPath, args, { stdio: 'inherit' })
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => child.kill(signal))
child.on('exit', (code) => {
  process.exitCode = code ?? 1
})
