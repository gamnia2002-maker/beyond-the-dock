import * as T from 'three'
import type { Incident } from '../core/incidentGenerator'
import type { Library } from './materials/procedural-materials'
import { Kit } from './models/geometry'
import type { dock } from './models/dock-world'
import { shaft } from './effects/g02-effects'

/** Stable attachment points for the side aperture, gasket, and torn packaging. */
export function damageVariants(m: ReturnType<typeof dock>, lib: Library) {
  const side = new T.Group(),
    gasket = new T.Group(),
    tear = new T.Group()
  m.trailer.add(side)
  side.position.set(1.18, 1.775, -8.935)
  const rim = new Kit()
  for (let i = 0; i < 18; i++) {
    const a = (i * Math.PI) / 9,
      r = 0.085 + 0.013 * Math.sin(i * 4)
    rim.box(lib.rust, 0, r * Math.cos(a), r * Math.sin(a), 0.085, 0.032, 0.051, undefined, {
      at: [a, 0.23 * Math.sin(i), 0],
    })
  }
  rim.into(side)
  const beam = new T.Mesh(new T.CylinderGeometry(0.055, 0.185, 2.42, 36, 1, true), shaft(0xffeac1, 0.26))
  beam.position.set(-0.84, -0.87, 0)
  beam.rotation.z = -0.77
  beam.raycast = () => {}
  const spot = new T.SpotLight(0xffebc2, 48, 4, 0.1, 0.55)
  spot.target.position.set(-1.68, -1.76, 0)
  side.add(beam, spot, spot.target)
  m.entities.set('side', side.children[0])
  m.doors[1].add(gasket)
  gasket.position.set(-1.165, 1.49, 0.057)
  const rubber = new Kit()
  for (let i = 0; i < 9; i++) {
    rubber.box(
      lib.rubber,
      0.006 * Math.sin(i),
      i * 0.046,
      Math.sin(i) * 0.012,
      0.038,
      0.041,
      0.036,
      0x8e8172,
      { at: [0.21, i * 0.14, 0.26 * Math.cos(i)] },
    )
  }
  rubber.box(lib.rust, 0.02, -0.16, -0.005, 0.027, 0.34, 0.006)
  rubber.into(gasket)
  m.entities.set('gasket', gasket)
  new Kit()
    .box(lib.timber, 0.28, 0.96, 0.576, 0.32, 0.043, 0.025, 0x352019, { at: [0, 0, -0.35] })
    .box(lib.carton, 0.28, 0.92, 0.615, 0.31, 0.095, 0.009, 0x996633, { at: [-0.75, 0, -0.35] })
    .box(lib.wrap, 0.31, 0.91, 0.63, 0.34, 0.174, 0.004, undefined, { at: [-0.39, 0.16, -0.45] })
    .into(tear)
  const original = new Map<T.BufferGeometry, Float32Array>()
  function buckle(load: T.Group, depth: number) {
    load.traverse((o) => {
      if (!(o instanceof T.Mesh) || ![lib.carton, lib.wrap, lib.beaded, lib.coat].includes(o.material)) return
      const g = o.geometry as T.BufferGeometry,
        p = g.attributes.position
      if (!original.has(g)) original.set(g, new Float32Array(p.array))
      p.array.set(original.get(g)!)
      if (depth)
        for (let i = 0; i < p.count; i++) {
          const f =
            Math.max(0, p.getX(i) * 2) * Math.max(0, p.getZ(i) * 1.7) * Math.max(0, p.getY(i) - 0.72) * depth
          p.setXYZ(i, p.getX(i) - f * 0.24, p.getY(i) - f * 0.58, p.getZ(i) - f * 0.26)
        }
      p.needsUpdate = true
      g.computeBoundingBox()
      g.computeBoundingSphere()
    })
  }
  let crushed: T.Group | undefined
  return {
    side,
    gasket,
    tear,
    beam,
    configure(c: Incident | undefined, legacyWet: boolean) {
      const roof = c ? c.anomalies.includes('roof_perforation') : legacyWet
      m.body.roofPatch.visible = !roof
      m.body.roofRim.visible = m.entities.get('hole')!.parent!.visible = roof
      side.visible = !!c?.anomalies.includes('side_perforation')
      m.body.sidePatch.visible = !side.visible
      gasket.visible = !!c?.anomalies.includes('gasket_aging')
      tear.removeFromParent()
      if (crushed) buckle(crushed, 0)
      crushed = m.pallets.find((_, i) =>
        c?.affected.carton_crushed?.includes('P' + String(i + 1).padStart(2, '0')),
      )
      if (crushed) {
        buckle(crushed, c!.severity)
        crushed.add(tear)
      } else {
        tear.visible = false
        m.trailer.add(tear)
      }
      tear.visible = !!crushed
    },
  }
}
