// Procedural PBR texture generation in plain node (pngjs only).
// Produces tileable albedo / normal / ORM (AO, roughness, metalness) / emissive maps.
import { writeFileSync } from 'node:fs'
import { PNG } from 'pngjs'
import * as T from 'three'
import { KTX2Exporter } from 'three/addons/exporters/KTX2Exporter.js'

const fract = (x) => x - Math.floor(x)
function hash(x, y, seed) {
  return fract(Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123)
}
const fade = (t) => t * t * (3 - 2 * t)
const lerp = (a, b, t) => a + (b - a) * t

/** Tileable value noise with integer period. */
export function noise(x, y, period, seed = 0) {
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  const xf = fade(x - xi)
  const yf = fade(y - yi)
  const w = (v) => ((v % period) + period) % period
  const a = hash(w(xi), w(yi), seed)
  const b = hash(w(xi + 1), w(yi), seed)
  const c = hash(w(xi), w(yi + 1), seed)
  const d = hash(w(xi + 1), w(yi + 1), seed)
  return lerp(lerp(a, b, xf), lerp(c, d, xf), yf)
}

/** Tileable fractal Brownian motion. */
export function fbm(u, v, period = 4, octaves = 5, seed = 0) {
  let sum = 0
  let amp = 0.5
  let freq = period
  let norm = 0
  for (let o = 0; o < octaves; o++) {
    sum += amp * noise(u * freq, v * freq, freq, seed + o * 17)
    norm += amp
    amp *= 0.5
    freq *= 2
  }
  return sum / norm
}

/** Tileable Worley (cellular) noise returning distance to nearest feature point. */
export function worley(u, v, cells, seed = 0) {
  const x = u * cells
  const y = v * cells
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  let best = 9
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const cx = xi + i
      const cy = yi + j
      const wx = ((cx % cells) + cells) % cells
      const wy = ((cy % cells) + cells) % cells
      const px = cx + hash(wx, wy, seed)
      const py = cy + hash(wx, wy, seed + 31)
      best = Math.min(best, Math.hypot(px - x, py - y))
    }
  }
  return Math.min(1, best)
}

const clamp01 = (x) => Math.min(1, Math.max(0, x))

/**
 * Bake a material recipe into PBR maps.
 * recipe(u, v) returns { albedo: [r,g,b] 0..1 sRGB, height 0..1, roughness 0..1, metalness 0..1, ao 0..1, emissive?: [r,g,b] }.
 */
export function bakeMaterial(recipe, size = 512) {
  const n = size
  const height = new Float32Array(n * n)
  const albedo = new Uint8Array(n * n * 4)
  const orm = new Uint8Array(n * n * 4)
  const emissive = new Uint8Array(n * n * 4)
  let hasEmissive = false
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const s = recipe((x + 0.5) / n, (y + 0.5) / n)
      const i = y * n + x
      height[i] = s.height ?? 0.5
      albedo.set([...s.albedo.map((c) => Math.round(clamp01(c) * 255)), 255], i * 4)
      orm.set(
        [s.ao ?? 1, s.roughness ?? 0.5, s.metalness ?? 0]
          .map((c) => Math.round(clamp01(c) * 255))
          .concat(255),
        i * 4,
      )
      if (s.emissive) {
        hasEmissive = true
        emissive.set([...s.emissive.map((c) => Math.round(clamp01(c) * 255)), 255], i * 4)
      }
    }
  }
  return { size: n, height, albedo, orm, emissive: hasEmissive ? emissive : undefined }
}

/** Derive a tangent-space normal map from a baked height field (Sobel, tileable). */
export function normalFromHeight(height, n, strength = 2.5) {
  const normal = new Uint8Array(n * n * 4)
  const h = (x, y) => height[(((y % n) + n) % n) * n + (((x % n) + n) % n)]
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const dx =
        h(x + 1, y - 1) +
        2 * h(x + 1, y) +
        h(x + 1, y + 1) -
        h(x - 1, y - 1) -
        2 * h(x - 1, y) -
        h(x - 1, y + 1)
      const dy =
        h(x - 1, y + 1) +
        2 * h(x, y + 1) +
        h(x + 1, y + 1) -
        h(x - 1, y - 1) -
        2 * h(x, y - 1) -
        h(x + 1, y - 1)
      const nx = -dx * strength
      const ny = -dy * strength
      const len = Math.hypot(nx, ny, 1)
      const i = (y * n + x) * 4
      normal[i] = Math.round(((nx / len) * 0.5 + 0.5) * 255)
      normal[i + 1] = Math.round(((ny / len) * 0.5 + 0.5) * 255)
      normal[i + 2] = Math.round((1 / len) * 0.5 * 255 + 127.5)
      normal[i + 3] = 255
    }
  }
  return normal
}

export function encodePNG(data, size) {
  const png = new PNG({ width: size, height: size })
  png.data.set(data)
  return PNG.sync.write(png)
}

