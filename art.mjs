import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { Document, NodeIO } from '@gltf-transform/core'
import { PNG } from 'pngjs'
import { CylinderGeometry } from 'three'

if (process.argv.includes('--init')) {
  const found = ['src/art/paint.png', 'src/art/buoy.glb'].filter((path) => existsSync(path))
  if (found.length === 2) process.exit(0)
  if (found.length) {
    throw Error('Partial art pair. Restore the missing file before initialization.')
  }
}

mkdirSync('src/art', { recursive: true })
const d = new Document()
const buf = d.createBuffer()
const attr = (type, data) => d.createAccessor().setBuffer(buf).setType(type).setArray(data)

const geo = new CylinderGeometry(0.23, 0.42, 0.74, 32)
const p = d.createPrimitive().setIndices(attr('SCALAR', geo.index.array))
for (const [name, key, type] of [
  ['POSITION', 'position', 'VEC3'],
  ['NORMAL', 'normal', 'VEC3'],
  ['TEXCOORD_0', 'uv', 'VEC2'],
]) {
  p.setAttribute(name, attr(type, geo.attributes[key].array))
}

const buoy = d.createNode('buoy').setMesh(d.createMesh().addPrimitive(p))
d.createScene().addChild(buoy)

const sampler = d
  .createAnimationSampler()
  .setInput(attr('SCALAR', new Float32Array([0, 1, 2])))
  .setOutput(attr('VEC3', new Float32Array([0, 0, 0, 0, 0.13, 0, 0, 0, 0])))
d.createAnimation('float')
  .addSampler(sampler)
  .addChannel(
    d.createAnimationChannel().setSampler(sampler).setTargetNode(buoy).setTargetPath('translation'),
  )

await new NodeIO().write('src/art/buoy.glb', d)

const image = new PNG({ width: 128, height: 128 })
for (let i = 0; i < 128 * 128; i++) {
  image.data.set(Math.abs((i >> 7) - 64) < 14 ? [255, 245, 212, 255] : [255, 70, 17, 255], 4 * i)
}
writeFileSync('src/art/paint.png', PNG.sync.write(image))
