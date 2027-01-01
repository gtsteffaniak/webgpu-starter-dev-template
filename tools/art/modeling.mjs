// Code-first procedural modeling toolkit built only on three core and three/addons.
// Every helper returns a named THREE.Object3D so exported GLBs keep semantic names.

import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { TessellateModifier } from 'three/addons/modifiers/TessellateModifier.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export const V2 = (x, y) => new T.Vector2(x, y)
export const V3 = (x, y, z) => new T.Vector3(x, y, z)

/** Give an object a semantic name (and optional tags) used by gameLab and the DevTools MCP. */
export function named(object, name, tags = {}) {
  object.name = name
  Object.assign(object.userData, { semantic: name, ...tags })
  object.traverse((o) => {
    if (o instanceof T.Mesh) {
      o.castShadow = true
      o.receiveShadow = true
    }
  })
  return object
}

export function mesh(name, geometry, material, tags) {
  return named(new T.Mesh(geometry, material), name, tags)
}

export function group(name, children = [], tags) {
  const g = named(new T.Group(), name, tags)
  for (const c of children) g.add(c)
  return g
}

// ---------------------------------------------------------------- primitives

export const primitives = {
  box: (name, [w, h, d], material, seg = 1) =>
    mesh(name, new T.BoxGeometry(w, h, d, seg, seg, seg), material),
  roundedBox: (name, [w, h, d], radius, material, segments = 4) =>
    mesh(name, new RoundedBoxGeometry(w, h, d, segments, radius), material),
  sphere: (name, r, material, seg = 32) =>
    mesh(name, new T.SphereGeometry(r, seg, Math.max(8, seg / 2)), material),
  cylinder: (name, [rt, rb, h], material, seg = 32) =>
    mesh(name, new T.CylinderGeometry(rt, rb, h, seg), material),
  capsule: (name, r, length, material) =>
    mesh(name, new T.CapsuleGeometry(r, length, 8, 24), material),
  torus: (name, r, tube, material, seg = 48) =>
    mesh(name, new T.TorusGeometry(r, tube, 16, seg), material),
  cone: (name, r, h, material, seg = 32) => mesh(name, new T.ConeGeometry(r, h, seg), material),
}

/** Surface of revolution from a [radius, height] profile (lathe). Profile runs bottom to top. */
export function lathe(name, profile, material, segments = 48, phi = [0, Math.PI * 2]) {
  const pts = profile.map(([r, y]) => new T.Vector2(r, y))
  const g = new T.LatheGeometry(pts, segments, phi[0], phi[1] - phi[0])
  g.computeVertexNormals()
  return mesh(name, g, material)
}

/** Extrude a 2D outline ([[x, y], ...]) with optional holes and bevels. */
export function extrude(name, outline, material, options = {}) {
  const shape = new T.Shape(outline.map(([x, y]) => new T.Vector2(x, y)))
  for (const hole of options.holes ?? []) {
    shape.holes.push(new T.Path(hole.map(([x, y]) => new T.Vector2(x, y))))
  }
  const g = new T.ExtrudeGeometry(shape, {
    depth: options.depth ?? 0.2,
    bevelEnabled: options.bevel ?? true,
    bevelThickness: options.bevelSize ?? 0.02,
    bevelSize: options.bevelSize ?? 0.02,
    bevelSegments: options.bevelSegments ?? 3,
    curveSegments: options.curveSegments ?? 16,
    steps: 1,
  })
  g.computeVertexNormals()
  return mesh(name, g, material)
}

/** Sweep a circular profile along a smooth curve through the given points. */
export function tube(
  name,
  points,
  radius,
  material,
  tubularSegments = 64,
  radialSegments = 12,
  closed = false,
) {
  const curve = new T.CatmullRomCurve3(
    points.map((p) => (p instanceof T.Vector3 ? p : new T.Vector3(...p))),
    closed,
  )
  return mesh(
    name,
    new T.TubeGeometry(curve, tubularSegments, radius, radialSegments, closed),
    material,
  )
}

