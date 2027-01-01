import { lodDither } from 'three/tsl'
import * as T from 'three/webgpu'

export interface LodLevel {
  object: T.Object3D
  distance: number
}

/**
 * Build a THREE.LOD from levels sorted by distance. With `dither`, r188 LOD transitions
 * crossfade adjacent levels with a screen-door dither (material.maskNode = lodDither()).
 * Materials are cloned per level so the dither mask does not leak to other users.
 */
export function createLOD(
  name: string,
  levels: LodLevel[],
  hysteresis = 0.1,
  options: { dither?: boolean } = {},
) {
  const lod = new T.LOD()
  lod.name = name
  lod.transition = options.dither === true
  for (const level of [...levels].sort((a, b) => a.distance - b.distance)) {
    level.object.traverse((o) => {
      if (o instanceof T.Mesh) {
        o.castShadow = true
        o.receiveShadow = true
        if (options.dither) {
          const mats = (Array.isArray(o.material) ? o.material : [o.material]).map((m) => {
            const c = m.clone() as T.NodeMaterial
            c.maskNode = lodDither()
            return c
          })
          o.material = Array.isArray(o.material) ? mats : mats[0]
        }
      }
    })
    lod.addLevel(level.object, level.distance, hysteresis)
  }
  return lod
}

/** InstancedMesh helper: one draw call for many copies of a mesh. */
export function createInstanced(
  name: string,
  geometry: T.BufferGeometry,
  material: T.Material,
  transforms: { position: [number, number, number]; rotationY?: number; scale?: number }[],
) {
  const mesh = new T.InstancedMesh(geometry, material, transforms.length)
  mesh.name = name
  const m = new T.Matrix4()
  const q = new T.Quaternion()
  const up = new T.Vector3(0, 1, 0)
  transforms.forEach((t, i) => {
    q.setFromAxisAngle(up, t.rotationY ?? 0)
    const s = t.scale ?? 1
    m.compose(new T.Vector3(...t.position), q, new T.Vector3(s, s, s))
    mesh.setMatrixAt(i, m)
  })
  mesh.instanceMatrix.needsUpdate = true
  mesh.castShadow = true
  mesh.receiveShadow = true
  mesh.computeBoundingSphere()
  return mesh
}

/** BatchedMesh helper for many different geometries sharing one material. */
export function createBatch(
  name: string,
  material: T.Material,
  items: { geometry: T.BufferGeometry; position: [number, number, number]; rotationY?: number }[],
) {
  let vertices = 0
  let indices = 0
  for (const item of items) {
    vertices += item.geometry.attributes.position.count
    indices += item.geometry.index?.count ?? item.geometry.attributes.position.count
  }
  const batch = new T.BatchedMesh(items.length, vertices, indices, material)
  batch.name = name
  const m = new T.Matrix4()
  for (const item of items) {
    const gid = batch.addGeometry(item.geometry)
    const iid = batch.addInstance(gid)
    m.makeRotationY(item.rotationY ?? 0).setPosition(...item.position)
    batch.setMatrixAt(iid, m)
  }
  batch.castShadow = true
  batch.receiveShadow = true
  return batch
}
