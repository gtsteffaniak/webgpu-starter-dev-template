import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import { fxaa } from 'three/addons/tsl/display/FXAANode.js'
import { ao } from 'three/addons/tsl/display/GTAONode.js'
import { ssr } from 'three/addons/tsl/display/SSRNode.js'
import { traa } from 'three/addons/tsl/display/TRAANode.js'
import {
  directionToColor,
  metalness,
  mrt,
  normalView,
  output,
  pass,
  roughness,
  saturation,
  vec3,
  vec4,
  velocity,
} from 'three/tsl'
import * as T from 'three/webgpu'
import type { QualitySettings } from './quality'

export interface PostStack {
  render(): void
  setQuality(settings: QualitySettings): void
  dispose(): void
  describe(): Record<string, unknown>
}

/**
 * WebGPU post-processing stack: scene pass (MRT: colour, normal, velocity, metal/rough),
 * GTAO, SSR, bloom, colour grading, FXAA or TRAA. Tone mapping (AgX) is applied by
 * PostProcessing's output transform. The graph is rebuilt when the quality changes.
 */
export function createPostStack(
  renderer: T.WebGPURenderer,
  scene: T.Scene,
  camera: T.PerspectiveCamera,
): PostStack {
  const post = new T.PostProcessing(renderer)
  let settings: QualitySettings | undefined

  function build(q: QualitySettings) {
    const scenePass = pass(scene, camera)
    scenePass.setMRT(
      mrt({
        output,
        normal: directionToColor(normalView),
        velocity,
        metalrough: vec4(metalness, roughness, 0, 1),
      }),
    )
    const color = scenePass.getTextureNode('output')
    const depth = scenePass.getTextureNode('depth')
    const normal = scenePass.getTextureNode('normal')

    let lit: T.Node = vec4(color)

    if (q.ssr) {
      const mr = scenePass.getTextureNode('metalrough')
      const reflections = ssr(color, depth, normal, mr.r, mr.g, camera)
      lit = vec4(lit.rgb.add(reflections.rgb.mul(reflections.a)), lit.a)
    }

    if (q.ao) {
      const aoPass = ao(depth, normal, camera)
      aoPass.radius.value = 0.6
      aoPass.samples.value = 12
      lit = vec4(lit.rgb.mul(aoPass.getTextureNode().r), lit.a)
    }

    if (q.bloom) {
      lit = vec4(lit.rgb.add(bloom(lit, 0.35, 0.4, 0.85).rgb), lit.a)
    }

    // Colour grading: slightly richer saturation and a cool shadow tint.
    const graded = saturation(lit.rgb, 1.12)
    lit = vec4(graded.mul(vec3(1.0, 1.0, 1.02)), lit.a)

    if (q.antialias === 'fxaa') {
      lit = vec4(fxaa(lit))
    } else if (q.antialias === 'traa') {
      const vel = scenePass.getTextureNode('velocity')
      lit = vec4(traa(lit, depth, vel, camera))
    }
    post.outputNode = lit
    post.needsUpdate = true
  }

  return {
    render() {
      post.render()
    },
    setQuality(q) {
      if (settings && settings.level === q.level) return
      settings = q
      build(q)
    },
    dispose() {
      post.dispose()
    },
    describe() {
      return settings
        ? {
            level: settings.level,
            bloom: settings.bloom,
            ao: settings.ao,
            ssr: settings.ssr,
            antialias: settings.antialias,
            shadows: settings.shadows,
            csm: settings.csm,
          }
        : {}
    },
  }
}
