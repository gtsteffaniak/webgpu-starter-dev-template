import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { test } from '@playwright/test'
import { PNG } from 'pngjs'
import { createServer } from 'vite'

async function withPage(p, quality, fn) {
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error' || /validation error|invalid shader/i.test(m.text()))
      errors.push(m.text())
  })
  const server = await createServer({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' })
  await server.listen()
  try {
    const query =
      '?physics&quality=' + quality + (process.env.SOFTWARE_GPU === '1' ? '&offscreen' : '')
    await p.goto(server.resolvedUrls.local[0] + query)
    await p.waitForFunction(() => window.gameLab?.inspect().frames >= 3, null, { timeout: 120000 })
    await fn(errors)
    assert.deepEqual(errors, [])
  } finally {
    await server.close()
  }
}

test('AAA stack: PBR maps preserved, post stack, lighting, rig, budgets', async ({ page: p }) => {
  await withPage(p, 'high', async () => {
    const s = await p.evaluate(() => {
      gameLab.pause(true)
      gameLab.advance(20)
      return gameLab.inspect()
    })
    assert.equal(s.quality, 'high')
    assert.deepEqual(s.visual.clips, ['float', 'dent-pulse'])
    assert(s.visual.preservedMaps > 0, 'GLB PBR maps should be preserved')
    const paint = s.visual.materials.find((m) => m.name === 'buoy-paint')
    assert(paint.map && paint.normalMap && paint.roughnessMap && paint.aoMap)

    const post = await p.evaluate(() => gameLab.post())
    assert.equal(post.bloom, true)
    assert.equal(post.ao, true)
    assert.equal(post.shadows, true)

    assert(s.gull.bones >= 10, 'skinned gull rig')
    assert(s.gull.states.includes('fly') && s.gull.states.includes('glide'))
    assert.equal(s.gull.ik, true)
    const changed = await p.evaluate(() => {
      gameLab.gullState('glide', 0.5)
      gameLab.advance(5)
      return gameLab.inspect().gull
    })
    assert.equal(changed.state, 'glide')
    assert(changed.transitions > s.gull.transitions)

    const names = await p.evaluate(() => gameLab.scene().map((o) => o.name))
    for (const n of [
      'gull',
      'scenery',
      'instanced-rocks',
      'batched-markers',
      'island-0',
      'sun',
      'sky',
    ]) {
      assert(names.includes(n), 'missing ' + n)
    }
    const lods = await p.evaluate(() => gameLab.scene().filter((o) => o.type === 'LOD').length)
    assert(lods >= 3)

    const metrics = await p.evaluate(() => gameLab.metrics())
    assert(metrics.budget.drawCalls > 0)
    assert.equal(metrics.withinBudget, true)

    assert.equal(await p.evaluate(() => gameLab.quality('low')), 'low')
    assert.equal((await p.evaluate(() => gameLab.post())).bloom, false)
    assert.equal(await p.evaluate(() => gameLab.quality('high')), 'high')
  })
})

test('AAA stack: deterministic review cameras render distinct views', async ({ page: p }, info) => {
  await withPage(p, 'medium', async () => {
    const views = await p.evaluate(() => gameLab.views())
    assert(views.includes('hero') && views.includes('turntable-0') && views.includes('top'))
    const shots = {}
    for (const v of ['hero', 'side', 'top']) {
      assert.equal(await p.evaluate((name) => gameLab.view(name), v), true)
      const f = await p.evaluate(() => gameLab.inspect().frames)
      await p.waitForFunction((x) => gameLab.inspect().frames > x + 2, f)
      shots[v] = PNG.sync.read(await p.screenshot({ path: info.outputPath(v + '.png') }))
      assert(new Set(shots[v].data.subarray(0, shots[v].data.length / 2)).size > 32, v + ' blank')
    }
    let diff = 0
    for (let i = 0; i < shots.hero.data.length; i += 4) {
      if (Math.abs(shots.hero.data[i] - shots.top.data[i]) > 8) diff++
    }
    assert(diff > 1000, 'hero and top views should differ')
    assert.equal(await p.evaluate(() => gameLab.view('gameplay')), true)
    assert.equal(await p.evaluate(() => gameLab.view('nope')), false)
  })
})

test('AAA stack: ultra quality (SSR, TAAU, CSM) renders without GPU errors', async ({
  page: p,
}) => {
  await withPage(p, 'ultra', async () => {
    const post = await p.evaluate(() => gameLab.post())
    assert.equal(post.ssr, true)
    assert.equal(post.antialias, 'taau')
    assert.equal(post.csm, true)
    const shot = PNG.sync.read(await p.screenshot())
    assert(new Set(shot.data.subarray(shot.width * 4 * 100, shot.width * 4 * 300)).size > 32)
  })
})

test('AAA stack: compressed assets load (meshopt GLB, KTX2 textures)', async ({ page: p }) => {
  await withPage(p, 'low', async () => {
    const result = await p.evaluate(() => gameLab.compressedAssets())
    console.log(result)
    assert(result.buoyMeshes >= 10)
    assert(result.buoyMaps > 0, 'meshopt GLB keeps embedded PBR maps')
    assert.equal(result.gullSkins, 1)
    assert.deepEqual(result.gullClips, ['fly', 'glide', 'idle'])
    assert.deepEqual(result.ktx2, [512, 512])
  })
})
