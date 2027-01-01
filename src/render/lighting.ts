import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { LightProbeGrid } from 'three/addons/lighting/LightProbeGrid.js'
import { SunLight } from 'three/addons/lights/SunLight.js'
import { SunLightNode } from 'three/addons/lights/SunLightNode.js'
import { SkyMesh } from 'three/addons/objects/SkyMesh.js'
import * as T from 'three/webgpu'
import type { QualitySettings } from './quality'

SunLight.registerNode(SunLightNode)

export interface LightingRig {
  sun: SunLight
  sky: SkyMesh
  environment: T.Texture
  probes: LightProbeGrid
  apply(settings: QualitySettings): void
  bakeProbes(bounces?: number): Promise<{ probes: number; bounces: number; ms: number }>
  probeInfo(): Record<string, unknown>
  dispose(): void
}

/**
 * r188 lighting: SunLight with cascaded shadow maps, SkyMesh background, procedural
 * RoomEnvironment PMREM for image-based lighting, and a LightProbeGrid for baked
 * position-dependent diffuse GI (baked on demand with gameLab.bakeProbes()).
 */
export function createLighting(
  scene: T.Scene,
  renderer: T.WebGPURenderer,
  camera: T.Camera,
): LightingRig {
  const sun = new SunLight(0xffe2b8, 3.2)
  sun.name = 'sun'
  sun.position.set(-6, 7, 4)
  sun.shadow.bias = -0.0002
  sun.shadow.normalBias = 0.02
  sun.shadow.mapSize.set(2048, 2048)

  const hemi = new T.HemisphereLight(0xbcd8ff, 0x1d3a4a, 0.25)
  hemi.name = 'sky-fill'

  const sky = new SkyMesh()
  sky.name = 'sky'
  sky.scale.setScalar(4000)
  sky.rayleigh.value = 2.2
  sky.mieCoefficient.value = 0.012
  sky.mieDirectionalG.value = 0.8
  const sunDir = sun.position.clone().normalize()
  sky.sunPosition.value.copy(sunDir)

  const pmrem = new T.PMREMGenerator(renderer)
  // RoomEnvironment is a Scene; constructing it dispatches a __THREE_DEVTOOLS__ 'observe'
  // event, and threejs-devtools-mcp keeps the first scene it sees. Hide the hook while
  // building it so the DevTools MCP stays attached to the game scene.
  const devtoolsHost = globalThis as { __THREE_DEVTOOLS__?: EventTarget }
  const devtoolsHook = devtoolsHost.__THREE_DEVTOOLS__
  devtoolsHost.__THREE_DEVTOOLS__ = undefined
  const room = new RoomEnvironment()
  devtoolsHost.__THREE_DEVTOOLS__ = devtoolsHook
  const environment = pmrem.fromScene(room, 0.04).texture
  pmrem.dispose()
  scene.environment = environment
  scene.environmentIntensity = 0.45

  sky.visible = false
  scene.background = new T.Color(0x9fc4d6)
  scene.add(sun, hemi, sky)

  const probes = new LightProbeGrid(24, 8, 24, 6, 3, 6)
  probes.name = 'light-probe-grid'
  probes.position.set(0, 3, -2)
  probes.intensity = 0
  scene.add(probes)
  let baked: { probes: number; bounces: number; ms: number } | null = null

  return {
    sun,
    sky,
    environment,
    probes,
    apply(settings) {
      renderer.shadowMap.enabled = settings.shadows
      sun.castShadow = settings.shadows
      void camera
    },
    async bakeProbes(bounces = 2) {
      const t0 = performance.now()
      await probes.bake(renderer, scene, { cubemapSize: 8, bounces, near: 0.1, far: 60 })
      probes.intensity = 0.6
      const res = probes.resolution
      baked = { probes: res.x * res.y * res.z, bounces, ms: Math.round(performance.now() - t0) }
      return baked
    },
    probeInfo() {
      return { baked, intensity: probes.intensity, resolution: probes.resolution.toArray() }
    },
    dispose() {
      environment.dispose()
      sky.geometry.dispose()
      probes.dispose()
    },
  }
}
