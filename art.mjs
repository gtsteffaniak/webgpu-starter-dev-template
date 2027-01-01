// Vanilla-Three.js art pipeline. Everything is authored in code and exported with
// three's GLTFExporter in node; no DCC (Blender) or engine (Unreal) is involved.
//   node art.mjs          regenerate every generated asset
//   node art.mjs --init   only create assets that are missing (Docker build)
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { PNG } from 'pngjs'
import { buildBuoy } from './tools/art/buoy.mjs'
import { embedMaps, exportGLB, writeGLB } from './tools/art/export-glb.mjs'
import { buildGull } from './tools/art/rig.mjs'
import {
  bakeMaterial,
  brushedMetal,
  encodeKTX2,
  encodePNG,
  lampGlass,
  normalFromHeight,
  paintedMetal,
  rock,
  wovenFabric,
  writePNG,
} from './tools/art/textures.mjs'

const outputs = [
  'src/art/paint.png',
  'src/art/buoy.glb',
  'src/art/gull.glb',
  'src/art/textures/paint-albedo.png',
  'src/art/optimized/buoy.glb',
]

if (process.argv.includes('--init')) {
  const legacy = ['src/art/paint.png', 'src/art/buoy.glb'].filter((path) => existsSync(path))
  if (legacy.length === 1) {
    throw Error('Partial art pair. Restore the missing file before initialization.')
  }
  if (outputs.every((path) => existsSync(path))) process.exit(0)
}

mkdirSync('src/art/textures', { recursive: true })

const SIZE = 512
function maps(recipe, normalStrength = 2.5) {
  const baked = bakeMaterial(recipe, SIZE)
  return {
    albedo: encodePNG(baked.albedo, SIZE),
    normal: encodePNG(normalFromHeight(baked.height, SIZE, normalStrength), SIZE),
    orm: encodePNG(baked.orm, SIZE),
    emissive: baked.emissive ? encodePNG(baked.emissive, SIZE) : undefined,
    raw: baked,
  }
}

const sets = {
  paint: maps(paintedMetal({ stripe: [0.95, 0.93, 0.85], stripeAt: 0.52, stripeWidth: 0.1 })),
  steel: maps(brushedMetal(), 1.5),
  lamp: maps(lampGlass(), 2),
  fabric: maps(wovenFabric(), 3),
  rock: maps(rock(), 3),
}

for (const [name, set] of Object.entries(sets)) {
  for (const key of ['albedo', 'normal', 'orm', 'emissive']) {
    if (set[key]) writeFileSync('src/art/textures/' + name + '-' + key + '.png', set[key])
  }
}

// KTX2 variants (uncompressed RGBA8 containers written by three's KTX2Exporter).
for (const key of ['albedo', 'normal', 'orm']) {
  const data = key === 'normal' ? null : sets.paint.raw[key]
  const bytes = key === 'normal' ? normalFromHeight(sets.paint.raw.height, SIZE, 2.5) : data
  writeFileSync(
    'src/art/textures/paint-' + key + '.ktx2',
    await encodeKTX2(bytes, SIZE, key === 'albedo'),
  )
}

// Legacy HMR paint texture: the generated painted-metal albedo (kept as src/art/paint.png).
writePNG('src/art/paint.png', sets.paint.raw.albedo, SIZE)

const buoy = buildBuoy()
const buoyGlb = await embedMaps(await exportGLB(buoy.root, buoy.animations), {
  'buoy-paint': { ...sets.paint, normalScale: 0.8 },
  'buoy-steel': { ...sets.steel, normalScale: 0.6 },
  'buoy-lamp': { ...sets.lamp, emissiveFactor: [2.5, 1.8, 0.8] },
})
await writeGLB('src/art/buoy.glb', buoyGlb)

const gull = buildGull()
await writeGLB('src/art/gull.glb', await exportGLB(gull.root, gull.animations))

void PNG
execFileSync(process.execPath, ['tools/art/optimize.mjs'], { stdio: 'inherit' })
console.log('Generated', outputs.join(', '), 'and src/art/textures/*')
