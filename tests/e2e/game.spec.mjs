import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { test } from '@playwright/test'
import { createServer } from 'vite'

for (const hmr of [false, true]) {
  test(
    hmr ? 'swap model and texture without resetting gameplay' : 'render and steer',
    async ({ page: p }, info) => {
      // Run a private Vite instance on a free port. Never mutate the developer's art.
      const root = mkdtempSync(resolve('.game-test-'))
      let server
      try {
        for (const item of ['src', 'index.html', 'tsconfig.json']) {
          cpSync(item, resolve(root, item), { recursive: true })
        }
        server = await createServer({
          root,
          configFile: false,
          envFile: false,
          server: { host: '127.0.0.1', port: 0 },
          logLevel: 'error',
        })
        await server.listen()

        const errors = []
        if (process.env.DEVTOOLS_PROBE === '1') {
          const { attachDevtools } = await import('threejs-devtools-mcp/playwright')
          await attachDevtools(p, { connect: false })
        }
        p.on('pageerror', (e) => {
          errors.push(e.message)
          console.error(e)
        })
        p.on('console', (m) => {
          if (m.type() === 'error' || /validation error|invalid shader/i.test(m.text())) {
            errors.push(m.text())
          }
          if (['warning', 'error'].includes(m.type()) && errors.length < 5) {
            console.log(m.text().slice(0, 800))
          }
        })

        const query = `?physics${process.env.SOFTWARE_GPU === '1' ? '&offscreen' : ''}`
        await p.goto(server.resolvedUrls.local[0] + query)
        await p.waitForFunction(() => window.gameLab?.inspect().frames >= 3, null, {
          timeout: 20000,
        })

        const state = await p.evaluate(() => {
          gameLab.pause(true)
          gameLab.steer(2)
          gameLab.advance(12)
          return gameLab.inspect()
        })
        assert(state.x > 1)
        assert(state.rigid.y < 2 && state.rigid.y > 0)

        const tools = await p.evaluate(() => ({
          nodes: gameLab.scene(),
          metrics: gameLab.metrics(),
        }))
        assert(
          tools.nodes.some((o) => o.name === 'water') &&
            tools.nodes.some((o) => o.name === 'cloth'),
        )
        assert(tools.metrics.triangles > 0)

        if (process.env.DEVTOOLS_PROBE === '1') {
          const { waitForScene, threeCall } = await import('threejs-devtools-mcp/playwright')
          await waitForScene(p, { timeout: 8000 })

          const tree = await threeCall(p, 'scene_tree', { maxDepth: 3 })
          assert(typeof tree === 'string' && tree.includes('player-buoy') && tree.includes('water'))

          const details = await threeCall(p, 'object_details', { name: 'player-buoy' })
          console.log('Three.js DevTools object_details:', details)
          assert.equal(details.name, 'player-buoy')
          assert.notEqual(details.visible, false)

          const materials = await threeCall(p, 'material_list', {})
          assert(Array.isArray(materials) && materials.length > 0)

          const infoRes = await threeCall(p, 'renderer_info', {})
          assert.equal(infoRes.renderer, 'WebGPURenderer')
          assert.equal(infoRes.backend, 'webgpu')

          const moved = await threeCall(p, 'set_object_transform', {
            name: 'flagpole',
            position: [-3.5, 1.5, -3],
          })
          assert.equal(moved.success, true)
          const pending = await threeCall(p, 'pending_changes', {})
          assert(
            pending &&
              (typeof pending === 'string' ? pending.includes('flagpole') : pending.count >= 1),
          )
          await threeCall(p, 'revert_changes', {})

          const shotRes = await threeCall(p, 'take_screenshot', {})
          assert(
            typeof shotRes.dataUrl === 'string' &&
              shotRes.dataUrl.startsWith('data:image/png;base64,'),
          )
          const { PNG } = await import('pngjs')
          const raw = Buffer.from(shotRes.dataUrl.slice('data:image/png;base64,'.length), 'base64')
          const dtShot = PNG.sync.read(raw)
          const dtCenter = dtShot.data.subarray(dtShot.width * 4 * 150, dtShot.width * 4 * 350)
          assert(
            new Set(dtCenter).size > 32,
            'Three.js DevTools take_screenshot should not be blank',
          )
        }

        if (hmr) {
          const { readFileSync, writeFileSync } = await import('node:fs')
          const { PNG } = await import('pngjs')
          const { NodeIO } = await import('@gltf-transform/core')
          const io = new NodeIO()

          // An invalid GLB must leave gameplay and the last accepted mesh intact.
          const corrupt = resolve(root, 'src/art/buoy.glb')
          const original = readFileSync(corrupt)
          try {
            await p.waitForTimeout(350)
            writeFileSync(corrupt, Buffer.from('invalid glb'))
            await p.waitForFunction(() => gameLab.inspect().swapFailure !== null)
            const after = await p.evaluate(() => gameLab.inspect())
            for (const key of ['session', 'tick', 'x', 'score', 'revision']) {
              assert.equal(after[key], state[key])
            }
          } finally {
            await p.waitForTimeout(350)
            writeFileSync(corrupt, original)
            await p.waitForFunction(
              () => gameLab.inspect().swapFailure === null && gameLab.inspect().revision > 1,
            )
          }

          for (const name of ['src/art/paint.png', 'src/art/buoy.glb']) {
            const file = resolve(root, name)
            const bytes = readFileSync(file)
            let updated
            if (file.endsWith('png')) {
              const im = PNG.sync.read(bytes)
              for (let i = 0; i < im.data.length; i += 4) im.data[i] = 10
              updated = PNG.sync.write(im)
            } else {
              const doc = await io.readBinary(bytes)
              doc.getRoot().listNodes()[0].setScale([1.3, 1, 1.3])
              updated = await io.writeBinary(doc)
            }
            const change = async (data) => {
              const rev = await p.evaluate(() => gameLab.inspect().revision)
              await p.waitForTimeout(350)
              writeFileSync(file, data)
              await p.waitForFunction((r) => window.gameLab?.inspect().revision > r, rev, {
                timeout: 5000,
              })
              const after = await p.evaluate(() => gameLab.inspect())
              for (const key of ['session', 'tick', 'x', 'score']) {
                assert.equal(after[key], state[key])
              }
              console.log(file, after.revision)
            }
            try {
              await change(updated)
            } finally {
              await change(bytes)
            }
          }
        }

        const contact = await p.evaluate(() => {
          gameLab.advance(45)
          return gameLab.inspect().rigid
        })
        assert(contact.y >= 0.22 && contact.y < 1.5, 'Rigid ball should remain above its collider')

        await p.waitForFunction((f) => gameLab.inspect().frames > f + 2, state.frames)
        const { PNG } = await import('pngjs')
        const shot = PNG.sync.read(await p.screenshot({ path: info.outputPath('check.png') }))
        const center = shot.data.subarray(shot.width * 4 * 150, shot.width * 4 * 350)
        assert(new Set(center).size > 32, 'Blank or flat render')
        console.log(state)
        assert.equal(errors.length, 0)
      } finally {
        await server?.close()
        rmSync(root, { recursive: true, force: true })
      }
    },
  )
}
