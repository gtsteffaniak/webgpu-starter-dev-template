import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import { fsr1 } from 'three/addons/tsl/display/FSR1Node.js'
import { fxaa } from 'three/addons/tsl/display/FXAANode.js'
import { reprojectedBeauty } from 'three/addons/tsl/display/ReprojectedBeautyNode.js'
import { ssao as ao } from 'three/addons/tsl/display/SSAONode.js'
import { ssgi } from 'three/addons/tsl/display/SSGINode.js'
import { ssr } from 'three/addons/tsl/display/SSRNode.js'
import { taau } from 'three/addons/tsl/display/TAAUNode.js'
import {
  builtinAOContext,
  builtinIndirectDiffuseContext,
  builtinIndirectSpecularContext,
  convertToTexture,
  metalness,
  mrt,
  normalView,
  output,
  pass,
  positionView,
  roughness,
  saturation,
  screenUV,
  vec3,
  vec4,
  velocity,
  velocityViewZ,
} from 'three/tsl'
import * as T from 'three/webgpu'
import {
  applyGtvbaoPreset,
  createPassthroughAoContext,
  type GTVBAODenoiseNode,
  type GTVBAONode,
  gtvbao,
  gtvbaoDenoise,
  renderPassAfter,
} from 'three-gtvbao'
import type { AoMode, QualitySettings } from './quality'

export interface PostStack {
  render(): void
  setQuality(settings: QualitySettings): void
  dispose(): void
  describe(): Record<string, unknown>
}

/**
 * r188 RenderPipeline stack (formerly PostProcessing):
 * - opaque pre-pass (normalView + velocity) feeding GT-VBAO, reprojectedBeauty, SSGI and SSR
 * - GT-VBAO (default on high/ultra) or SSAO fallback through builtinAOContext
 * - SSGI with multi-bounce feedback (ultra) through builtinIndirectDiffuseContext
 * - SSR (ultra) through builtinIndirectSpecularContext
 * - bloom, colour grading
 * - FXAA (medium/high) or TAAU + FSR1 sharpening (ultra)
 * Tone mapping is applied by RenderPipeline's output transform.
 */
