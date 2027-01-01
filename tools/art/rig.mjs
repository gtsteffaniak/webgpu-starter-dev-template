// Procedural skinned character: a seagull built from three Skeleton/Bone/SkinnedMesh in code.
// Includes an IK target bone (used by CCDIKSolver at runtime) and authored clips.
import * as T from 'three'

function material(name, color, roughness = 0.7) {
  const m = new T.MeshStandardMaterial({ color, roughness, metalness: 0 })
  m.name = name
  return m
}

// Bone layout in bind pose (world positions).
const BONES = [
  ['root', null, [0, 0, 0]],
  ['spine', 'root', [0, 0, 0.08]],
  ['neck', 'spine', [0, 0.05, 0.2]],
  ['head', 'neck', [0, 0.1, 0.3]],
  ['beak', 'head', [0, 0.09, 0.4]],
  ['tail', 'root', [0, 0.01, -0.2]],
  ['wingL-shoulder', 'spine', [0.08, 0.03, 0.08]],
  ['wingL-elbow', 'wingL-shoulder', [0.32, 0.03, 0.04]],
  ['wingL-tip', 'wingL-elbow', [0.58, 0.02, -0.04]],
  ['wingR-shoulder', 'spine', [-0.08, 0.03, 0.08]],
  ['wingR-elbow', 'wingR-shoulder', [-0.32, 0.03, 0.04]],
  ['wingR-tip', 'wingR-elbow', [-0.58, 0.02, -0.04]],
  ['look-target', 'root', [0, 0.1, 0.9]],
]

function buildSkeleton() {
  const bones = new Map()
  const world = new Map()
  for (const [name, parent, pos] of BONES) {
    const bone = new T.Bone()
    bone.name = name
    const p = new T.Vector3(...pos)
    world.set(name, p)
    if (parent) {
      bones.get(parent).add(bone)
      bone.position.copy(p).sub(world.get(parent))
    } else {
      bone.position.copy(p)
    }
    bones.set(name, bone)
  }
  return { bones, order: BONES.map(([name]) => bones.get(name)), root: bones.get('root') }
}

/** Merge body parts and assign skin weights from distance to bone segments. */
function skinGeometry(parts, order) {
  const geos = parts.map((p) => {
    const g = p.geometry.index ? p.geometry.toNonIndexed() : p.geometry.clone()
    g.applyMatrix4(p.matrix)
    for (const k of Object.keys(g.attributes)) {
      if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k)
    }
    return { g, part: p.userData.part }
  })
  let count = 0
  const offsets = []
  for (const { g } of geos) {
    offsets.push(count)
    count += g.attributes.position.count
  }
  const position = new Float32Array(count * 3)
  const normal = new Float32Array(count * 3)
  const uv = new Float32Array(count * 2)
  const skinIndex = new Uint16Array(count * 4)
  const skinWeight = new Float32Array(count * 4)
  const index = new Map(order.map((b, i) => [b.name, i]))
  const wp = (b) => b.getWorldPosition(new T.Vector3())
  const segments = []
  for (const b of order) {
    if (b.name === 'look-target') continue
    const a = wp(b)
    const child = b.children.find((c) => c.name !== 'look-target')
    const e = child
      ? wp(child)
      : a.clone().add(new T.Vector3(0, 0, b.name === 'tail' ? -0.12 : 0.08))
    segments.push({ i: index.get(b.name), a, e, wing: b.name.startsWith('wing') })
  }
  const p = new T.Vector3()
  let v = 0
  geos.forEach(({ g, part }, gi) => {
    position.set(g.attributes.position.array, offsets[gi] * 3)
    normal.set(g.attributes.normal.array, offsets[gi] * 3)
    if (g.attributes.uv) uv.set(g.attributes.uv.array, offsets[gi] * 2)
    for (let k = 0; k < g.attributes.position.count; k++, v++) {
      p.fromBufferAttribute(g.attributes.position, k)
      const isWing = part === 'wingL' || part === 'wingR'
      const cand = segments
        .filter((s) => (isWing ? s.wing || s.i === index.get('spine') : !s.wing))
        .filter((s) => !s.wing || (part === 'wingL') === order[s.i].name.startsWith('wingL'))
        .map((s) => {
          const ab = s.e.clone().sub(s.a)
          const t = T.MathUtils.clamp(
            p.clone().sub(s.a).dot(ab) / Math.max(ab.lengthSq(), 1e-6),
            0,
            1,
          )
          return { i: s.i, d: p.distanceTo(s.a.clone().addScaledVector(ab, t)) }
        })
        .sort((x, y) => x.d - y.d)
        .slice(0, 3)
      let total = 0
      const w = cand.map((c) => {
        const ww = 1 / (c.d + 0.015) ** 4
        total += ww
        return ww
      })
      cand.forEach((c, j) => {
        skinIndex[v * 4 + j] = c.i
        skinWeight[v * 4 + j] = w[j] / total
      })
    }
  })
  const out = new T.BufferGeometry()
  out.setAttribute('position', new T.BufferAttribute(position, 3))
  out.setAttribute('normal', new T.BufferAttribute(normal, 3))
  out.setAttribute('uv', new T.BufferAttribute(uv, 2))
  out.setAttribute('skinIndex', new T.BufferAttribute(skinIndex, 4))
  out.setAttribute('skinWeight', new T.BufferAttribute(skinWeight, 4))
  return out
}

