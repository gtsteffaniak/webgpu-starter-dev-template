import { CCDIKSolver } from 'three/addons/animation/CCDIKSolver.js'
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js'
import * as T from 'three/webgpu'
import { ClipStateMachine } from './state-machine'

export type GullState = 'fly' | 'glide' | 'idle'

/**
 * Animated skinned gull: clip state machine with crossfades, morph target "puff",
 * and CCD IK so the head tracks the player buoy.
 */
export function createGull(gltf: GLTF) {
  const root = gltf.scene
  root.name = 'gull'
  let mesh: T.SkinnedMesh | undefined
  root.traverse((o) => {
    if ((o as T.SkinnedMesh).isSkinnedMesh) mesh = o as T.SkinnedMesh
    if (o instanceof T.Mesh) {
      o.castShadow = true
      o.receiveShadow = true
      o.frustumCulled = false
    }
  })

  const machine = new ClipStateMachine(root, gltf.animations)
  machine.go('fly', { fade: 0 })

  let ik: CCDIKSolver | undefined
  let target: T.Bone | undefined
  if (mesh) {
    const bones = mesh.skeleton.bones
    const idx = (name: string) => bones.findIndex((b) => b.name === name)
    target = bones[idx('look-target')]
    if (idx('beak') >= 0 && target) {
      ik = new CCDIKSolver(mesh, [
        {
          target: idx('look-target'),
          effector: idx('beak'),
          links: [{ index: idx('head') }, { index: idx('neck') }],
          iteration: 4,
        },
      ])
    }
  }

  let ikEnabled = true
  let clock = 0
  const orbit = { radius: 3.2, height: 2.6, speed: 0.45 }

  return {
    root,
    machine,
    get state() {
      return machine.current
    },
    setState(name: string, fade?: number) {
      return machine.go(name, { fade })
    },
    setIK(enabled: boolean) {
      ikEnabled = enabled
    },
    get ikActive() {
      return ikEnabled && !!ik
    },
    /** Advance flight path, animation, and IK toward the look-at point (world space). */
    update(dt: number, lookAt: T.Vector3) {
      clock += dt
      const a = clock * orbit.speed
      root.position.set(
        Math.cos(a) * orbit.radius - 0.5,
        orbit.height + Math.sin(a * 2) * 0.15,
        Math.sin(a) * orbit.radius - 2.5,
      )
      // Face the direction of travel (model forward is +Z).
      root.rotation.set(0, Math.atan2(-Math.sin(a), Math.cos(a)), Math.sin(a) * 0.25)
      machine.update(dt)
      if (ik && target && ikEnabled) {
        root.updateMatrixWorld(true)
        target.parent?.worldToLocal(target.position.copy(lookAt))
        ik.update()
      }
    },
    inspect() {
      return {
        state: machine.current,
        states: machine.names,
        transitions: machine.transitions,
        weights: Object.fromEntries(machine.names.map((n) => [n, +machine.weight(n).toFixed(3)])),
        bones: mesh?.skeleton.bones.length ?? 0,
        morphs: mesh?.morphTargetInfluences ? [...mesh.morphTargetInfluences] : [],
        ik: ikEnabled && !!ik,
        position: root.position.toArray(),
      }
    },
  }
}
