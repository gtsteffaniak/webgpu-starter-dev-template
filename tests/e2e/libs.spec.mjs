import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from '@playwright/test'
import { PNG } from 'pngjs'
import { build, createServer } from 'vite'

async function withPage(p, query, fn) {
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error' || /validation error|invalid shader|WGSL/i.test(m.text())) {
      errors.push(m.text())
    }
  })
  const server = await createServer({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' })
  await server.listen()
  try {
    const suffix = process.env.SOFTWARE_GPU === '1' ? '&offscreen' : ''
    await p.goto(`${server.resolvedUrls.local[0]}${query}${suffix}`)
    await p.waitForFunction(() => window.gameLab?.inspect().frames >= 3, null, { timeout: 120000 })
    await fn(errors)
    assert.deepEqual(errors, [])
  } finally {
    await server.close()
  }
}

test('GT-VBAO and SSAO mode switch renders cleanly without GPU errors', async ({ page: p }) => {
  await withPage(p, '?quality=high', async () => {
    await p.evaluate(() => {
      gameLab.pause(true)
      gameLab.view('hero')
    })

    const initialPost = await p.evaluate(() => gameLab.post())
    assert.equal(initialPost.ao, true)
    assert.equal(initialPost.aoMode, 'gtvbao')
    assert.equal(await p.evaluate(() => gameLab.inspect().aoMode), 'gtvbao')

    const f1 = await p.evaluate(() => gameLab.inspect().frames)
    await p.waitForFunction((f) => gameLab.inspect().frames > f + 2, f1)
    const gtvbaoShot = PNG.sync.read(await p.screenshot())
    const center1 = gtvbaoShot.data.subarray(gtvbaoShot.width * 4 * 120, gtvbaoShot.width * 4 * 320)
    assert(new Set(center1).size > 32, 'GT-VBAO render should not be blank or flat')

    assert.equal(await p.evaluate(() => gameLab.aoMode('ssao')), 'ssao')
    assert.equal((await p.evaluate(() => gameLab.post())).aoMode, 'ssao')
    const f2 = await p.evaluate(() => gameLab.inspect().frames)
    await p.waitForFunction((f) => gameLab.inspect().frames > f + 2, f2)
    const ssaoShot = PNG.sync.read(await p.screenshot())
    const center2 = ssaoShot.data.subarray(ssaoShot.width * 4 * 120, ssaoShot.width * 4 * 320)
    assert(new Set(center2).size > 32, 'SSAO fallback render should not be blank or flat')

    assert.equal(await p.evaluate(() => gameLab.aoMode('none')), 'none')
    assert.equal((await p.evaluate(() => gameLab.post())).ao, false)
    assert.equal(await p.evaluate(() => gameLab.aoMode('gtvbao')), 'gtvbao')
    assert.equal((await p.evaluate(() => gameLab.post())).aoMode, 'gtvbao')
  })
})

test('three-avbd GPU mooring chain steps, coexists with Rapier, and reports state', async ({
  page: p,
}) => {
  await withPage(p, '?quality=medium&avbd&physics', async () => {
    const names = await p.evaluate(() => gameLab.scene().map((o) => o.name))
    assert(names.includes('avbd-mooring-chain'), 'avbd BodyMesh should be in the scene')

    const before = await p.evaluate(async () => {
      gameLab.pause(true)
      gameLab.advance(20)
      return {
        avbd: await gameLab.readAvbd(),
        rigid: gameLab.inspect().rigid,
      }
    })
    assert.equal(before.avbd.enabled, true)
    assert.equal(before.avbd.links, 11)
    assert.equal(before.avbd.joints, 12)
    assert.equal(before.avbd.bodies, 13)
    assert(before.avbd.steps > 0, 'avbd world should advance steps')
    assert(before.avbd.readbacks >= 1, 'avbd readback should succeed')

    const after = await p.evaluate(async () => {
      gameLab.steer(-1.2)
      gameLab.advance(40)
      return {
        avbd: await gameLab.readAvbd(),
        rigid: gameLab.inspect().rigid,
        x: gameLab.inspect().x,
      }
    })
    assert(after.avbd.steps > before.avbd.steps, 'avbd steps should increase')
    assert(
      after.avbd.midLink[0] < before.avbd.midLink[0] - 0.15,
      `midLink should move with buoy (${before.avbd.midLink[0]} -> ${after.avbd.midLink[0]})`,
    )
    assert(
      after.rigid.y >= 0.22 && after.rigid.y < 1.5,
      'Rapier rigid ball should remain above its collider while avbd runs',
    )

    const f = await p.evaluate(() => gameLab.inspect().frames)
    await p.waitForFunction((x) => gameLab.inspect().frames > x + 2, f)
    const shot = PNG.sync.read(await p.screenshot())
    const center = shot.data.subarray(shot.width * 4 * 120, shot.width * 4 * 320)
    assert(new Set(center).size > 32, 'AVBD scene render should not be blank')
  })
})

test('default production bundle lazy-loads three-avbd in a separate chunk', async () => {
  const outDir = mkdtempSync(join(tmpdir(), 'webgpu-bundle-'))
  try {
    await build({
      logLevel: 'silent',
      build: { outDir, emptyOutDir: true },
    })
    const html = readFileSync(join(outDir, 'index.html'), 'utf8')
    assert.match(html, /src="\.\/assets\/index-/, 'Production entry should use a relative path')
    const assetsDir = join(outDir, 'assets')
    const files = readdirSync(assetsDir)
    const indexJs = files.find((f) => /^index-.*.js$/.test(f))
    const avbdJs = files.find((f) => /^avbd-.*.js$/.test(f))
    assert(indexJs, 'default entry chunk index-*.js should exist')
    assert(avbdJs, 'lazy-loaded avbd-*.js chunk should exist')
    assert(!html.includes(avbdJs), 'index.html should not eagerly load avbd chunk')
    const indexSource = readFileSync(join(assetsDir, indexJs), 'utf8')
    assert(
      !indexSource.includes('BodyMesh') && !indexSource.includes('GpuSolver3D'),
      'default index chunk should not bundle three-avbd',
    )
  } finally {
    rmSync(outDir, { recursive: true, force: true })
  }
})