/** Parametric surface: fn(u, v, target) with u, v in [0, 1]. */
export function parametric(name, fn, slices, stacks, material) {
  const positions = []
  const uvs = []
  const indices = []
  const p = new T.Vector3()
  for (let i = 0; i <= stacks; i++) {
    for (let j = 0; j <= slices; j++) {
      const u = j / slices
      const v = i / stacks
      fn(u, v, p)
      positions.push(p.x, p.y, p.z)
      uvs.push(u, v)
    }
  }
  for (let i = 0; i < stacks; i++) {
    for (let j = 0; j < slices; j++) {
      const a = i * (slices + 1) + j
      const b = a + slices + 1
      indices.push(a, b, a + 1, b, b + 1, a + 1)
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
  g.setIndex(indices)
  g.computeVertexNormals()
  return mesh(name, g, material)
}

// ---------------------------------------------------------------- modifiers

/** Midpoint subdivision via three's TessellateModifier (splits long edges). */
export function subdivide(object, maxEdgeLength = 0.1, iterations = 4) {
  const mod = new TessellateModifier(maxEdgeLength, iterations)
  object.traverse((o) => {
    if (o instanceof T.Mesh) {
      const g = mod.modify(o.geometry.index ? o.geometry.toNonIndexed() : o.geometry)
      g.computeVertexNormals()
      o.geometry = g
    }
  })
  return object
}

/** Displace vertices along their normals with a height function f(position, normal) -> offset. */
export function displace(object, fn) {
  object.traverse((o) => {
    if (!(o instanceof T.Mesh)) return
    const g = o.geometry
    const pos = g.attributes.position
    const nor = g.attributes.normal
    const p = new T.Vector3()
    const n = new T.Vector3()
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i)
      n.fromBufferAttribute(nor, i)
      p.addScaledVector(n, fn(p, n, i))
      pos.setXYZ(i, p.x, p.y, p.z)
    }
    pos.needsUpdate = true
    g.computeVertexNormals()
  })
  return object
}

/** Merge child meshes that share one material into a single mesh (one draw call). */
export function mergeByMaterial(root, name = root.name) {
  const buckets = new Map()
  root.updateMatrixWorld(true)
  root.traverse((o) => {
    if (!(o instanceof T.Mesh) || Array.isArray(o.material)) return
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()
    g.applyMatrix4(o.matrixWorld)
    for (const key of Object.keys(g.attributes)) {
      if (!['position', 'normal', 'uv'].includes(key)) g.deleteAttribute(key)
    }
    if (!buckets.has(o.material)) buckets.set(o.material, [])
    buckets.get(o.material).push(g)
  })
  const out = new T.Group()
  let i = 0
  for (const [material, list] of buckets) {
    const merged = mergeGeometries(list, false)
    if (!merged) throw Error('mergeByMaterial: incompatible attributes')
    out.add(mesh(`${name}-part-${i++}`, merged, material))
  }
  return named(out, name)
}

// ---------------------------------------------------------------- kitbashing / instancing

/** Place copies of a prototype with explicit transforms: [{ position, rotation, scale }]. */
export function kitbash(name, prototype, placements) {
  const root = new T.Group()
  placements.forEach((t, i) => {
    const c = prototype.clone(true)
    if (t.position) c.position.fromArray(t.position)
    if (t.rotation) c.rotation.set(...t.rotation)
    if (t.scale) c.scale.set(...(Array.isArray(t.scale) ? t.scale : [t.scale, t.scale, t.scale]))
    c.name = `${name}-${i}`
    root.add(c)
  })
  return named(root, name)
}

/** Repeat a prototype around a circle (bolts, rivets, spokes, railings). */
export function radialArray(name, prototype, count, radius, options = {}) {
  const placements = []
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + (options.offset ?? 0)
    placements.push({
      position: [Math.cos(a) * radius, options.y ?? 0, Math.sin(a) * radius],
      rotation: options.faceOutward ? [0, -a, 0] : [0, 0, 0],
      scale: options.scale ?? 1,
    })
  }
  return kitbash(name, prototype, placements)
}

/** InstancedMesh from a prototype mesh and placements (runtime-friendly; GLTFExporter writes EXT_mesh_gpu_instancing only with the extension enabled, so prefer kitbash for export). */
export function instanced(name, prototype, placements) {
  const im = new T.InstancedMesh(prototype.geometry, prototype.material, placements.length)
  const m = new T.Matrix4()
  const q = new T.Quaternion()
  placements.forEach((t, i) => {
    q.setFromEuler(new T.Euler(...(t.rotation ?? [0, 0, 0])))
    const s = t.scale ?? 1
    m.compose(
      new T.Vector3(...(t.position ?? [0, 0, 0])),
      q,
      new T.Vector3(...(Array.isArray(s) ? s : [s, s, s])),
    )
    im.setMatrixAt(i, m)
  })
  im.castShadow = true
  im.receiveShadow = true
  return named(im, name)
}

/** Mirror an object across an axis by cloning with a negative scale. */
export function mirror(object, axis = 'x', name = `${object.name}-mirror`) {
  const c = object.clone(true)
  c.scale[axis] *= -1
  c.traverse((o) => {
    if (o instanceof T.Mesh) o.geometry = o.geometry.clone()
  })
  return named(c, name)
}

export function transform(object, { position, rotation, scale } = {}) {
  if (position) object.position.set(...position)
  if (rotation) object.rotation.set(...rotation)
  if (scale) object.scale.set(...(Array.isArray(scale) ? scale : [scale, scale, scale]))
  return object
}