export function writePNG(path, data, size) {
  writeFileSync(path, encodePNG(data, size))
}

/** Encode an RGBA8 map as an uncompressed KTX2 container with three's KTX2Exporter. */
export async function encodeKTX2(data, size, srgb) {
  const tex = new T.DataTexture(new Uint8Array(data), size, size, T.RGBAFormat, T.UnsignedByteType)
  tex.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace
  return new KTX2Exporter().parse(tex)
}

// ---------------------------------------------------------------- recipes

/** Weathered painted steel: paint variation, rust blooms, scratches. */
export function paintedMetal({
  base = [0.86, 0.25, 0.08],
  stripe,
  stripeAt = 0.5,
  stripeWidth = 0.12,
  seed = 1,
} = {}) {
  return (u, v) => {
    const grain = fbm(u, v, 8, 5, seed)
    const chips = worley(u, v, 14, seed + 3)
    const rustMask =
      clamp01((fbm(u, v, 5, 5, seed + 9) - 0.56) * 5) * clamp01((0.45 - chips) * 4 + 0.4)
    const scratch =
      clamp01(1 - Math.abs(fract(u * 3 + fbm(u, v, 2, 3, seed + 5) * 0.4) - 0.5) * 60) *
      clamp01(fbm(u, v, 12, 2, seed + 2) * 1.6 - 0.6)
    let color = base
    if (stripe && Math.abs(v - stripeAt) < stripeWidth) color = stripe
    const shade = 0.86 + grain * 0.22
    let albedo = color.map((c) => c * shade)
    const rust = [0.36, 0.15, 0.06]
    albedo = albedo.map((c, i) => lerp(c, rust[i] * (0.7 + grain * 0.6), rustMask * 0.85))
    albedo = albedo.map((c) => lerp(c, 0.6, scratch * 0.5))
    return {
      albedo,
      height: 0.5 + grain * 0.08 - rustMask * 0.06 - scratch * 0.04,
      roughness: clamp01(0.32 + grain * 0.18 + rustMask * 0.5 + scratch * 0.1),
      metalness: clamp01(0.05 + rustMask * 0.1 + scratch * 0.7),
      ao: clamp01(1 - rustMask * 0.25 - (1 - chips) * 0.05),
    }
  }
}

/** Brushed metal with fine streaks and blotches. */
export function brushedMetal({ tint = [0.91, 0.92, 0.93], seed = 4 } = {}) {
  return (u, v) => {
    const streak = noise(u * 2, v * 160, 160, seed)
    const blotch = fbm(u, v, 4, 4, seed + 1)
    return {
      albedo: tint.map((c) => c * (0.82 + streak * 0.18) * (0.9 + blotch * 0.1)),
      height: 0.5 + streak * 0.05,
      roughness: clamp01(0.22 + streak * 0.18 + blotch * 0.1),
      metalness: 1,
      ao: 1,
    }
  }
}

/** Woven fabric / canvas for flags and sails. */
export function wovenFabric({ base = [0.9, 0.25, 0.15], seed = 7 } = {}) {
  return (u, v) => {
    const weave = Math.sin(u * Math.PI * 2 * 96) * Math.sin(v * Math.PI * 2 * 96) * 0.5 + 0.5
    const fadeN = fbm(u, v, 3, 4, seed)
    return {
      albedo: base.map((c) => c * (0.8 + weave * 0.2) * (0.85 + fadeN * 0.2)),
      height: weave * 0.6 + fadeN * 0.1,
      roughness: 0.85,
      metalness: 0,
      ao: 0.8 + weave * 0.2,
    }
  }
}

/** Wet rock / concrete for islands and decks. */
export function rock({ base = [0.42, 0.4, 0.37], seed = 11 } = {}) {
  return (u, v) => {
    const big = fbm(u, v, 3, 6, seed)
    const cracks = 1 - worley(u, v, 9, seed + 2)
    const crackMask = clamp01((cracks - 0.86) * 12)
    return {
      albedo: base.map((c) => c * (0.6 + big * 0.7) * (1 - crackMask * 0.5)),
      height: big * 0.7 - crackMask * 0.3,
      roughness: clamp01(0.7 + big * 0.25 - crackMask * 0.1),
      metalness: 0,
      ao: clamp01(1 - crackMask * 0.5),
    }
  }
}

/** Emissive lens / lamp glass with ribs and a glowing core. */
export function lampGlass({ glow = [1, 0.75, 0.35], seed = 5 } = {}) {
  return (u, v) => {
    const ribs = Math.abs(Math.sin(u * Math.PI * 2 * 12))
    const n = fbm(u, v, 6, 3, seed)
    return {
      albedo: glow.map((c) => c * (0.6 + ribs * 0.3)),
      height: ribs * 0.5 + n * 0.1,
      roughness: 0.15,
      metalness: 0,
      ao: 1,
      emissive: glow.map((c) => c * (0.55 + ribs * 0.45)),
    }
  }
}
