import * as T from 'three/webgpu'
import { createGull } from './animation/gull'
import gullUrl from './art/gull.glb?url'
import buoyOptUrl from './art/optimized/buoy.glb?url'
import gullOptUrl from './art/optimized/gull.glb?url'
import fabricAlbedoUrl from './art/textures/fabric-albedo.png?url'
import fabricNormalUrl from './art/textures/fabric-normal.png?url'
import fabricOrmUrl from './art/textures/fabric-orm.png?url'
import ktx2Url from './art/textures/paint-albedo.ktx2?url'
import rockAlbedoUrl from './art/textures/rock-albedo.png?url'
import rockNormalUrl from './art/textures/rock-normal.png?url'
import rockOrmUrl from './art/textures/rock-orm.png?url'
import steelAlbedoUrl from './art/textures/steel-albedo.png?url'
import steelNormalUrl from './art/textures/steel-normal.png?url'
import steelOrmUrl from './art/textures/steel-orm.png?url'
import { createGLTFLoader, createKTX2Loader } from './assets/loaders'
import { describeGpuAdapter, detectGpuAdapter, showSoftwareGpuBanner } from './debug/gpu'
import { attachInspector } from './debug/scene'
import { buildViews } from './debug/views'
import { createLighting } from './render/lighting'
import { bakeLightmap } from './render/lightmap'
import { fabricMaterial } from './render/materials'
import { createPostStack } from './render/post'
import {
  type AoMode,
  aoModeFromSearch,
  isAoMode,
  isQualityLevel,
  QUALITY_PRESETS,
  type QualityLevel,
  qualityFromSearch,
} from './render/quality'
import { createScenery } from './render/scenery'
import { sheet } from './sheets'
import { cloth } from './simulation/cloth'
import { attach } from './visual'

const hudEl = document.querySelector('output')
if (!hudEl) throw Error('Missing <output> HUD element.')
const hud = hudEl

// Guard WebGPURenderer.getContext() in dev before renderer.init() completes so
// threejs-devtools-mcp's __THREE_DEVTOOLS__ 'observe' hook does not throw
// TypeError (reading 'getCanvasTarget') during construction.
function installDevtoolsWebGpuGuard() {
  const proto = T.WebGPURenderer.prototype as T.WebGPURenderer & {
    __devtoolsGetContextGuarded?: boolean
  }
  if (proto.__devtoolsGetContextGuarded) return
  const origGetContext = proto.getContext
  proto.getContext = function (this: T.WebGPURenderer) {
    try {
      return origGetContext.call(this)
    } catch {
      return null as unknown as ReturnType<typeof origGetContext>
    }
  }
  proto.__devtoolsGetContextGuarded = true
}

