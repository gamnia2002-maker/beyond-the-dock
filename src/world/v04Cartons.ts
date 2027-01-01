import * as T from 'three'
import type { CartonRecord } from '../contracts/v04EventLog'
import type { CartonPhysics, PlacementPreview, Zones } from '../physics/cartonPhysics'

const MAX_CARTONS = 32

export const DOCK_ZONES: Zones = {
  hold: { minX: 2.3, maxX: 5.5, minZ: 2.6, maxZ: 5.8 },
  accepted: { minX: -5.5, maxX: -2.3, minZ: 2.6, maxZ: 5.8 },
  aisle: { minX: -1.4, maxX: 1.4, minZ: 1.6, maxZ: 6.4 },
}

/** Pooled 3D visual layer for v0.4 interactive cartons, HOLD/ACCEPTED zones and placement preview. */
export class V04CartonLayer {
  readonly root = new T.Group()
  private readonly meshes: T.Mesh[] = []
  private readonly labels: T.Mesh[] = []
  private readonly marks: T.Mesh[] = []
  private readonly indicators: T.Mesh[] = []
  private readonly previewMesh: T.Mesh
  private readonly previewValidMat: T.MeshBasicMaterial
  private readonly previewBadMat: T.MeshBasicMaterial
  private readonly mats: Record<string, T.MeshStandardMaterial>
  private readonly labelMat: T.MeshBasicMaterial
  private readonly markMat: T.MeshBasicMaterial
  private readonly indOkMat: T.MeshBasicMaterial
  private readonly indTrippedMat: T.MeshBasicMaterial
  private readonly raycaster = new T.Raycaster()
  private activeIds: string[] = []
  private visibleCount = 0

  constructor(scene: T.Scene) {
    this.root.name = 'v04-carton-layer'
    const boxGeo = new T.BoxGeometry(1, 1, 1)
    const labelGeo = new T.PlaneGeometry(0.46, 0.24)
    const markGeo = new T.BoxGeometry(0.16, 0.05, 0.16)
    const indGeo = new T.CircleGeometry(0.045, 12)

    this.mats = {
      normal: new T.MeshStandardMaterial({ color: 0xb98c58, roughness: 0.84, metalness: 0.04 }),
      wet: new T.MeshStandardMaterial({ color: 0x6f5437, roughness: 0.42, metalness: 0.08 }),
      crushed: new T.MeshStandardMaterial({ color: 0x9c7347, roughness: 0.9, metalness: 0.04 }),
      torn: new T.MeshStandardMaterial({ color: 0xa67c4e, roughness: 0.88, metalness: 0.04 }),
      shifted: new T.MeshStandardMaterial({ color: 0xb48653, roughness: 0.84, metalness: 0.04 }),
      tilted: new T.MeshStandardMaterial({ color: 0xb08250, roughness: 0.84, metalness: 0.04 }),
    }
    this.labelMat = new T.MeshBasicMaterial({ color: 0xf1f4f6 })
    this.markMat = new T.MeshBasicMaterial({ color: 0xed9248 })
    this.indOkMat = new T.MeshBasicMaterial({ color: 0x3eb489 })
    this.indTrippedMat = new T.MeshBasicMaterial({ color: 0xe05252 })

    for (let i = 0; i < MAX_CARTONS; i++) {
      const m = new T.Mesh(boxGeo, this.mats.normal)
      m.visible = false
      m.castShadow = true
      m.receiveShadow = true
      const lbl = new T.Mesh(labelGeo, this.labelMat)
      lbl.position.set(0, 0.04, 0.506)
      m.add(lbl)
      const ind = new T.Mesh(indGeo, this.indOkMat)
      ind.position.set(0.32, 0.24, 0.507)
      m.add(ind)
      const mk = new T.Mesh(markGeo, this.markMat)
      mk.position.set(0, 0.535, 0)
      mk.visible = false
      m.add(mk)
      this.meshes.push(m)
      this.labels.push(lbl)
      this.indicators.push(ind)
      this.marks.push(mk)
      this.root.add(m)
    }

    this.previewValidMat = new T.MeshBasicMaterial({ color: 0x39c078, transparent: true, opacity: 0.38, depthWrite: false })
    this.previewBadMat = new T.MeshBasicMaterial({ color: 0xe05252, transparent: true, opacity: 0.42, depthWrite: false })
    this.previewMesh = new T.Mesh(boxGeo, this.previewValidMat)
    this.previewMesh.visible = false
    this.root.add(this.previewMesh)

    this.addZoneOverlay(DOCK_ZONES.hold, 0xf2b632, 0.16)
    this.addZoneOverlay(DOCK_ZONES.accepted, 0x34a86e, 0.12)
    scene.add(this.root)
  }

