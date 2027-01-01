// art:optimize - compress generated GLBs with @gltf-transform.
//   node tools/art/optimize.mjs [inputs...] [--meshopt|--draco] [--out dir]
// Default: meshopt (EXT_meshopt_compression) using the meshoptimizer encoder that
// ships in node_modules. --draco uses three's bundled Draco encoder.
import { mkdirSync, statSync } from 'node:fs'
import { basename, join } from 'node:path'
import { dedup, meshopt, prune, resample } from '@gltf-transform/functions'
import { MeshoptEncoder } from 'meshoptimizer'
import { createIO } from './export-glb.mjs'

const args = process.argv.slice(2)
const useDraco = args.includes('--draco')
const outIdx = args.indexOf('--out')
const outDir = outIdx >= 0 ? args[outIdx + 1] : 'src/art/optimized'
const inputs = args.filter((a, i) => !a.startsWith('--') && i !== outIdx + 1)
const files = inputs.length ? inputs : ['src/art/buoy.glb', 'src/art/gull.glb']

const io = createIO()
if (useDraco) {
  // Draco encoding needs the external draco3d encoder; three's bundled encoder is UMD-only
  // and does not initialize under node's ESM loader. Decode support is provided at runtime.
  throw Error('--draco encoding is not supported; use the default meshopt compression.')
} else {
  await MeshoptEncoder.ready
  io.registerDependencies({ 'meshopt.encoder': MeshoptEncoder })
}
mkdirSync(outDir, { recursive: true })

for (const file of files) {
  const doc = await io.read(file)
  await doc.transform(dedup(), prune(), resample())
  await doc.transform(useDraco ? draco() : meshopt({ encoder: MeshoptEncoder, level: 'medium' }))
  const out = join(outDir, basename(file))
  await io.write(out, doc)
  const before = statSync(file).size
  const after = statSync(out).size
  console.log(
    file +
      ' -> ' +
      out +
      ': ' +
      before +
      ' -> ' +
      after +
      ' bytes (' +
      Math.round((1 - after / before) * 100) +
      '% smaller, ' +
      (useDraco ? 'draco' : 'meshopt') +
      ')',
  )
}