function part(geometry, mat, name, transform = {}) {
  const m = new T.Mesh(geometry, mat)
  if (transform.position) m.position.set(...transform.position)
  if (transform.rotation) m.rotation.set(...transform.rotation)
  if (transform.scale) m.scale.set(...transform.scale)
  m.updateMatrix()
  m.userData.part = name
  return m
}

function wingGeometry(side) {
  const s = new T.Shape()
  s.moveTo(0.06 * side, 0.1)
  s.lineTo(0.62 * side, -0.02)
  s.lineTo(0.66 * side, -0.08)
  s.lineTo(0.3 * side, -0.16)
  s.lineTo(0.06 * side, -0.12)
  s.closePath()
  const g = new T.ExtrudeGeometry(s, {
    depth: 0.015,
    bevelEnabled: true,
    bevelSize: 0.006,
    bevelThickness: 0.006,
    bevelSegments: 2,
  })
  g.rotateX(Math.PI / 2)
  g.translate(0, 0.035, 0)
  return g
}

export function buildGull() {
  const white = material('gull-feathers', 0xf4f6f8, 0.65)
  const grey = material('gull-wing-grey', 0x9aa6b2, 0.7)
  const beakMat = material('gull-beak', 0xf2b632, 0.4)
  const { order, root } = buildSkeleton()

  const parts = [
    part(new T.SphereGeometry(1, 24, 16), white, 'body', { scale: [0.1, 0.085, 0.24] }),
    part(new T.SphereGeometry(1, 16, 12), white, 'neck', {
      position: [0, 0.06, 0.22],
      scale: [0.06, 0.07, 0.08],
    }),
    part(new T.SphereGeometry(1, 20, 14), white, 'head', {
      position: [0, 0.1, 0.31],
      scale: [0.06, 0.058, 0.07],
    }),
    part(new T.ConeGeometry(0.022, 0.1, 12), beakMat, 'head', {
      position: [0, 0.09, 0.4],
      rotation: [Math.PI / 2, 0, 0],
    }),
    part(new T.ConeGeometry(0.07, 0.2, 4), grey, 'tail', {
      position: [0, 0.005, -0.28],
      rotation: [-Math.PI / 2, Math.PI / 4, 0],
      scale: [1, 1, 0.25],
    }),
    part(wingGeometry(1), grey, 'wingL'),
    part(wingGeometry(-1), grey, 'wingR'),
  ]

  root.updateMatrixWorld(true)
  const geometry = skinGeometry(parts, order)

  // Morph target: puff the body feathers (blend-shape demo).
  const pos = geometry.attributes.position
  const nor = geometry.attributes.normal
  const puffed = new Float32Array(pos.count * 3)
  for (let i = 0; i < pos.count; i++) {
    const body = Math.abs(pos.getZ(i)) < 0.24 && Math.abs(pos.getX(i)) < 0.11
    const k = body ? 0.025 : 0
    puffed[i * 3] = pos.getX(i) + nor.getX(i) * k
    puffed[i * 3 + 1] = pos.getY(i) + nor.getY(i) * k
    puffed[i * 3 + 2] = pos.getZ(i) + nor.getZ(i) * k
  }
  geometry.morphAttributes.position = [new T.Float32BufferAttribute(puffed, 3)]

  const skeleton = new T.Skeleton(order)
  const gull = new T.SkinnedMesh(geometry, white)
  gull.name = 'gull-mesh'
  gull.castShadow = true
  gull.receiveShadow = true
  gull.updateMorphTargets()
  gull.morphTargetDictionary = { puff: 0 }
  gull.add(root)
  gull.bind(skeleton)

  const model = new T.Group()
  model.name = 'gull'
  model.add(gull)
  return { root: model, animations: gullClips(), bones: order.map((b) => b.name) }
}

