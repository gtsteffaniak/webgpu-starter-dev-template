import basisJs from 'three/addons/libs/basis/basis_transcoder.js?url'
import basisWasm from 'three/addons/libs/basis/basis_transcoder.wasm?url'
import dracoWasm from 'three/addons/libs/draco/gltf/draco_decoder.wasm?url'
import dracoWrapper from 'three/addons/libs/draco/gltf/draco_wasm_wrapper.js?url'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js'
import * as T from 'three/webgpu'

let shared: GLTFLoader | undefined

/**
 * GLTFLoader configured for meshopt (EXT_meshopt_compression), Draco
 * (KHR_draco_mesh_compression) and KTX2 (KHR_texture_basisu) assets.
 * Decoders are served from the bundled three package, so no CDN is needed.
 */
export function createGLTFLoader(renderer?: T.WebGPURenderer) {
  if (shared && !renderer) return shared
  const loader = new GLTFLoader()
  loader.setMeshoptDecoder(MeshoptDecoder)

  const draco = new DRACOLoader()
  // Map the virtual folder to the two bundled decoder files.
  const files: Record<string, string> = {
    'draco_wasm_wrapper.js': dracoWrapper,
    'draco_decoder.wasm': dracoWasm,
  }
  const manager = new T.LoadingManager()
  manager.setURLModifier((url) => {
    const name = url.split('/').pop() ?? url
    return url.startsWith('draco-local/') ? (files[name] ?? url) : url
  })
  draco.manager = manager
  draco.setDecoderPath('draco-local/')
  loader.setDRACOLoader(draco)

  if (renderer) {
    const ktx2 = new KTX2Loader()
    const ktxFiles: Record<string, string> = {
      'basis_transcoder.js': basisJs,
      'basis_transcoder.wasm': basisWasm,
    }
    const km = new T.LoadingManager()
    km.setURLModifier((url) => {
      const name = url.split('/').pop() ?? url
      return url.startsWith('basis-local/') ? (ktxFiles[name] ?? url) : url
    })
    ktx2.manager = km
    ktx2.setTranscoderPath('basis-local/')
    ktx2.detectSupport(renderer)
    loader.setKTX2Loader(ktx2)
  }
  if (!renderer) shared = loader
  return loader
}

/** Load a standalone KTX2 texture (compressed or uncompressed). */
export function createKTX2Loader(renderer: T.WebGPURenderer) {
  const ktx2 = new KTX2Loader()
  const ktxFiles: Record<string, string> = {
    'basis_transcoder.js': basisJs,
    'basis_transcoder.wasm': basisWasm,
  }
  const km = new T.LoadingManager()
  km.setURLModifier((url) => {
    const name = url.split('/').pop() ?? url
    return url.startsWith('basis-local/') ? (ktxFiles[name] ?? url) : url
  })
  ktx2.manager = km
  ktx2.setTranscoderPath('basis-local/')
  ktx2.detectSupport(renderer)
  return ktx2
}
