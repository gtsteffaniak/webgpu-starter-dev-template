import { CSMShadowNode } from 'three/addons/csm/CSMShadowNode.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { SkyMesh } from 'three/addons/objects/SkyMesh.js'
import * as T from 'three/webgpu'
import type { QualitySettings } from './quality'

export interface LightingRig {
  sun: T.DirectionalLight
  sky: SkyMesh
  environment: T.Texture
  csm: CSMShadowNode | null
  apply(settings: QualitySettings): void
  update(): void
  dispose(): void
}

/**
 * Sun + sky + image-based lighting.
 * The environment is a procedural sky baked with PMREMGenerator, so no HDR file is needed.
 */
export function createLighting(
  scene: T.Scene,
  renderer: T.WebGPURenderer,
  camera: T.Camera,
): LightingRig {
  const sun = new T.DirectionalLight(0xffe2b8, 3.2)
  sun.name = 'sun'
  sun.position.set(-6, 7, 4)
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.02
  const shadowCam = sun.shadow.camera
  shadowCam.left = -9
  shadowCam.right = 9
  shadowCam.top = 9
  shadowCam.bottom = -9
  shadowCam.near = 0.5
  shadowCam.far = 30

  const hemi = new T.HemisphereLight(0xbcd8ff, 0x1d3a4a, 0.35)
  hemi.name = 'sky-fill'

  const sky = new SkyMesh()
  sky.name = 'sky'
  sky.scale.setScalar(4000)
  sky.turbidity.value = 6
  sky.rayleigh.value = 2.2
  sky.mieCoefficient.value = 0.004
  sky.mieDirectionalG.value = 0.8
  const sunDir = sun.position.clone().normalize()
  sky.sunPosition.value.copy(sunDir)

  // Procedural IBL: render the sky (plus a dim room fill) into a PMREM.
  const pmrem = new T.PMREMGenerator(renderer)
  const envScene = new T.Scene()
  const envSky = new SkyMesh()
  envSky.scale.setScalar(4000)
  envSky.sunPosition.value.copy(sunDir)
  envSky.turbidity.value = 6
  envSky.rayleigh.value = 2.2
  // envSky omitted: SkyMesh radiance is too bright for PMREM here
  const room = new RoomEnvironment()
  room.scale.setScalar(1)
  envScene.add(room)
  const environment = pmrem.fromScene(envScene, 0.04).texture
  pmrem.dispose()
  scene.environment = environment
  scene.environmentIntensity = 0.45

  sky.visible = false
  scene.background = new T.Color(0x9fc4d6)
  scene.add(sun, sun.target, hemi, sky)

  let csm: CSMShadowNode | null = null

  const rig: LightingRig = {
    sun,
    sky,
    environment,
    get csm() {
      return csm
    },
    apply(settings) {
      renderer.shadowMap.enabled = settings.shadows
      sun.castShadow = settings.shadows
      if (sun.shadow.mapSize.x !== settings.shadowMapSize) {
        sun.shadow.mapSize.set(settings.shadowMapSize, settings.shadowMapSize)
        sun.shadow.map?.dispose()
        sun.shadow.map = null
      }
      if (settings.csm && settings.shadows) {
        if (!csm) {
          csm = new CSMShadowNode(sun, { cascades: 3, maxFar: 40, mode: 'practical' })
          csm.fade = true
        }
        sun.shadow.shadowNode = csm
      } else {
        sun.shadow.shadowNode = undefined as unknown as typeof sun.shadow.shadowNode
      }
      sun.shadow.needsUpdate = true
      void camera
    },
    update() {
      csm?.updateBefore(undefined as never)
    },
    dispose() {
      environment.dispose()
      sky.geometry.dispose()
    },
  }
  return rig
}
