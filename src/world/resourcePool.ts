import * as T from 'three'
import type { GameState } from '../contracts/types'
import { scenario } from '../scenarios/scenarios'
import { dock } from './models/dock-world'
import { stamp, hull, type Library } from './materials/procedural-materials'
import { effects } from './effects/g02-effects'
import { damageVariants } from './damageVariants'
import { tractor, truckPose } from './truckMotion'

/** One persistent scene graph. Inactive variants remain owned by the scene for disposal. */
export class ResourcePool {
  readonly model
  readonly leak
  readonly damage
  readonly rig
  private readonly slots
  private swaps = 0
  constructor(
    scene: T.Scene,
    private lib: Library,
  ) {
    const m = (this.model = dock(scene, scenario('G02'), lib))
    this.leak = effects(scene, lib)
    m.trailer.add(this.leak.root)
    m.entities.set('water', this.leak.water)
    m.entities.set('waterOverview', this.leak.edge)
    const empty = new T.Mesh(
      new T.BoxGeometry(0.32, 0.32, 0.02),
      new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false }),
    )
    empty.position.set(0, 1, -11.94)
    m.trailer.add(empty)
    m.entities.set('emptyContainer', empty)
    this.slots = m.pallets.map((load, i) => ({ dry: m.dry[i - 8] ?? load, wet: load }))
    for (const load of [...m.pallets, ...m.dry]) {
      for (const o of load.children)
        if (o instanceof T.Mesh && (o.material === lib.wrap || o.material === lib.beaded))
          o.geometry = o.geometry.clone()
    }
    this.damage = damageVariants(m, lib)
    this.rig = tractor(m.trailer, m.body.wheels, lib)
    m.blockers.push(this.rig.cab)
  }
  reset(s: GameState) {
    const m = this.model,
      c = s.incident,
      legacyWet = !c && s.scenario === 'G02'
    this.swaps++
    this.rig.apply(truckPose('docked', 0))
    stamp(this.lib, c?.number ?? 'BTDK 409281 7', c?.seal ?? 'SL-884210')
    // Preserve the steel map's relief and wear while replacing its base pigment.
    const base = new T.Color(hull)
    const color = this.lib.steel.color.setHex(c?.color ?? hull)
    color.setRGB(color.r / base.r, color.g / base.g, color.b / base.b)
    this.lib.exteriorSteel.color.copy(color)
    this.slots.forEach(({ dry, wet }, i) => {
      const p = s.pallets[i],
        load = p?.wet ? wet : dry
      dry.visible = wet.visible = false
      load.visible = !!p
      load.scale.x = c ? 0.78 : 1
      m.pallets[i] = load
      const id = 'P' + String(i + 1).padStart(2, '0')
      if (p) m.entities.set(id, load)
      else m.entities.delete(id)
    })
    m.entities.set('stowage', m.pallets[0])
    m.blockers.splice(
      0,
      m.blockers.length,
      m.body.g,
      ...m.doors,
      m.seal,
      ...m.pallets.slice(0, s.pallets.length),
      m.truck,
      this.rig.cab,
    )
    this.damage.configure(c, legacyWet)
    this.leak.configure(
      legacyWet || !!c?.anomalies.includes('roof_perforation'),
      legacyWet || !!c?.anomalies.some(k=>k==='water_ingress'||k==='water_wet'),
    )
  }
  stats() {
    return {
      swaps: this.swaps,
      slots: this.slots.length,
      active: this.model.pallets.filter((o) => o.visible).length,
      trailer: this.model.trailer.uuid,
      tractor: this.rig.cab.uuid,
      particles: this.leak.root.uuid,
      palletSlots: this.slots.map((p) => p.dry.uuid),
    }
  }
}