const q = (x, y, z) => new T.Quaternion().setFromEuler(new T.Euler(x, y, z)).toArray()

/** Procedural keyframe authoring: sample a function at n evenly spaced times. */
export function sampleTrack(path, duration, samples, fn, kind = 'quaternion') {
  const times = []
  const values = []
  for (let i = 0; i <= samples; i++) {
    const t = (i / samples) * duration
    times.push(t)
    values.push(...fn(t / duration, t))
  }
  return kind === 'quaternion'
    ? new T.QuaternionKeyframeTrack(path, times, values)
    : new T.VectorKeyframeTrack(path, times, values)
}

export function gullClips() {
  const flap =
    (amp, phase = 0) =>
    (u) =>
      Math.sin(u * Math.PI * 2 + phase) * amp
  const sgn = (side) => (side.endsWith('L') ? 1 : -1)
  const wing = (amp, lag) =>
    ['wingL', 'wingR'].flatMap((side) => [
      sampleTrack(side + '-shoulder.quaternion', 1, 16, (u) => q(0, 0, sgn(side) * flap(amp)(u))),
      sampleTrack(side + '-elbow.quaternion', 1, 16, (u) =>
        q(0, 0, sgn(side) * flap(amp * 0.7, -lag)(u)),
      ),
      sampleTrack(side + '-tip.quaternion', 1, 16, (u) =>
        q(0, 0, sgn(side) * flap(amp * 0.5, -lag * 2)(u)),
      ),
    ])
  const fly = new T.AnimationClip('fly', 1, [
    ...wing(0.75, 0.6),
    sampleTrack(
      'spine.position',
      1,
      16,
      (u) => [0, 0.08 + Math.sin(u * Math.PI * 2) * 0.03, 0],
      'vector',
    ),
    new T.NumberKeyframeTrack('gull-mesh.morphTargetInfluences[puff]', [0, 0.5, 1], [0, 0.6, 0]),
  ])
  const glide = new T.AnimationClip('glide', 2, [
    ...['wingL', 'wingR'].flatMap((side) => [
      sampleTrack(side + '-shoulder.quaternion', 2, 8, (u) =>
        q(0, 0, sgn(side) * (0.18 + Math.sin(u * Math.PI * 2) * 0.04)),
      ),
      sampleTrack(side + '-elbow.quaternion', 2, 8, () => q(0, 0, -sgn(side) * 0.12)),
    ]),
    sampleTrack(
      'spine.position',
      2,
      8,
      (u) => [0, 0.08 + Math.sin(u * Math.PI * 2) * 0.015, 0],
      'vector',
    ),
    sampleTrack('tail.quaternion', 2, 8, (u) => q(Math.sin(u * Math.PI * 2) * 0.1, 0, 0)),
  ])
  const idle = new T.AnimationClip('idle', 3, [
    ...['wingL', 'wingR'].flatMap((side) => [
      sampleTrack(side + '-shoulder.quaternion', 3, 6, () =>
        q(0, -sgn(side) * 0.9, -sgn(side) * 0.9),
      ),
    ]),
    sampleTrack('head.quaternion', 3, 12, (u) => q(0, Math.sin(u * Math.PI * 2) * 0.5, 0)),
    sampleTrack(
      'spine.position',
      3,
      12,
      (u) => [0, 0.08 + Math.sin(u * Math.PI * 4) * 0.006, 0],
      'vector',
    ),
  ])
  return [fly, glide, idle]
}
