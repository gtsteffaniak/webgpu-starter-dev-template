import * as T from 'three/webgpu'
import { attachInspector } from './debug/scene'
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

  const renderer = new T.WebGPURenderer({ antialias: true })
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

  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(48, 1, 0.1, 55)
  scene.background = new T.Color(0xc7e8ee)
  scene.fog = new T.FogExp2(0xc7e8ee, 0.06)

  const offscreen = import.meta.env.DEV && location.search.includes('offscreen')
  let offscreenTarget: T.RenderTarget | undefined
  let offscreenCanvas: HTMLCanvasElement | undefined
  let offscreenCtx: CanvasRenderingContext2D | null = null

  function resize() {
    const w = Math.max(1, Math.floor(innerWidth))
    const h = Math.max(1, Math.floor(innerHeight))
    camera.aspect = w / h
    camera.position.set(0, 5, Math.max(9, 6 / camera.aspect))
    camera.lookAt(0, 0, -0.5)
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5))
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

  const sun = new T.DirectionalLight(0xfff0cd, 3)
  sun.position.set(-4, 6, 3)

  const player = new T.Group()
  const visual = attach(player)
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

  scene.add(
    sun,
    new T.HemisphereLight(0xffffee, 0x728998, 1.6),
    water.mesh,
    flag.mesh,
    pole,
    player,
    ring,
  )
  water.mesh.name = 'water'
  flag.mesh.name = 'cloth'
  pole.name = 'flagpole'
  pole.userData.editable = true
  ring.name = 'target-ring'

  const rigid = new URLSearchParams(location.search).has('physics')
    ? await (await import('./simulation/rigid')).createRigidDemo(scene)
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
    water.step(renderer, tick / 30, p.x)
    flag.step(renderer, tick / 30)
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
          rigid: rigid?.inspect(),
        }),
        pause: (value: boolean) => {
          paused = value === true
        },
        steer,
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
      renderer.render(scene, camera)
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
    renderer.render(scene, camera)
    inspector?.sample()
    frames++
  })
}

start().catch((e) => {
  hud.value = String(e)
  console.error(e)
})
