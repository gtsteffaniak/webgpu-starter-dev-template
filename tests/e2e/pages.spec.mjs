import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from '@playwright/test'
import { PNG } from 'pngjs'
import { serveStatic } from '../../tools/serve-static.mjs'

test('production build renders under a GitHub Pages subpath', async ({ browser: b }, info) => {
  test.setTimeout(180000)
  const outDir = mkdtempSync(join(tmpdir(), 'webgpu-pages-'))
  let server
  try {
    const software = process.env.SOFTWARE_GPU === '1'
    // Use a separate process: earlier dev-server tests leave NODE_ENV=development.
    // Headless SwiftShader cannot present a WebGPU canvas, so this test build
    // enables offscreen presentation under software rendering. Deployment is unchanged.
    execFileSync(process.execPath, ['tools/diagnostic-offscreen.mjs', outDir], {
      env: { ...process.env, NODE_ENV: 'production' },
      stdio: 'inherit',
    })
    const html = readFileSync(join(outDir, 'index.html'), 'utf8')
    assert.match(html, /src="\.\/assets\/index-/)
    server = await serveStatic(outDir)
    const origin = new URL(server.url).origin

    for (const [name, query] of [
      ['default', ''],
      ['physics', '?quality=low&avbd&physics'],
    ]) {
      const context = await b.newContext({ viewport: { width: 800, height: 520 } })
      try {
        const p = await context.newPage()
        const errors = []
        const loaded = []
        p.on('pageerror', (e) => errors.push(e.message))
        p.on('console', (m) => {
          if (m.type() === 'error' || /validation error|invalid shader/i.test(m.text())) {
            errors.push(m.text())
          }
        })
        p.on('requestfailed', (r) => errors.push(`Request failed: ${r.url()}`))
        p.on('response', (r) => {
          const url = r.url()
          if (r.status() >= 400) errors.push(`${r.status()} ${url}`)
          if (url.startsWith(origin) && !url.startsWith(server.url)) {
            errors.push(`Request outside subpath: ${url}`)
          }
          if (r.ok()) loaded.push(url)
        })

        const diagnostic = software ? (query ? '&offscreen' : '?offscreen') : ''
        await p.goto(server.url + query + diagnostic)
        await p.waitForFunction(
          () => {
            const hud = document.querySelector('output')?.textContent ?? ''
            return hud !== 'Starting…' && hud !== ''
          },
          null,
          { timeout: 60000 },
        )
        assert.match(
          (await p.locator('output').textContent()) ?? '',
          /^\d+ \/ \d+$/,
          'Game should start in production',
        )
        assert.equal(await p.evaluate(() => 'gameLab' in window), false)

        const lazy = (prefix) =>
          loaded.some((u) => new RegExp(`/assets/${prefix}-`).test(new URL(u).pathname))
        if (name === 'physics') {
          assert(lazy('avbd'), 'avbd chunk should load')
          assert(lazy('rapier'), 'Rapier chunk should load')
        } else {
          assert(!lazy('avbd') && !lazy('rapier'), 'Default load should not fetch physics')
        }

        let colors = 0
        for (let attempt = 0; attempt < 20; attempt++) {
          await p.waitForTimeout(500)
          const shot = PNG.sync.read(
            await p.screenshot({ path: info.outputPath(`pages-${name}.png`) }),
          )
          colors = new Set(shot.data.subarray(shot.width * 4 * 120, shot.width * 4 * 320)).size
          if (colors > 32) break
        }
        assert(colors > 32, 'Production scene should not be blank or flat')
        assert.deepEqual(errors, [])
      } finally {
        await context.close()
      }
    }
  } finally {
    await server?.close()
    rmSync(outDir, { recursive: true, force: true })
  }
})
