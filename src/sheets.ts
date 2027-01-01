import {
  attributeArray,
  color,
  Fn,
  float,
  instanceIndex,
  mix,
  modelViewMatrix,
  mx_fractal_noise_float,
  positionLocal,
  positionWorld,
  select,
  sin,
  time,
  uint,
  uniform,
  varying,
  vec2,
  vec3,
  vec4,
  vertexIndex,
} from 'three/tsl'
import {
  DoubleSide,
  Mesh,
  MeshPhysicalNodeMaterial,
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

      const l = at(i.sub(select(x.greaterThan(uint(0)), uint(1), uint(0))))
      const r = at(
        i.add(
          select(
            uint(n - 1)
              .sub(x)
              .greaterThan(uint(0)),
            uint(1),
            uint(0),
          ),
        ),
      )
      const u = at(i.sub(select(y.greaterThan(uint(0)), uint(1), uint(0)).mul(uint(n))))
      const d = at(
        i.add(
          select(
            uint(n - 1)
              .sub(y)
              .greaterThan(uint(0)),
            uint(1),
            uint(0),
          ).mul(uint(n)),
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
  const mat = flag
    ? new MeshStandardNodeMaterial({ color: 0xff5632, roughness: 0.8, side: DoubleSide })
    : new MeshPhysicalNodeMaterial({ side: DoubleSide })
  const field = a.element(vertexIndex)
  mat.positionNode = positionLocal.add(vec3(0, 0, field.x))
  const waveNormal = vec3(field.z, field.w, 1)
  if (flag) {
    mat.normalNode = varying(waveNormal.transformDirection(modelViewMatrix)).normalize()
  } else {
    // Ocean shading: GPU wave slope plus animated procedural ripple detail, depth-tinted colour,
    // low roughness and clearcoat so the sky and sun reflect off the surface.
    const ocean = mat as MeshPhysicalNodeMaterial
    const p = positionWorld
    const ripple = mx_fractal_noise_float(
      vec3(p.xz.mul(2.2).add(vec2(time.mul(0.3), time.mul(0.12))), 0),
      4,
    )
    const ripple2 = mx_fractal_noise_float(
      vec3(p.xz.mul(4.3).sub(vec2(time.mul(0.2), time.mul(0.35))), 1),
      3,
    )
    const detail = vec3(ripple.mul(0.22), ripple2.mul(0.22), 0)
    ocean.normalNode = varying(
      waveNormal.add(detail).normalize().transformDirection(modelViewMatrix),
    ).normalize()
    const tint = mx_fractal_noise_float(p.mul(0.35), 3).mul(0.5).add(0.5)
    const crest = field.x.mul(3).add(0.5).clamp()
    ocean.colorNode = mix(
      mix(color(0x03344c), color(0x0b7484), tint),
      color(0x9fd4d6),
      crest.smoothstep(0.8, 1).mul(0.45),
    )
    ocean.roughnessNode = mix(float(0.06), float(0.22), tint)
    ocean.metalness = 0
    ocean.clearcoat = 1
    ocean.clearcoatRoughness = 0.06
  }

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