async function start() {
  if (import.meta.env.DEV) installDevtoolsWebGpuGuard()

  const renderer = new T.WebGPURenderer({ antialias: false })
  await renderer.init()
  if (!('isWebGPUBackend' in renderer.backend)) {
    throw Error('WebGPU required. Use HTTPS or localhost on a supported device.')
  }

  const gpuDevice = (renderer.backend as { device?: GPUDevice }).device
  gpuDevice?.lost.then((info) => {
    console.error('WebGPU device lost:', info.reason, info.message)
    hud.value = `WebGPU device lost (${info.reason || 'unknown'}). Reload to recover.`
  })

  document.body.append(renderer.domElement)

  // Report which WebGPU adapter is rendering: HUD line, gameLab.inspect().gpu, and (dev only)
  // a dismissible warning banner when the adapter is a software/fallback one.
  const gpuAdapter = import.meta.env.DEV ? await detectGpuAdapter(gpuDevice) : undefined
  if (import.meta.env.DEV && gpuAdapter) {
    const status = document.getElementById('gpu-status')
    if (status) {
      status.hidden = false
      status.textContent = `GPU: ${describeGpuAdapter(gpuAdapter)} (${gpuAdapter.realGpu ? 'real GPU' : 'software'})`
    }
    if (gpuAdapter.software) showSoftwareGpuBanner(gpuAdapter)
  }

  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(48, 1, 0.1, 80)
  scene.fog = new T.FogExp2(0xb9d3dc, 0.018)

  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.0
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap

  let quality: QualityLevel = qualityFromSearch(location.search)
  let aoOverride: AoMode | undefined = aoModeFromSearch(location.search)
  const lighting = createLighting(scene, renderer, camera)
  // Auxiliary scenes (RoomEnvironment) can steal the DevTools MCP scene; re-announce ours.
  const devtoolsHook = (globalThis as { __THREE_DEVTOOLS__?: EventTarget }).__THREE_DEVTOOLS__
  devtoolsHook?.dispatchEvent(new CustomEvent('observe', { detail: scene }))
  const post = createPostStack(renderer, scene, camera)
  let cameraLocked = false
  let lastPhase = 0
  let gullManual = false

  const offscreen = import.meta.env.DEV && location.search.includes('offscreen')
  let offscreenTarget: T.RenderTarget | undefined
  let offscreenCanvas: HTMLCanvasElement | undefined
  let offscreenCtx: CanvasRenderingContext2D | null = null

  function resize() {
    const w = Math.max(1, Math.floor(innerWidth))
    const h = Math.max(1, Math.floor(innerHeight))
    camera.aspect = w / h
    if (!cameraLocked) {
      camera.position.set(0, 5, Math.max(9, 6 / camera.aspect))
      camera.lookAt(0, 0, -0.5)
    }
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(Math.min(devicePixelRatio, QUALITY_PRESETS[quality].pixelRatio))
    renderer.setSize(w, h)
    if (offscreenTarget && offscreenCanvas) {
      const rw = Math.max(64, Math.ceil(w / 64) * 64)
      offscreenTarget.setSize(rw, h)
      offscreenCanvas.width = rw
      offscreenCanvas.height = h
      renderer.domElement.width = rw
      renderer.domElement.height = h
    }
  }
  resize()
  addEventListener('resize', resize)

  const player = new T.Group()
  const visual = attach(player, { renderer })
  player.name = 'player-buoy'
  await visual.ready
  player.position.set(0, 0.28, 2)

  const water = sheet(false)
  const flag = cloth()
  flag.mesh.position.set(-3.1, 2.45, -3)

  const pole = new T.Mesh(new T.CylinderGeometry(0.04, 0.06, 3), new T.MeshStandardMaterial())
  pole.position.set(-4, 1.5, -3)

  const ring = new T.Mesh(
    new T.TorusGeometry(0.89, 0.085, 12, 48),
    new T.MeshStandardMaterial({ color: 0xffac12, emissive: 0x9b4800 }),
  )
  ring.position.set(0, 0.45, -6)

  // Textured PBR props and scenery.
  const texLoader = new T.TextureLoader()
  const [
    rockAlbedo,
    rockNormal,
    rockOrm,
    steelAlbedo,
    steelNormal,
    steelOrm,
    fabricAlbedo,
    fabricNormal,
    fabricOrm,
    gullGltf,
  ] = await Promise.all([
    texLoader.loadAsync(rockAlbedoUrl),
    texLoader.loadAsync(rockNormalUrl),
    texLoader.loadAsync(rockOrmUrl),
    texLoader.loadAsync(steelAlbedoUrl),
    texLoader.loadAsync(steelNormalUrl),
    texLoader.loadAsync(steelOrmUrl),
    texLoader.loadAsync(fabricAlbedoUrl),
    texLoader.loadAsync(fabricNormalUrl),
    texLoader.loadAsync(fabricOrmUrl),
    createGLTFLoader(renderer).loadAsync(gullUrl),
  ])
  const scenery = createScenery({
    rockAlbedo,
    rockNormal,
    rockOrm,
    steelAlbedo,
    steelNormal,
    steelOrm,
  })

  const fabric = fabricMaterial({ albedo: fabricAlbedo, normal: fabricNormal, orm: fabricOrm })
  const flagMat = flag.mesh.material as T.MeshStandardNodeMaterial
  flagMat.map = fabric.map
  flagMat.normalMap = fabric.normalMap
  flagMat.roughnessMap = fabric.roughnessMap
  flagMat.aoMap = fabric.aoMap
  flagMat.needsUpdate = true

  pole.material = new T.MeshStandardMaterial({
    map: steelAlbedo,
    normalMap: steelNormal,
    roughnessMap: steelOrm,
    metalnessMap: steelOrm,
    roughness: 1,
    metalness: 1,
  })
  pole.castShadow = true
  pole.receiveShadow = true

  const ringMat = ring.material as T.MeshStandardMaterial
  ringMat.metalness = 0.9
  ringMat.roughness = 0.25
  ringMat.emissiveIntensity = 1.6
  ring.castShadow = true

  const gull = createGull(gullGltf)
  water.mesh.receiveShadow = true

  scene.add(water.mesh, flag.mesh, pole, player, ring, scenery, gull.root)

  function resolveQualitySettings(level: QualityLevel) {
    const preset = QUALITY_PRESETS[level]
    if (!aoOverride) return preset
    return {
      ...preset,
      ao: aoOverride !== 'none',
      aoMode: aoOverride,
    }
  }

  function applyQuality(level: QualityLevel) {
    quality = level
    const settings = resolveQualitySettings(level)
    lighting.apply(settings)
    post.setQuality(settings)
    renderer.setPixelRatio(Math.min(devicePixelRatio, settings.pixelRatio))
    return settings.level
  }

  function applyAoMode(mode: AoMode) {
    aoOverride = mode
    applyQuality(quality)
    return mode
  }
  applyQuality(quality)
  water.mesh.name = 'water'
  flag.mesh.name = 'cloth'
  pole.name = 'flagpole'
  pole.userData.editable = true
  ring.name = 'target-ring'

  const searchParams = new URLSearchParams(location.search)
  const rigid = searchParams.has('physics')
    ? await (await import('./simulation/rigid')).createRigidDemo(scene)
    : undefined
  const avbd = searchParams.has('avbd')
    ? await (await import('./simulation/avbd')).createAvbdDemo(renderer, scene, [
        player.position.x,
        player.position.y,
        player.position.z,
      ])
    : undefined

  let tick = 0
  let score = 0
  let round = 0
  let v = 0
  let target = 0
  let paused = false
  let frames = 0

  const keys = new Set<string>()
  addEventListener('keydown', (e) => keys.add(e.key))
  addEventListener('keyup', (e) => keys.delete(e.key))
  addEventListener('blur', () => keys.clear())

  function steer(x: number) {
    if (Number.isFinite(x)) target = T.MathUtils.clamp(x, -3, 3)
  }

  let pointer: number | undefined
  renderer.domElement.onpointerdown = (e) => {
    pointer = e.pointerId
    renderer.domElement.setPointerCapture(e.pointerId)
    steer(7 * (e.clientX / innerWidth - 0.5))
  }
  renderer.domElement.onpointermove = (e) => {
    if (pointer === e.pointerId) steer(7 * (e.clientX / innerWidth - 0.5))
  }
  renderer.domElement.onlostpointercapture = () => {
    pointer = undefined
  }

  function step() {
    steer(target + (+keys.has('ArrowRight') - +keys.has('ArrowLeft')) * 0.16)
    const p = player.position
    v = 0.78 * v + 0.07 * (target - p.x)
    p.x += v
    player.rotation.z = -v
    visual.update(1 / 30)
    rigid?.step()
    avbd?.step(1 / 30, [p.x, p.y, p.z])
    water.step(renderer, tick / 30, p.x)
    flag.step(renderer, tick / 30)
    gull.update(1 / 30, player.position.clone().add(new T.Vector3(0, 0.6, 0)))
    // Alternate flight modes so crossfades are visible during play.
    const phase = Math.floor(tick / 150) % 3
    const wanted = (['fly', 'glide', 'fly'] as const)[phase]
    // A manual gameLab.gullState() holds until the automatic phase changes.
    if (phase !== lastPhase) {
      lastPhase = phase
      gullManual = false
    }
    if (!gullManual && gull.state !== wanted) gull.setState(wanted, 0.6)
    ring.position.z += 0.11
    if (ring.position.z >= 2) {
      if (Math.abs(ring.position.x - p.x) < 0.65) score++
      ring.position.set([2, -2, 1, -1, 0][round++ % 5], 0.45, -6)
    }
    tick++
    hud.value = `${score} / ${round}`
  }

  let last = performance.now()
  let debt = 0
  const inspector = import.meta.env.DEV ? attachInspector(scene, camera, renderer) : undefined
  if (import.meta.env.DEV) {
    const session = crypto.randomUUID()
    Object.assign(window, {
      gameLab: Object.freeze({
        ...inspector,
        inspect: () => ({
          session,
          tick,
          frames,
          paused,
          score,
          round,
          x: player.position.x,
          target,
          revision: visual.revision,
          swapFailure: visual.failure,
          backend: 'WebGPU',
          gpu: gpuAdapter ?? null,
          realGpu: gpuAdapter?.realGpu ?? false,
          rigid: rigid?.inspect(),
          avbd: avbd?.inspect(),
          quality,
          aoMode: resolveQualitySettings(quality).aoMode,
          gull: gull.inspect(),
          visual: visual.inspect(),
        }),
        pause: (value: boolean) => {
          paused = value === true
        },
        steer,
        quality: (level?: string) => (isQualityLevel(level) ? applyQuality(level) : quality),
        aoMode: (mode?: string) =>
          isAoMode(mode) ? applyAoMode(mode) : resolveQualitySettings(quality).aoMode,
        readAvbd: () => avbd?.read(),
        post: () => post.describe(),
        gullState: (name: string, fade?: number) => {
          gullManual = true
          return gull.setState(name, fade)
        },
        compressedAssets: async () => {
          const loader = createGLTFLoader(renderer)
          const [buoyOpt, gullOpt] = await Promise.all([
            loader.loadAsync(buoyOptUrl),
            loader.loadAsync(gullOptUrl),
          ])
          let meshes = 0
          buoyOpt.scene.traverse((o) => {
            if ((o as T.Mesh).isMesh) meshes++
          })
          const tex = await createKTX2Loader(renderer).loadAsync(ktx2Url)
          const image = tex.image as { width: number; height: number }
          return {
            buoyMeshes: meshes,
            buoyMaps: (() => {
              let maps = 0
              buoyOpt.scene.traverse((o) => {
                const m = (o as T.Mesh).material as T.MeshStandardMaterial | undefined
                if (m?.normalMap) maps++
              })
              return maps
            })(),
            gullSkins: (() => {
              let skins = 0
              gullOpt.scene.traverse((o) => {
                if ((o as T.SkinnedMesh).isSkinnedMesh) skins++
              })
              return skins
            })(),
            gullClips: gullOpt.animations.map((c) => c.name),
            ktx2: [image.width, image.height],
          }
        },
        bakeProbes: (bounces = 2) => lighting.bakeProbes(bounces),
        probes: () => lighting.probeInfo(),
        bakeLightmap: (iterations = 60) => {
          const targets: T.Object3D[] = []
          scenery.traverse((o) => {
            // LOD levels share materials; baking one level would tint the others, so skip LODs.
            if ((o as T.Mesh).isMesh && o.name !== '' && !(o.parent as T.LOD)?.isLOD)
              targets.push(o)
          })
          return bakeLightmap(renderer, camera, [pole, ...targets], { iterations })
        },
        views: () => Object.keys(buildViews(player)),
        view: (name: string) => {
          if (name === 'gameplay') {
            cameraLocked = false
            camera.fov = 48
            resize()
            return true
          }
          const v = buildViews(player)[name]
          if (!v) return false
          cameraLocked = true
          camera.fov = v.fov ?? 48
          camera.position.fromArray(v.position)
          camera.lookAt(new T.Vector3().fromArray(v.focus))
          camera.updateProjectionMatrix()
          return true
        },
        advance: (count: number) => {
          if (paused && Number.isInteger(count)) {
            for (let i = 0; i < Math.min(count, 120); i++) step()
          }
        },
      }),
    })
  }

  // Headless CI can lack a WebGPU swap chain. Exercise the same shaders offscreen.
  if (offscreen) {
    const rw = Math.max(64, Math.ceil(Math.max(1, Math.floor(innerWidth)) / 64) * 64)
    const h = Math.max(1, Math.floor(innerHeight))
    offscreenTarget = new T.RenderTarget(rw, h, { colorSpace: T.SRGBColorSpace })
    renderer.setRenderTarget(offscreenTarget)
    offscreenCanvas = document.createElement('canvas')
    offscreenCanvas.width = rw
    offscreenCanvas.height = h
    offscreenCanvas.style.width = '100vw'
    offscreenCanvas.style.height = '100vh'
    renderer.domElement.replaceWith(offscreenCanvas)
    offscreenCtx = offscreenCanvas.getContext('2d')
    if (!offscreenCtx) throw Error('Could not acquire 2D context for offscreen diagnostic canvas.')

    // Forward renderer.domElement.toDataURL to the visible 2D offscreen canvas so
    // threejs-devtools-mcp's take_screenshot captures real pixels in ?offscreen mode.
    renderer.domElement.width = rw
    renderer.domElement.height = h
    renderer.domElement.toDataURL = (type?: string, quality?: number) =>
      offscreenCanvas ? offscreenCanvas.toDataURL(type, quality) : ''

    let pending = false
    renderer.setAnimationLoop(async () => {
      if (pending || !offscreenTarget || !offscreenCanvas || !offscreenCtx) return
      pending = true
      if (!paused) step()
      post.render()
      inspector?.sample()
      const cw = offscreenCanvas.width
      const ch = offscreenCanvas.height
      const bytes = await renderer.readRenderTargetPixelsAsync(offscreenTarget, 0, 0, cw, ch)
      const data = offscreenCtx.createImageData(cw, ch)
      data.data.set(new Uint8Array(bytes.buffer, bytes.byteOffset, cw * ch * 4))
      offscreenCtx.putImageData(data, 0, 0)
      frames++
      pending = false
    })
    return
  }

  renderer.setAnimationLoop(() => {
    const now = performance.now()
    if (!paused) debt += Math.min(0.1, (now - last) / 1000)
    last = now
    while (!paused && debt >= 1 / 30) {
      step()
      debt -= 1 / 30
    }
    post.render()
    inspector?.sample()
    frames++
  })
}

start().catch((e) => {
  hud.value = String(e)
  console.error(e)
})
