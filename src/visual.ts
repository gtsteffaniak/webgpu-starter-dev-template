import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import * as T from 'three/webgpu'
import model from './art/buoy.glb?url'
import paint from './art/paint.png?url'

export function attach(root: T.Group) {
  let failure: string | null = null
  let revision = 0
  let ticket = 0
  let mesh: T.Group | undefined
  let mixer: T.AnimationMixer | undefined
  let phase = 0

  function release(group: T.Group) {
    const resources = new Set<{ dispose(): void }>()
    group.traverse((o) => {
      if (o instanceof T.Mesh) {
        resources.add(o.geometry)
        for (const m of [o.material].flat()) {
          resources.add(m)
          for (const value of Object.values(m)) {
            if (value instanceof T.Texture) resources.add(value)
          }
        }
        if (o instanceof T.SkinnedMesh) resources.add(o.skeleton)
      }
    })
    for (const r of resources) r.dispose()
  }

  let glb = model
  let png = paint

  async function swap() {
    const id = ++ticket
    const g = await new GLTFLoader().loadAsync(glb)
    let map: T.Texture
    try {
      map = await new T.TextureLoader().loadAsync(png)
    } catch (e) {
      release(g.scene)
      throw e
    }
    if (id !== ticket) {
      release(g.scene)
      map.dispose()
      return
    }
    map.flipY = false
    map.colorSpace = T.SRGBColorSpace
    const oldMaps = new Set<T.Texture>()
    const used = new Set<T.Texture>()
    g.scene.traverse((o) => {
      if (o instanceof T.Mesh) {
        for (const m of [o.material].flat()) {
          if (m.map) oldMaps.add(m.map)
          m.map = map
          m.needsUpdate = true
          for (const value of Object.values(m)) {
            if (value instanceof T.Texture) used.add(value)
          }
        }
      }
    })
    for (const t of oldMaps) {
      if (!used.has(t)) t.dispose()
    }
    const next = new T.AnimationMixer(g.scene)
    if (g.animations.length) {
      next.clipAction(g.animations[0]).play()
      next.setTime(phase)
    }
    if (mesh) {
      root.remove(mesh)
      mixer?.stopAllAction()
      mixer?.uncacheRoot(mesh)
      release(mesh)
    }
    mesh = g.scene
    root.add(mesh)
    mixer = next
    failure = null
    revision++
  }

  if (import.meta.hot) {
    import.meta.hot.accept('./art/buoy.glb?url', (m) => {
      if (m) {
        glb = m.default
        swap().catch((e) => {
          failure = String(e)
          console.warn('Asset swap failed; keeping last good visual', e)
        })
      }
    })
    import.meta.hot.accept('./art/paint.png?url', (m) => {
      if (m) {
        png = m.default
        swap().catch((e) => {
          failure = String(e)
          console.warn('Asset swap failed; keeping last good visual', e)
        })
      }
    })
  }

  return {
    ready: swap(),
    update(dt: number) {
      phase += dt
      mixer?.update(dt)
    },
    get revision() {
      return revision
    },
    get failure() {
      return failure
    },
  }
}
