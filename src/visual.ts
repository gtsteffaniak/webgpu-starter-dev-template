import { mix, texture, vec3 } from 'three/tsl'
import * as T from 'three/webgpu'
import model from './art/buoy.glb?url'
import paint from './art/paint.png?url'
import { createGLTFLoader } from './assets/loaders'

export interface VisualOptions {
  renderer?: T.WebGPURenderer
}

/**
 * Loads the player visual (GLB) and the hot-swappable paint texture.
 *
 * PBR preservation: maps authored in the GLB (base colour, normal, ORM, emissive) are kept.
 * The paint texture is only used as the base colour map of materials that ship without one;
 * when a material already has its own base colour map, paint is applied as a subtle
 * multiply tint through a TSL colour node instead of replacing the authored map.
 */
export function attach(root: T.Group, options: VisualOptions = {}) {
  let failure: string | null = null
  let revision = 0
  let ticket = 0
  let mesh: T.Group | undefined
  let mixer: T.AnimationMixer | undefined
  let phase = 0
  const clips: string[] = []
  let preservedMaps = 0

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
    const loader = createGLTFLoader(options.renderer)
    const g = await loader.loadAsync(glb)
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
    map.wrapS = T.RepeatWrapping
    map.wrapT = T.RepeatWrapping

    let preserved = 0
    let paintUsed = false
    g.scene.traverse((o) => {
      if (!(o instanceof T.Mesh)) return
      o.castShadow = true
      o.receiveShadow = true
      for (const m of [o.material].flat()) {
        const std = m as T.MeshStandardMaterial
        if (std.map) {
          // Keep the authored PBR maps. Tint with the paint texture only for the painted hull.
          preserved++
          if (std.name === 'buoy-paint') {
            const node = std as unknown as T.MeshStandardNodeMaterial
            tintWithPaint(node, std.map, map)
          }
        } else if (!std.map && std.name !== 'buoy-lamp') {
          std.map = map
          paintUsed = true
        }
        std.needsUpdate = true
      }
    })
    if (!paintUsed) {
      // Paint still participates in swaps (revision) even when every material has authored maps.
      paintTextures.add(map)
    }
    preservedMaps = preserved

    const next = new T.AnimationMixer(g.scene)
    clips.length = 0
    for (const clip of g.animations) clips.push(clip.name)
    const float = g.animations.find((c) => c.name === 'float') ?? g.animations[0]
    if (float) {
      next.clipAction(float).play()
      next.setTime(phase)
    }
    const dent = g.animations.find((c) => c.name === 'dent-pulse')
    if (dent) next.clipAction(dent).play()

    if (mesh) {
      root.remove(mesh)
      mixer?.stopAllAction()
      mixer?.uncacheRoot(mesh)
      release(mesh)
    }
    for (const t of paintTextures) {
      if (t !== map && !paintUsed) {
        t.dispose()
        paintTextures.delete(t)
      }
    }
    mesh = g.scene
    root.add(mesh)
    mixer = next
    failure = null
    revision++
  }

  const paintTextures = new Set<T.Texture>()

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
    inspect() {
      const materials: object[] = []
      mesh?.traverse((o) => {
        if (o instanceof T.Mesh) {
          for (const m of [o.material].flat()) {
            const s = m as T.MeshStandardMaterial
            materials.push({
              name: s.name,
              map: s.map?.name || (s.map ? 'baseColor' : null),
              normalMap: !!s.normalMap,
              roughnessMap: !!s.roughnessMap,
              metalnessMap: !!s.metalnessMap,
              aoMap: !!s.aoMap,
              emissiveMap: !!s.emissiveMap,
            })
          }
        }
      })
      return { clips: [...clips], preservedMaps, materials }
    },
  }
}

function tintWithPaint(node: T.MeshStandardNodeMaterial, base: T.Texture, paintTex: T.Texture) {
  const paintSample = texture(paintTex)
  const baseSample = texture(base)
  // Luminance of the paint modulates the authored albedo slightly (detail tint), never replaces it.
  const lum = paintSample.r.mul(0.3).add(paintSample.g.mul(0.5)).add(paintSample.b.mul(0.2))
  node.colorNode = baseSample.rgb.mul(mix(vec3(1), vec3(lum.mul(0.6).add(0.7)), 0.35))
}