export function createPostStack(
  renderer: T.WebGPURenderer,
  scene: T.Scene,
  camera: T.PerspectiveCamera,
): PostStack {
  const pipeline = new T.RenderPipeline(renderer)
  let settings: QualitySettings | undefined
  let activeGtvbao: GTVBAONode | undefined
  let activeDenoise: GTVBAODenoiseNode | undefined

  function disposeAoNodes() {
    activeDenoise?.dispose()
    activeDenoise = undefined
    activeGtvbao?.dispose()
    activeGtvbao = undefined
  }

  function build(q: QualitySettings) {
    disposeAoNodes()

    const aoMode: AoMode = q.ao ? q.aoMode : 'none'
    const useGtvbao = aoMode === 'gtvbao'
    const screenSpace = q.ssr || q.gi

    let prePass: ReturnType<typeof pass> | undefined
    if (screenSpace || useGtvbao) {
      prePass = pass(scene, camera)
      prePass.transparent = false
      prePass.setMRT(
        mrt({
          normal: normalView,
          velocity: vec3(velocity, velocityViewZ),
        }),
      )
      if (useGtvbao) {
        prePass.contextNode = createPassthroughAoContext()
      }
    }

    const scenePass = pass(scene, camera)
    if (prePass && useGtvbao) {
      renderPassAfter(scenePass, prePass)
    }
    scenePass.setMRT(
      mrt({
        output,
        normal: normalView,
        velocity,
      }),
    )
    const color = scenePass.getTextureNode('output')
    const depth = scenePass.getTextureNode('depth')
    const normal = scenePass.getTextureNode('normal')

    let contextNode: T.ContextNode<unknown> | null = null
    if (prePass && screenSpace) {
      const history = reprojectedBeauty(scenePass, prePass)
      const preDepth = prePass.getTextureNode('depth')
      const preNormal = prePass.getTextureNode('normal') as unknown as T.Node<'vec3'>
      if (q.gi) {
        const gi = ssgi(history, preDepth, preNormal, camera)
        gi.sliceCount.value = 3
        gi.stepCount.value = 8
        contextNode = builtinIndirectDiffuseContext(gi.getGINode())
      }
      if (q.ssr) {
        const reflections = ssr(history, preDepth, preNormal, {
          metalnessNode: metalness,
          roughnessNode: roughness,
          reflectNonMetals: false,
          camera,
        })
        contextNode = contextNode
          ? builtinIndirectSpecularContext(reflections, contextNode)
          : builtinIndirectSpecularContext(reflections)
      }
    }

    if (useGtvbao && prePass) {
      const preDepth = prePass.getTextureNode('depth')
      const preNormal = prePass.getTextureNode('normal')
      const aoNode = gtvbao(preDepth, preNormal, camera)
      renderPassAfter(aoNode, prePass)
      const denoiseNode = gtvbaoDenoise(aoNode.getTextureNode(), preDepth, preNormal, camera, {
        linearDepthSource: aoNode,
      })
      renderPassAfter(denoiseNode, aoNode)
      applyGtvbaoPreset(aoNode, 'No Temporal Low', denoiseNode)
      aoNode.setVariantChangeCallback(() => {
        pipeline.needsUpdate = true
      })
      activeGtvbao = aoNode
      activeDenoise = denoiseNode

      const aoFactor = aoNode.createDepthAwareAo(denoiseNode.getTextureNode(), {
        screenUv: screenUV,
        viewPosition: positionView,
        viewNormal: normalView,
      })
      contextNode = contextNode
        ? builtinAOContext(aoFactor, contextNode)
        : builtinAOContext(aoFactor)
    } else if (aoMode === 'ssao') {
      const aoPass = ao(depth, normal, camera)
      aoPass.radius.value = 0.6
      aoPass.samples.value = 12
      contextNode = contextNode
        ? builtinAOContext(aoPass.getTextureNode().r, contextNode)
        : builtinAOContext(aoPass.getTextureNode().r)
    }
    scenePass.contextNode = contextNode

    let lit: T.Node<'vec4'> = vec4(color)

    if (q.bloom) {
      lit = vec4(lit.rgb.add(bloom(lit, 0.35, 0.4, 0.85).rgb), lit.a)
    }

    // Colour grading: slightly richer saturation and a cool tint.
    const graded = saturation(lit.rgb, 1.12)
    lit = vec4(graded.mul(vec3(1.0, 1.0, 1.02)), lit.a)

    if (q.antialias === 'fxaa') {
      lit = fxaa(convertToTexture(lit)) as unknown as T.Node<'vec4'>
    } else if (q.antialias === 'taau') {
      const vel = scenePass.getTextureNode('velocity')
      lit = vec4(taau(convertToTexture(lit), depth, vel, camera))
      lit = vec4(fsr1(lit, 0.2))
    }
    pipeline.outputNode = lit
    pipeline.needsUpdate = true
  }

  return {
    render() {
      pipeline.render()
    },
    setQuality(q) {
      if (
        settings &&
        settings.level === q.level &&
        settings.aoMode === q.aoMode &&
        settings.ao === q.ao
      ) {
        return
      }
      settings = { ...q }
      build(settings)
    },
    dispose() {
      disposeAoNodes()
      pipeline.dispose()
    },
    describe() {
      const aoMode: AoMode = settings?.ao ? settings.aoMode : 'none'
      return settings
        ? {
            level: settings.level,
            bloom: settings.bloom,
            ao: aoMode !== 'none',
            aoMode,
            gi: settings.gi,
            ssr: settings.ssr,
            antialias: settings.antialias,
            shadows: settings.shadows,
            csm: settings.csm,
            pipeline: 'RenderPipeline',
          }
        : {}
    },
  }
}
