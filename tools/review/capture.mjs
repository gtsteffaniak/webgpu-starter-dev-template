// Deterministic visual review capture using Playwright + gameLab.
//   node tools/review/capture.mjs [--out dir] [--quality high] [--views hero,front,...] [--reference ref.png] [--url URL]
// Starts a private Vite dev server unless --url is given. Writes one PNG per view,
// a contact sheet is not generated; use compare.mjs against a reference image.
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
const outDir = resolve(opt('out', 'captures'))
const quality = opt('quality', 'high')
const reference = opt('reference', null)
let url = opt('url', null)
mkdirSync(outDir, { recursive: true })

let server
if (!url) {
  server = await createServer({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' })
  await server.listen()
  url = server.resolvedUrls.local[0]
}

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

const query = '?physics&quality=' + quality + (software ? '&offscreen' : '')
await page.goto(new URL(query, url).href)
await page.waitForFunction(() => window.gameLab?.inspect().frames >= 3, null, { timeout: 120000 })
await page.evaluate(() => {
  gameLab.pause(true)
  gameLab.advance(30)
})

const all = await page.evaluate(() => gameLab.views())
const wanted = opt('views', null)
const views = wanted ? wanted.split(',') : all
const manifest = { quality, views: [], errors }

for (const view of views) {
  const ok = await page.evaluate((v) => gameLab.view(v), view)
  if (!ok) {
    manifest.views.push({ view, error: 'unknown view' })
    continue
  }
  await page.waitForFunction(
    (f) => gameLab.inspect().frames > f + 2,
    await page.evaluate(() => gameLab.inspect().frames),
  )
  const file = resolve(outDir, view + '.png')
  await page.screenshot({ path: file })
  const entry = { view, file, metrics: await page.evaluate(() => gameLab.metrics()) }
  if (reference && view === 'hero') {
    const { execFileSync } = await import('node:child_process')
    entry.reference = JSON.parse(
      execFileSync(process.execPath, [
        'tools/review/compare.mjs',
        reference,
        file,
        '--diff',
        resolve(outDir, 'hero-diff.png'),
        '--json',
      ]).toString(),
    )
  }
  manifest.views.push(entry)
}
await page.evaluate(() => gameLab.view('gameplay'))
writeFileSync(resolve(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2))
console.log(
  'Captured ' +
    manifest.views.length +
    ' views into ' +
    outDir +
    (errors.length ? ' with ' + errors.length + ' errors' : ''),
)
await browser.close()
await server?.close()
if (errors.length) process.exitCode = 1
