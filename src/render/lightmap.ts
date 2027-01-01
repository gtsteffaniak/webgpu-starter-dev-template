import { ProgressiveLightMap as ProgressiveLightMapGPU } from 'three/addons/misc/ProgressiveLightMapGPU.js'
import * as T from 'three/webgpu'

export interface BakeResult {
  objects: string[]
  resolution: number
  iterations: number
  png: string
}

/**
 * Bake static lighting into a lightmap with three's ProgressiveLightMapGPU (WebGPU).
 * Objects must have uv and normal attributes. The bake assigns `material.lightMap`
 * and a packed `uv1`, and returns the accumulated lightmap as a PNG data URL.
 */
export async function bakeLightmap(
  renderer: T.WebGPURenderer,
  camera: T.Camera,
  objects: T.Object3D[],
  options: { resolution?: number; iterations?: number } = {},
): Promise<BakeResult> {
  const resolution = options.resolution ?? 512
  const iterations = options.iterations ?? 60
  const plm = new ProgressiveLightMapGPU(renderer, resolution)
  const meshes: T.Mesh[] = []
  for (const o of objects) {
    o.traverse((c) => {
      if ((c as T.Mesh).isMesh && !Array.isArray((c as T.Mesh).material)) meshes.push(c as T.Mesh)
    })
  }
  const lights: T.Object3D[] = []
  objects[0]?.parent?.traverse((c) => {
    if ((c as T.Light).isLight) lights.push(c)
  })
  // Work on cloned geometry so packed uv1 never leaks into shared runtime geometry,
  // and seed uv1 from uv so no material samples a missing attribute during the bake.
  for (const m of meshes) {
    m.geometry = m.geometry.clone()
    const uv = m.geometry.getAttribute('uv')
    if (uv && !m.geometry.getAttribute('uv1')) m.geometry.setAttribute('uv1', uv.clone())
  }
  plm.addObjectsToLightMap([...meshes, ...lights])
  for (let i = 0; i < iterations; i++) plm.update(camera, 100, true)

  const target = (plm as unknown as { _progressiveLightMap2: T.RenderTarget })._progressiveLightMap2
  const data = await renderer.readRenderTargetPixelsAsync(target, 0, 0, resolution, resolution)
  const canvas = document.createElement('canvas')
  canvas.width = resolution
  canvas.height = resolution
  const ctx = canvas.getContext('2d')
  if (!ctx) throw Error('2D context unavailable')
  const image = ctx.createImageData(resolution, resolution)
  const src = data as unknown as ArrayLike<number>
  if (data instanceof Float32Array || data instanceof Uint16Array) {
    for (let i = 0; i < resolution * resolution; i++) {
      for (let c = 0; c < 3; c++) {
        const v =
          data instanceof Uint16Array ? T.DataUtils.fromHalfFloat(src[i * 4 + c]) : src[i * 4 + c]
        image.data[i * 4 + c] = Math.round(Math.min(1, Math.max(0, v)) * 255)
      }
      image.data[i * 4 + 3] = 255
    }
  } else {
    image.data.set(
      new Uint8Array(
        (data as Uint8Array).buffer,
        (data as Uint8Array).byteOffset,
        resolution * resolution * 4,
      ),
    )
  }
  ctx.putImageData(image, 0, 0)
  return {
    objects: meshes.map((m) => m.name || m.type),
    resolution,
    iterations,
    png: canvas.toDataURL('image/png'),
  }
}
