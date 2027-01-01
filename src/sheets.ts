import {
  attributeArray,
  Fn,
  instanceIndex,
  modelViewMatrix,
  positionLocal,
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

// Two scalar fields per vertex: normal displacement and velocity. Fixed 60 Hz.
export function sheet(flag: boolean) {
  const n = flag ? 25 : 65
  const count = n * n
  const width = flag ? 1.8 : 18
  const height = flag ? 1 : 18

  const a = attributeArray(new Float32Array(count * 4), 'vec4')
  const b = attributeArray(new Float32Array(count * 4), 'vec4')
  const clock = uniform(0)
  const wake = uniform(0)

  const pass = (src: typeof a, dst: typeof a) =>
    Fn(() => {
      const i = instanceIndex
      const x = i.mod(uint(n))
      const y = i.div(uint(n))
      const at = (j: Parameters<typeof src.element>[0]) => src.element(j).x

      const l = at(i.sub(x.min(uint(1))))
      const r = at(
        i.add(
          uint(n - 1)
            .sub(x)
            .min(uint(1)),
        ),
      )
      const u = at(i.sub(y.min(uint(1)).mul(uint(n))))
      const d = at(
        i.add(
          uint(n - 1)
            .sub(y)
            .min(uint(1))
            .mul(uint(n)),
        ),
      )

      const h = at(i)
      const lap = l.add(r).add(u).add(d).sub(h.mul(4))
      const wind = sin(clock.mul(6).sub(x.toFloat().mul(0.32)).add(y.toFloat().mul(0.08)))
      const force = flag
        ? wind.mul(0.005)
        : y.equal(uint(39)).and(x.equal(wake.toUint())).select(0.021, wind.mul(0.00045))
      const v = src
        .element(i)
        .y.mul(flag ? 0.94 : 0.977)
        .add(lap.mul(0.22))
        .add(force)
        .sub(h.mul(flag ? 0.018 : 0.002))

      const pinned = flag
        ? x.equal(uint(0))
        : x
            .equal(uint(0))
            .or(y.equal(uint(0)))
            .or(x.equal(uint(n - 1)))
            .or(y.equal(uint(n - 1)))

      dst
        .element(i)
        .assign(
          pinned.select(
            vec4(0),
            vec4(
              h.add(v),
              v,
              l.sub(r).mul((n - 1) / (2 * width)),
              d.sub(u).mul((n - 1) / (2 * height)),
            ),
          ),
        )
    })().compute(count)

  const passes = [pass(a, b), pass(b, a)]
  const mat = new MeshStandardNodeMaterial({
    color: flag ? 0xff5632 : 0x087888,
    roughness: flag ? 0.8 : 0.24,
    side: DoubleSide,
  })
  const field = a.element(vertexIndex)
  mat.positionNode = positionLocal.add(vec3(0, 0, field.x))
  mat.normalNode = varying(
    vec3(field.z, field.w, 1).transformDirection(modelViewMatrix),
  ).normalize()

  const mesh = new Mesh(new PlaneGeometry(width, height, n - 1, n - 1), mat)
  if (!flag) mesh.rotation.x = -Math.PI / 2

  return {
    mesh,
    step(renderer: WebGPURenderer, t: number, x: number) {
      wake.value = Math.round((x / width + 0.5) * (n - 1))
      for (let j = 0; j < 2; j++) {
        clock.value = t + j / 60
        renderer.compute(passes[j])
      }
    },
  }
}