  private addZoneOverlay(z: { minX: number; maxX: number; minZ: number; maxZ: number }, color: number, opacity: number) {
    const w = z.maxX - z.minX
    const d = z.maxZ - z.minZ
    const cx = (z.minX + z.maxX) / 2
    const cz = (z.minZ + z.maxZ) / 2
    const fill = new T.Mesh(
      new T.PlaneGeometry(w, d),
      new T.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }),
    )
    fill.rotation.x = -Math.PI / 2
    fill.position.set(cx, 0.012, cz)
    this.root.add(fill)

    const border = new T.LineSegments(
      new T.EdgesGeometry(new T.BoxGeometry(w, 0.02, d)),
      new T.LineBasicMaterial({ color }),
    )
    border.position.set(cx, 0.02, cz)
    this.root.add(border)
  }

  /**
   * A carton that is still on its pallet is part of that pallet: the pallet model already
   * shows its stacked cartons, and the forklift moves the whole pallet as one unit.
   * Only a carton the player has taken off by hand (carried, staged or isolated) is drawn
   * as a separate loose carton. Unloading a pallet never releases its cartons.
   */
  private shown(rec: CartonRecord) {
    return rec.current.state !== 'on_pallet'
  }

  configure(records: CartonRecord[], physics: CartonPhysics | null) {
    const count = Math.min(MAX_CARTONS, records.length)
    this.visibleCount = count
    this.activeIds = records.slice(0, count).map((r) => r.cartonId)
    const physList = physics ? physics.getCartons() : []
    const byId = new Map(physList.map((c) => [c.cartonId, c]))

    for (let i = 0; i < MAX_CARTONS; i++) {
      const m = this.meshes[i]!
      if (i >= count) {
        m.visible = false
        m.userData.cartonId = undefined
        continue
      }
      const rec = records[i]!
      const p = byId.get(rec.cartonId)
      const show = this.shown(rec)
      m.visible = show
      physics?.setCartonEnabled(rec.cartonId, show)
      m.userData.cartonId = rec.cartonId
      m.material = this.mats[rec.appearance] ?? this.mats.normal
      const [sx, sy, sz] = p ? p.size : [0.46, 0.36, 0.38]
      m.scale.set(sx, rec.appearance === 'crushed' ? sy * 0.88 : sy, sz)
      if (p) m.position.set(p.position.x, p.position.y, p.position.z)
      this.labels[i]!.visible = !!rec.serial
      const ind = this.indicators[i]!
      ind.visible = rec.indicator.kind !== 'none' && rec.indicator.state !== 'not_applicable'
      ind.material = rec.indicator.state === 'triggered' ? this.indTrippedMat : this.indOkMat
      this.marks[i]!.visible = !!rec.playerMark
    }
  }

  sync(records: CartonRecord[], physics: CartonPhysics | null, preview: PlacementPreview | null, heldId: string | null) {
    if (!physics) {
      this.previewMesh.visible = false
      return
    }
    const physList = physics.getCartons()
    const byId = new Map(physList.map((c) => [c.cartonId, c]))
    const recById = new Map(records.map((r) => [r.cartonId, r]))

    for (let i = 0; i < this.visibleCount; i++) {
      const id = this.activeIds[i]!
      const p = byId.get(id)
      const rec = recById.get(id)
      const m = this.meshes[i]!
      if (!p || !rec) continue
      const show = this.shown(rec)
      m.visible = show
      physics.setCartonEnabled(id, show)
      m.position.set(p.position.x, p.position.y, p.position.z)
      this.marks[i]!.visible = !!rec.playerMark
    }

    if (heldId && preview) {
      const held = byId.get(heldId)
      if (held) {
        this.previewMesh.visible = true
        this.previewMesh.material = preview.valid ? this.previewValidMat : this.previewBadMat
        this.previewMesh.scale.set(held.size[0], held.size[1], held.size[2])
        this.previewMesh.position.set(preview.x, preview.y, preview.z)
      }
    } else {
      this.previewMesh.visible = false
    }
  }

  visibleCartons() {
    return this.meshes.slice(0, this.visibleCount).filter((m) => m.visible).map((m) => ({
      cartonId: m.userData.cartonId as string,
      x: m.position.x,
      y: m.position.y,
      z: m.position.z,
    }))
  }

  pickCarton(camera: T.PerspectiveCamera, maxDistance = 3.4): { cartonId: string; distance: number } | null {
    const active = this.meshes.slice(0, this.visibleCount).filter((m) => m.visible)
    if (!active.length) return null
    this.raycaster.setFromCamera(new T.Vector2(0, 0), camera)
    this.raycaster.far = maxDistance
    const hits = this.raycaster.intersectObjects(active, false)
    for (const hit of hits) {
      const id = hit.object.userData.cartonId as string | undefined
      if (id) return { cartonId: id, distance: hit.distance }
    }
    return null
  }

  getCartonPosition(cartonId: string): T.Vector3 | null {
    const idx = this.activeIds.indexOf(cartonId)
    if (idx < 0) return null
    return this.meshes[idx]!.position.clone()
  }
}
