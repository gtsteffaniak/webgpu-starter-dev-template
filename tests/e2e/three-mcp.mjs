import { spawn } from 'node:child_process'
import { chromium } from '@playwright/test'

const env = {
  ...process.env,
  CHROME_PATH: process.env.CHROME_PATH || process.env.CHROME || chromium.executablePath(),
  DEV_URL:
    process.env.DEV_URL ||
    (process.env.SOFTWARE_GPU === '1'
      ? 'http://127.0.0.1:5173/?offscreen'
      : 'http://127.0.0.1:5173'),
}

if (process.env.SOFTWARE_GPU === '1' && !env.HEADLESS && !env.BROWSER) {
  env.HEADLESS = 'true'
}

const child = spawn(process.execPath, ['node_modules/threejs-devtools-mcp/dist/index.js'], {
  stdio: 'inherit',
  env,
})
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => child.kill(signal))
child.on('exit', (code) => {
  process.exitCode = code ?? 1
})
