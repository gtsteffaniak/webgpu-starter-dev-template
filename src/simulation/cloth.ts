import {
  attributeArray,
  cross,
  Fn,
  instanceIndex,
  modelViewMatrix,
  select,
  sin,
  uint,
  uniform,
  varying,
  vec3,
  vec4,
  vertexIndex,
} from 'three/tsl'
import {
  DoubleSide,
  Mesh,
  MeshStandardNodeMaterial,
  PlaneGeometry,
  type WebGPURenderer,
} from 'three/webgpu'

// Pinned 3D spring mesh. Each invocation reads only the previous buffer.
export function cloth() {
  const n = 25
  const count = n * n
  const width = 1.8
  const height = 1

  const geo = new PlaneGeometry(width, height, n - 1, n - 1)
  const initial = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) {
    initial.set([geo.attributes.position.getX(i), geo.attributes.position.getY(i), 0, 1], i * 4)
  }

  const make = () => ({
    pos: attributeArray(initial.slice(), 'vec4'),
    vel: attributeArray(new Float32Array(count * 4), 'vec4'),
  })
  const a = make()
  const b = make()
  const rest = attributeArray(initial.slice(), 'vec4')
  const clock = uniform(0)

  const neighbors = (i: typeof instanceIndex) => {
    const x = i.mod(uint(n))
    const y = i.div(uint(n))
    return [
      i.sub(select(x.greaterThan(uint(0)), uint(1), uint(0))),
      i.add(
        select(
          uint(n - 1)
            .sub(x)
            .greaterThan(uint(0)),
          uint(1),
          uint(0),
        ),
      ),
      i.sub(select(y.greaterThan(uint(0)), uint(1), uint(0)).mul(uint(n))),
      i.add(
        select(
          uint(n - 1)
            .sub(y)
            .greaterThan(uint(0)),
          uint(1),
          uint(0),
        ).mul(uint(n)),
      ),
    ]
  }

  const pass = (src: typeof a, dst: typeof a) =>
    Fn(() => {
      const i = instanceIndex
      const pinned = i.mod(uint(n)).equal(uint(0))
      const p = src.pos.element(i).xyz
      const displacement = vec3(0, -0.00017, sin(clock.mul(8).sub(p.x.mul(4))).mul(0.0006)).toVar()

      for (const j of neighbors(i)) {
        const delta = src.pos.element(j).xyz.sub(p)
        const len = delta.length().max(0.00001)
        const natural = rest.element(j).xyz.sub(rest.element(i).xyz).length()
        displacement.addAssign(delta.mul(len.sub(natural).div(len)).mul(0.17))
      }

      // Weak shape recovery keeps a cheap flag stable with no collision solver.
      displacement.addAssign(rest.element(i).xyz.sub(p).mul(0.003))
      const v = src.vel.element(i).xyz.mul(0.96).add(displacement)
      dst.vel.element(i).assign(pinned.select(vec4(0), vec4(v, 0)))
      dst.pos.element(i).assign(pinned.select(rest.element(i), vec4(p.add(v), 1)))
    })().compute(count)

  const passes = [pass(a, b), pass(b, a)]
  const material = new MeshStandardNodeMaterial({
    color: 0xe85c43,
    roughness: 0.75,
    side: DoubleSide,
  })
  const i = vertexIndex
  const [l, r, u, d] = neighbors(i)
  material.positionNode = a.pos.element(i).xyz
  material.normalNode = varying(
    cross(
      a.pos.element(r).xyz.sub(a.pos.element(l).xyz),
      a.pos.element(u).xyz.sub(a.pos.element(d).xyz),
    )
      .normalize()
      .transformDirection(modelViewMatrix),
  ).normalize()

  const mesh = new Mesh(geo, material)
  mesh.frustumCulled = false

  return {
    mesh,
    step(renderer: WebGPURenderer, t: number) {
      for (let j = 0; j < 2; j++) {
        clock.value = t + j / 60
        renderer.compute(passes[j])
      }
    },
  }
}
