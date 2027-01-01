// Capture a short deterministic frame sequence for motion review.
//   node tools/review/sequence.mjs [--out dir] [--frames 24] [--step 3] [--view gameplay] [--quality high]
// The simulation is paused and advanced by a fixed number of ticks between frames,
// so sequences are repeatable. Writes frame-000.png... and an animated GIF-free index.json.
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from '@playwright/test'
import { createServer } from 'vite'
import settings from '../../tests/e2e/software.json' with { type: 'json' }

const args = process.argv.slice(2)
const opt = (name, fallback) => {
  const i = args.indexOf('--' + name)
  return i >= 0 ? args[i + 1] : fallback
}
const outDir = resolve(opt('out', 'captures/sequence'))
const frames = Math.min(Number(opt('frames', 24)), 240)
const step = Number(opt('step', 3))
const view = opt('view', 'gameplay')
const quality = opt('quality', 'high')
mkdirSync(outDir, { recursive: true })

const server = await createServer({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' })
await server.listen()
const software = process.env.SOFTWARE_GPU === '1'
const browser = await chromium.launch({
  executablePath: process.env.CHROME,
  args: software ? settings.browser.launchOptions.args : [],
})
const page = await browser.newPage({ viewport: { width: 800, height: 520 } })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text())
})
await page.goto(
  server.resolvedUrls.local[0] + '?physics&quality=' + quality + (software ? '&offscreen' : ''),
)
await page.waitForFunction(() => window.gameLab?.inspect().frames >= 3, null, { timeout: 120000 })
await page.evaluate((v) => {
  gameLab.pause(true)
  gameLab.view(v)
}, view)

const index = []
for (let i = 0; i < frames; i++) {
  await page.evaluate((n) => gameLab.advance(n), step)
  const before = await page.evaluate(() => gameLab.inspect().frames)
  await page.waitForFunction((f) => gameLab.inspect().frames > f + 1, before)
  const file = resolve(outDir, 'frame-' + String(i).padStart(3, '0') + '.png')
  await page.screenshot({ path: file })
  index.push({ frame: i, tick: await page.evaluate(() => gameLab.inspect().tick), file })
}
writeFileSync(
  resolve(outDir, 'index.json'),
  JSON.stringify({ view, quality, step, frames: index, errors }, null, 2),
)
console.log('Captured ' + frames + ' frames into ' + outDir)
await browser.close()
await server.close()
if (errors.length) process.exitCode = 1
