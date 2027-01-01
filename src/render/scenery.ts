import * as T from 'three/webgpu'
import { createBatch, createInstanced, createLOD } from '../perf/lod'
import { pbrMaterial } from './materials'

export interface SceneryTextures {
  rockAlbedo: T.Texture
  rockNormal: T.Texture
  rockOrm: T.Texture
  steelAlbedo: T.Texture
  steelNormal: T.Texture
  steelOrm: T.Texture
}

function rockGeometry(detail: number, seed: number) {
  const g = new T.IcosahedronGeometry(1, detail)
  const pos = g.attributes.position
  const v = new T.Vector3()
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i)
    const n =
      Math.sin(v.x * 3.1 + seed) * Math.sin(v.y * 2.3 + seed * 2) * Math.sin(v.z * 2.7 + seed * 3)
    v.multiplyScalar(1 + n * 0.22)
    v.y *= 0.55
    pos.setXYZ(i, v.x, v.y, v.z)
  }
  g.computeVertexNormals()
  // Box-projected UVs.
  const uv = new Float32Array(pos.count * 2)
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = pos.getX(i) * 0.5 + 0.5
    uv[i * 2 + 1] = pos.getZ(i) * 0.5 + 0.5
  }
  g.setAttribute('uv', new T.BufferAttribute(uv, 2))
  return g
}

/** Distant islands (LOD), instanced rocks, and a batched set of channel markers. */
export function createScenery(tex: SceneryTextures) {
  const group = new T.Group()
  group.name = 'scenery'

  const rockMat = pbrMaterial({ albedo: tex.rockAlbedo, normal: tex.rockNormal, orm: tex.rockOrm })
  rockMat.name = 'rock'

  const islands: [number, number, number, number][] = [
    [-7.5, -0.3, -8.5, 1.8],
    [7, -0.4, -9, 2.4],
    [1.5, -0.5, -11, 1.4],
  ]
  islands.forEach(([x, y, z, s], i) => {
    const lod = createLOD(
      'island-' + i,
      [
        { object: new T.Mesh(rockGeometry(4, i + 1), rockMat), distance: 0 },
        { object: new T.Mesh(rockGeometry(2, i + 1), rockMat), distance: 12 },
        { object: new T.Mesh(rockGeometry(0, i + 1), rockMat), distance: 22 },
      ],
      0.25,
      { dither: true },
    )
    lod.position.set(x, y, z)
    lod.scale.setScalar(s)
    group.add(lod)
  })

  const rocks: { position: [number, number, number]; rotationY?: number; scale?: number }[] = []
  for (let i = 0; i < 28; i++) {
    const a = i * 2.39996
    const r = 6.5 + (i % 5) * 0.9
    rocks.push({
      position: [Math.cos(a) * r, -0.15, Math.sin(a) * r - 4],
      rotationY: a,
      scale: 0.18 + ((i * 7) % 5) * 0.06,
    })
  }
  group.add(createInstanced('instanced-rocks', rockGeometry(1, 9), rockMat, rocks))

  const steel = pbrMaterial({
    albedo: tex.steelAlbedo,
    normal: tex.steelNormal,
    orm: tex.steelOrm,
  })
  steel.name = 'marker-steel'
  const markers: { geometry: T.BufferGeometry; position: [number, number, number] }[] = []
  for (let i = 0; i < 6; i++) {
    const side = i % 2 === 0 ? -1 : 1
    markers.push({
      geometry: new T.CylinderGeometry(0.06, 0.09, 1.6, 12),
      position: [side * 4.6, 0.6, -1 - Math.floor(i / 2) * 2.2],
    })
    markers.push({
      geometry: new T.ConeGeometry(0.16, 0.3, 12),
      position: [side * 4.6, 1.55, -1 - Math.floor(i / 2) * 2.2],
    })
  }
  group.add(createBatch('batched-markers', steel, markers))
  return group
}
