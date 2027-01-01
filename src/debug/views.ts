import type * as T from 'three/webgpu'

export interface View {
  position: [number, number, number]
  focus: [number, number, number]
  fov?: number
}

/** Deterministic review cameras: hero shots plus a turntable around the player. */
export function buildViews(player: T.Object3D, turntableSteps = 8) {
  const px = player.position.x
  const pz = player.position.z
  const views: Record<string, View> = {
    hero: { position: [px + 2.2, 1.6, pz + 3.2], focus: [px, 0.5, pz], fov: 40 },
    'hero-low': { position: [px - 1.6, 0.45, pz + 2.2], focus: [px, 0.6, pz], fov: 45 },
    front: { position: [px, 0.9, pz + 3], focus: [px, 0.5, pz] },
    side: { position: [px + 3, 0.9, pz], focus: [px, 0.5, pz] },
    back: { position: [px, 1.2, pz - 3.2], focus: [px, 0.5, pz] },
    top: { position: [px, 6, pz + 0.01], focus: [px, 0, pz] },
    wide: { position: [0, 5, 9], focus: [0, 0, -1] },
  }
  for (let i = 0; i < turntableSteps; i++) {
    const a = (i / turntableSteps) * Math.PI * 2
    views['turntable-' + i] = {
      position: [px + Math.sin(a) * 3, 1.3, pz + Math.cos(a) * 3],
      focus: [px, 0.5, pz],
    }
  }
  return views
}
