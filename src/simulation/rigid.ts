import * as T from 'three/webgpu'

export async function createRigidDemo(scene: T.Scene) {
  const R = (await import('@dimforge/rapier3d-compat')).default
  // Note: @dimforge/rapier3d-compat@0.19.3's zero-arg init() internally calls
  // wasm-bindgen with a positional argument, emitting a deprecation warning upstream.
  await R.init()

  const world = new R.World({ x: 0, y: -9.81, z: 0 })
  world.timestep = 1 / 60

  const base = world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(3, -0.15, -1))
  world.createCollider(R.ColliderDesc.cuboid(1, 0.15, 1), base)
  const deck = new T.Mesh(
    new T.BoxGeometry(2, 0.3, 2),
    new T.MeshStandardMaterial({ color: 0x706a58 }),
  )
  deck.position.set(3, -0.15, -1)
  deck.name = 'physics-deck'

  const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(3, 2, -1))
  world.createCollider(R.ColliderDesc.ball(0.25).setRestitution(0.65), body)
  const mesh = new T.Mesh(
    new T.SphereGeometry(0.25, 24, 16),
    new T.MeshStandardMaterial({ color: 0xefbc36, metalness: 0.3 }),
  )
  mesh.name = 'physics-ball'

  scene.add(deck, mesh)

  function sync() {
    const p = body.translation()
    const q = body.rotation()
    mesh.position.set(p.x, p.y, p.z)
    mesh.quaternion.set(q.x, q.y, q.z, q.w)
  }
  sync()

  return {
    step() {
      world.step()
      world.step()
      sync()
    },
    inspect() {
      return { y: body.translation().y, vy: body.linvel().y }
    },
    dispose() {
      world.free()
      scene.remove(deck, mesh)
      for (const m of [deck, mesh]) {
        m.geometry.dispose()
        m.material.dispose()
      }
    },
  }
}
