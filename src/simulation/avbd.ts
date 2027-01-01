import * as T from 'three/webgpu'
import { type Body, BodyMesh, type Joint, type Vec3, World } from 'three-avbd'

export interface AvbdState {
  enabled: true
  bodies: number
  links: number
  joints: number
  steps: number
  readbacks: number
  midLink: Vec3
}

export interface AvbdDemo {
  step(dt: number, buoyPosition: Vec3): void
  read(): Promise<AvbdState>
  inspect(): AvbdState
  dispose(): void
}

/**
 * Optional GPU-simulated jointed mooring chain powered by three-avbd (AVBD).
 * Lazy-loaded via `?avbd` so the default production bundle stays lean.
 * Complements Rapier (CPU-authoritative gameplay physics) and TSL compute cloth.
 */
export async function createAvbdDemo(
  renderer: T.WebGPURenderer,
  scene: T.Scene,
  buoyStart: Vec3 = [0, 0.28, 2],
): Promise<AvbdDemo> {
  const world = await World.create({
    renderer,
    maxBodies: 64,
    gravity: [0, -9.81, 0],
    dt: 1 / 60,
    iterations: 16,
  })

  const postTop: Vec3 = [2.4, 1.35, 1.6]
  const towPoint = (b: Vec3): Vec3 => [b[0] + 0.35, b[1] + 0.22, b[2]]
  const buoyAnchorPos = towPoint(buoyStart)

  const post = world.addBox({
    size: [0.24, 1.6, 0.24],
    position: [postTop[0], postTop[1] - 0.8, postTop[2]],
    fixed: true,
  })
  const buoyAnchor = world.addBox({
    size: [0.16, 0.16, 0.16],
    position: buoyAnchorPos,
    fixed: true,
  })
  if (!post || !buoyAnchor) {
    world.destroy()
    throw new Error('three-avbd world failed to allocate anchor bodies')
  }

  const linkCount = 11
  const linkLength = 0.3
  const halfLen = linkLength * 0.5
  const links: Body[] = []
  const joints: Joint[] = []

  for (let i = 0; i < linkCount; i++) {
    const t = (i + 1) / (linkCount + 1)
    const x = postTop[0] + (buoyAnchorPos[0] - postTop[0]) * t
    const y = postTop[1] + (buoyAnchorPos[1] - postTop[1]) * t - 0.1 * Math.sin(Math.PI * t)
    const z = postTop[2] + (buoyAnchorPos[2] - postTop[2]) * t
    const link = world.addBox({
      size: [linkLength, 0.09, 0.09],
      position: [x, y, z],
      density: 4,
      friction: 0.4,
    })
    if (!link) break
    links.push(link)
  }

  if (links.length > 0) {
    joints.push(
      world.addJoint(post, links[0], {
        type: 'ball',
        anchorA: [0, 0.78, 0],
        anchorB: [halfLen, 0, 0],
      }),
    )
    for (let i = 0; i < links.length - 1; i++) {
      joints.push(
        world.addJoint(links[i], links[i + 1], {
          type: 'ball',
          anchorA: [-halfLen, 0, 0],
          anchorB: [halfLen, 0, 0],
        }),
      )
    }
    joints.push(
      world.addJoint(links[links.length - 1], buoyAnchor, {
        type: 'ball',
        anchorA: [-halfLen, 0, 0],
        anchorB: [0, 0, 0],
      }),
    )
  }

  const material = new T.MeshStandardNodeMaterial({
    color: 0xd97a2b,
    metalness: 0.75,
    roughness: 0.35,
  })
  const mesh = new BodyMesh(world, { bodies: 'box', material })
  mesh.name = 'avbd-mooring-chain'
  mesh.castShadow = true
  mesh.receiveShadow = true
  mesh.setColor(post, 0x3b4856)
  mesh.setColor(buoyAnchor, 0xf2b705)
  scene.add(mesh)

  const midLink = links[Math.floor(links.length / 2)] ?? post
  const bodiesCount = 2 + links.length
  let steps = 0
  let readbacks = 0

  function inspect(): AvbdState {
    const p = midLink.position
    return {
      enabled: true,
      bodies: bodiesCount,
      links: links.length,
      joints: joints.length,
      steps,
      readbacks,
      midLink: [p[0], p[1], p[2]],
    }
  }

  return {
    step(dt, buoyPosition) {
      buoyAnchor.moveTo(towPoint(buoyPosition))
      steps += world.update(dt)
    },
    async read() {
      await world.read([midLink])
      readbacks++
      return inspect()
    },
    inspect,
    dispose() {
      scene.remove(mesh)
      mesh.geometry.dispose()
      material.dispose()
      world.destroy()
    },
  }
}
