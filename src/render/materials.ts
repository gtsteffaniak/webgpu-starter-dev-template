import {
  color,
  float,
  mix,
  mx_fractal_noise_float,
  normalMap,
  positionWorld,
  texture,
  time,
  uv,
  vec2,
  vec3,
} from 'three/tsl'
import * as T from 'three/webgpu'

export interface PBRMaps {
  albedo?: T.Texture
  normal?: T.Texture
  orm?: T.Texture
  emissive?: T.Texture
}

function prep(maps: PBRMaps) {
  for (const [key, t] of Object.entries(maps)) {
    if (!t) continue
    t.wrapS = T.RepeatWrapping
    t.wrapT = T.RepeatWrapping
    t.colorSpace = key === 'albedo' || key === 'emissive' ? T.SRGBColorSpace : T.NoColorSpace
  }
  return maps
}

/** Standard PBR recipe from generated maps (ORM: R=AO, G=roughness, B=metalness). */
export function pbrMaterial(
  maps: PBRMaps,
  options: { normalScale?: number; clearcoat?: number } = {},
) {
  prep(maps)
  const m = new T.MeshPhysicalNodeMaterial()
  if (maps.albedo) m.map = maps.albedo
  if (maps.normal) {
    m.normalMap = maps.normal
    m.normalScale = new T.Vector2(options.normalScale ?? 1, options.normalScale ?? 1)
  }
  if (maps.orm) {
    m.roughnessMap = maps.orm
    m.metalnessMap = maps.orm
    m.aoMap = maps.orm
    m.roughness = 1
    m.metalness = 1
  }
  if (maps.emissive) {
    m.emissiveMap = maps.emissive
    m.emissive = new T.Color(0xffffff)
  }
  if (options.clearcoat) {
    m.clearcoat = options.clearcoat
    m.clearcoatRoughness = 0.15
  }
  return m
}

/**
 * Ocean material layered over the GPU heightfield: deep/shallow colour by wave height,
 * animated procedural ripple normals, fresnel-driven roughness and clearcoat for sun glints.
 */
export function oceanMaterial(heightfieldNormal: T.Node<'vec3'>) {
  const m = new T.MeshPhysicalNodeMaterial()
  const p = positionWorld
  const t = time
  const rippleA = mx_fractal_noise_float(
    vec3(p.xz.mul(1.7).add(vec2(t.mul(0.25), t.mul(0.1))), 0),
    4,
  )
  const rippleB = mx_fractal_noise_float(
    vec3(p.xz.mul(3.1).sub(vec2(t.mul(0.15), t.mul(0.3))), 1),
    3,
  )
  const detail = vec3(rippleA.mul(0.35), float(1), rippleB.mul(0.35)).normalize()
  m.normalNode = normalMap(vec3(detail.x, detail.z, detail.y).mul(0.5).add(0.5))
    .add(heightfieldNormal)
    .normalize()

  const crest = mx_fractal_noise_float(p.mul(0.8).add(vec3(t.mul(0.1), 0, 0)), 3)
    .mul(0.5)
    .add(0.5)
  const deep = color(0x02344a)
  const shallow = color(0x0d7f8c)
  const foam = color(0xbfe6e6)
  m.colorNode = mix(mix(deep, shallow, crest), foam, crest.smoothstep(0.78, 0.95).mul(0.35))
  m.roughnessNode = mix(float(0.08), float(0.3), crest)
  m.metalness = 0
  m.clearcoat = 1
  m.clearcoatRoughness = 0.08
  m.envMapIntensity = 1.2
  void uv
  void texture
  return m
}

/** Woven cloth material for the flag using generated fabric maps. */
export function fabricMaterial(maps: PBRMaps) {
  const m = pbrMaterial(maps, { normalScale: 0.8 })
  m.sheen = 0.6
  m.sheenRoughness = 0.5
  m.sheenColor = new T.Color(0xffd0c0)
  m.side = T.DoubleSide
  return m
}
