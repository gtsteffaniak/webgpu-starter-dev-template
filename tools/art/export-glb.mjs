// Node export path using three's GLTFExporter, plus PBR map embedding via @gltf-transform.
import { writeFileSync } from 'node:fs'
import { Document, NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import * as T from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'

// GLTFExporter reads its output Blob through FileReader, which node does not provide.
if (typeof globalThis.FileReader === 'undefined') {
  globalThis.FileReader = class FileReader {
    readAsArrayBuffer(blob) {
      blob.arrayBuffer().then((r) => {
        this.result = r
        this.onloadend?.()
      })
    }
    readAsDataURL(blob) {
      blob.arrayBuffer().then((r) => {
        this.result = 'data:' + blob.type + ';base64,' + Buffer.from(r).toString('base64')
        this.onloadend?.()
      })
    }
  }
}

/** Export an Object3D (mesh hierarchy, skins, morph targets) and clips to a binary GLB buffer. */
export async function exportGLB(root, animations = []) {
  root.updateMatrixWorld(true)
  const result = await new GLTFExporter().parseAsync(root, {
    binary: true,
    animations,
    onlyVisible: false,
  })
  return Buffer.from(result)
}

export function createIO() {
  return new NodeIO().registerExtensions(ALL_EXTENSIONS)
}

/**
 * Embed generated PBR maps into named glTF materials.
 * maps: { materialName: { albedo?, normal?, orm?, emissive?, normalScale?, clearcoat?, clearcoatRoughness? } }
 * PNG buffers. ORM follows glTF packing: R = AO, G = roughness, B = metalness.
 */
export async function embedMaps(glb, maps) {
  const io = createIO()
  const doc = await io.readBinary(new Uint8Array(glb))
  const root = doc.getRoot()
  const tex = (name, png, srgb) => {
    const t = doc.createTexture(name).setImage(new Uint8Array(png)).setMimeType('image/png')
    void srgb
    return t
  }
  for (const material of root.listMaterials()) {
    const m = maps[material.getName()]
    if (!m) continue
    if (m.albedo) material.setBaseColorTexture(tex(material.getName() + '-albedo', m.albedo, true))
    if (m.normal) {
      material.setNormalTexture(tex(material.getName() + '-normal', m.normal, false))
      if (m.normalScale) material.setNormalScale(m.normalScale)
    }
    if (m.orm) {
      const t = tex(material.getName() + '-orm', m.orm, false)
      material.setMetallicRoughnessTexture(t)
      material.setOcclusionTexture(t)
      material.setRoughnessFactor(m.roughness ?? 1)
      material.setMetallicFactor(m.metalness ?? 1)
    }
    if (m.emissive) {
      material.setEmissiveTexture(tex(material.getName() + '-emissive', m.emissive, true))
      material.setEmissiveFactor(m.emissiveFactor ?? [1, 1, 1])
    }
    if (m.baseColor) material.setBaseColorFactor([...m.baseColor, 1])
  }
  return Buffer.from(await io.writeBinary(doc))
}

export async function writeGLB(path, buffer) {
  writeFileSync(path, buffer)
}

export { Document, T }
