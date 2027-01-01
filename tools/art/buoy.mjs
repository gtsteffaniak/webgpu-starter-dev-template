// Demo hero asset: a weathered navigation buoy built entirely with the modeling toolkit.
import * as T from 'three'
import { group, lathe, mesh, primitives, radialArray, transform } from './modeling.mjs'

function material(name, params) {
  const m = new T.MeshStandardMaterial(params)
  m.name = name
  return m
}

export function buildBuoy() {
  const paint = material('buoy-paint', { color: 0xffffff, roughness: 1, metalness: 1 })
  const steel = material('buoy-steel', { color: 0xffffff, roughness: 1, metalness: 1 })
  const lamp = material('buoy-lamp', { color: 0xffffff, roughness: 0.2, emissive: 0xffffff })
  const dark = material('buoy-rubber', { color: 0x15181c, roughness: 0.85, metalness: 0 })

  // Hull profile (radius, height), bottom to top, in metres.
  const hull = lathe(
    'buoy-hull',
    [
      [0.0, -0.42],
      [0.2, -0.42],
      [0.36, -0.36],
      [0.43, -0.22],
      [0.44, -0.05],
      [0.4, 0.12],
      [0.32, 0.26],
      [0.24, 0.34],
      [0.22, 0.38],
      [0.0, 0.38],
    ],
    paint,
    64,
  )

  const skirt = primitives.torus('buoy-fender', 0.44, 0.045, dark, 64)
  transform(skirt, { position: [0, -0.06, 0], rotation: [Math.PI / 2, 0, 0] })

  const collar = primitives.cylinder('buoy-collar', [0.2, 0.23, 0.06], steel, 48)
  transform(collar, { position: [0, 0.4, 0] })

  const bolts = radialArray(
    'buoy-collar-bolts',
    primitives.cylinder('bolt', [0.018, 0.018, 0.025], steel, 8),
    8,
    0.19,
    { y: 0.44 },
  )

  // Cage around the lamp: four posts plus two hoops.
  const post = primitives.cylinder('post', [0.012, 0.012, 0.34], steel, 8)
  const cage = radialArray('buoy-cage', post, 4, 0.13, { y: 0.6 })
  const hoopTop = primitives.torus('buoy-cage-hoop-top', 0.13, 0.012, steel, 40)
  transform(hoopTop, { position: [0, 0.77, 0], rotation: [Math.PI / 2, 0, 0] })
  const hoopMid = primitives.torus('buoy-cage-hoop-mid', 0.135, 0.009, steel, 40)
  transform(hoopMid, { position: [0, 0.6, 0], rotation: [Math.PI / 2, 0, 0] })

  const lens = lathe(
    'buoy-lamp-lens',
    [
      [0.0, 0.44],
      [0.085, 0.45],
      [0.095, 0.52],
      [0.09, 0.66],
      [0.06, 0.73],
      [0.0, 0.75],
    ],
    lamp,
    40,
  )
  const cap = primitives.cone('buoy-lamp-cap', 0.1, 0.07, steel, 32)
  transform(cap, { position: [0, 0.8, 0] })
  const antenna = primitives.cylinder('buoy-antenna', [0.006, 0.01, 0.42], steel, 8)
  transform(antenna, { position: [0, 1.04, 0] })
  const beaconTip = primitives.sphere('buoy-antenna-tip', 0.022, lamp, 12)
  transform(beaconTip, { position: [0, 1.26, 0] })

  // Lifting eyes on the shoulder.
  const eye = primitives.torus('eye', 0.045, 0.012, steel, 20)
  transform(eye, { rotation: [0, Math.PI / 2, 0] })
  const eyes = radialArray('buoy-lifting-eyes', eye, 3, 0.3, { y: 0.27, faceOutward: true })

  // Mooring ring under the hull.
  const mooring = primitives.torus('buoy-mooring-ring', 0.06, 0.014, steel, 24)
  transform(mooring, { position: [0, -0.47, 0] })

  const root = group('buoy', [
    hull,
    skirt,
    collar,
    bolts,
    cage,
    hoopTop,
    hoopMid,
    lens,
    cap,
    antenna,
    beaconTip,
    eyes,
    mooring,
  ])

  // Morph target on the hull: a dented storm-damage shape, driven at runtime.
  const pos = hull.geometry.attributes.position
  const nor = hull.geometry.attributes.normal
  const dented = new Float32Array(pos.count * 3)
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    const z = pos.getZ(i)
    const dent = Math.exp(-((x - 0.35) ** 2 + (y + 0.1) ** 2 + z ** 2) * 30) * 0.08
    dented[i * 3] = x - nor.getX(i) * dent
    dented[i * 3 + 1] = y - nor.getY(i) * dent
    dented[i * 3 + 2] = z - nor.getZ(i) * dent
  }
  hull.geometry.morphAttributes.position = [new T.Float32BufferAttribute(dented, 3)]
  hull.geometry.morphTargetsRelative = false
  hull.updateMorphTargets()
  hull.morphTargetDictionary = { dent: 0 }

  const float = new T.AnimationClip('float', 2, [
    new T.VectorKeyframeTrack('buoy.position', [0, 1, 2], [0, 0, 0, 0, 0.13, 0, 0, 0, 0]),
    new T.QuaternionKeyframeTrack(
      'buoy.quaternion',
      [0, 0.5, 1, 1.5, 2],
      [
        ...new T.Quaternion().setFromEuler(new T.Euler(0.04, 0, 0.03)).toArray(),
        ...new T.Quaternion().setFromEuler(new T.Euler(0, 0, -0.05)).toArray(),
        ...new T.Quaternion().setFromEuler(new T.Euler(-0.04, 0, -0.02)).toArray(),
        ...new T.Quaternion().setFromEuler(new T.Euler(0, 0, 0.05)).toArray(),
        ...new T.Quaternion().setFromEuler(new T.Euler(0.04, 0, 0.03)).toArray(),
      ],
    ),
  ])
  const dent = new T.AnimationClip('dent-pulse', 3, [
    new T.NumberKeyframeTrack('buoy-hull.morphTargetInfluences[dent]', [0, 1.5, 3], [0, 1, 0]),
  ])
  void mesh
  return { root, animations: [float, dent] }
}
