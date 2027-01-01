import { SiteAudio } from '../audio/siteAudio'
import { Tutorial, tutorialTruck } from '../core/tutorial'
import { recorded } from '../evidence/evidence-scorer'
import { upgradePhotos } from '../core/event-log'
import { GameController } from './game-controller'
import { DockWorld } from '../world/world-adapter-impl'
import { ShiftManager } from '../core/shiftManager'
import { TruckLifecycle } from '../core/truckLifecycle'
import { arrival, generateIncident } from '../core/incidentGenerator'
import { Archive } from '../storage/indexeddb'
import { context, proxies } from '../controls/freeMovement'
import { views } from '../controls/navigation'
import { FirstPerson } from '../controls/first-person-controller'
import { act, complete } from '../core/state-machine'
import type { GameState, CameraPresetId, PodDecision } from '../contracts/types'
import type { PerspectiveCamera } from 'three'
import type { Anomaly } from '../core/incidentRules'
import { V04Session, type V04SerializedSession } from './v04Session'

type Snapshot = { state: GameState; shift: ShiftManager; life: TruckLifecycle; suspended?: Snapshot; v04?: V04SerializedSession }
const key = 'btdk.shift.2'
export function savedShift(): Snapshot | undefined {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null') as Snapshot | null
    if (saved?.shift && saved.life && saved.state?.incident && Array.isArray(saved.state.photos)) return saved
  } catch {
    return
  }
}
const seed = () => Math.floor(Math.random() * 0x100000000)
/** A saved v0.4 session is only restored when it belongs to the truck the save is showing. */
function matchingV04(saved: Snapshot | undefined, shiftId: string, truckIndex: number) {
  const v04 = saved?.v04
  if (!v04?.log) return undefined
  if (v04.log.shiftId !== shiftId || v04.log.truckIndex !== truckIndex) return undefined
  return v04
}
export type FixedView = CameraPresetId | 'S07' | 'S08' | 'S09' | 'S10'
export class ShiftGame extends GameController {
  declare world: DockWorld
  shift = new ShiftManager()
  life = new TruckLifecycle()
  paused = false
  audio = new SiteAudio()
  tutorial: Tutorial
  v04!: V04Session
  private suspended?: Snapshot
  private pendingPhotos = new Set<Promise<void>>()
  warning = false
  archive = new Archive(() => (this.warning = true))
  private debugRun = false
  constructor(
    camera: PerspectiveCamera,
    private canvas: HTMLCanvasElement,
    render: (w: DockWorld) => void,
    saved = savedShift(),
  ) {
    const tutorial = new Tutorial(saved?.state)
    super(
      (s) => new DockWorld(camera, s),
      new FirstPerson(camera, canvas),
      (w) => render(w as DockWorld),
      saved?.state ?? (tutorial.state.active ? tutorialTruck() : arrival(generateIncident(seed()))),
    )
    this.tutorial = tutorial
    this.suspended = saved?.suspended
    Object.assign(this.shift, saved?.shift)
    if (saved && saved.shift.officialProcessed === undefined) {
      this.shift.officialProcessed = this.shift.processed
      this.shift.officialTotal = this.shift.total
      this.shift.bestStreak = this.shift.streak
    }
    if (saved) upgradePhotos(this.state, this.shift.id, this.shift.index)
    Object.assign(this.life, saved?.life)
    if (this.moving) {
      this.view.move(views.safe, true)
      this.world.travel(this.life.phase, this.life.elapsed)
    }
    this.v04 = new V04Session(this.shift.id, this.shift.index, this.state, matchingV04(saved, this.shift.id, this.shift.index))
    this.v04.palletAnchor = (palletId) =>
      this.state.pallets.some((p) => p.id === palletId && p.unloaded) ? this.world.palletAnchor(palletId) : null
    this.world.v04Cartons.configure(this.v04.log.cartons, this.v04.physics)
    this.view.obstacles = () => proxies(this.state, this.moving)
    void this.initV04Physics()
    this.notify()
    void this.archive.checkQuota()
  }
  async initV04Physics(simulateFailure = typeof location !== 'undefined' && new URLSearchParams(location.search).get('physics') === 'fail') {
    const mode = await this.v04.initPhysics(simulateFailure)
    this.world.v04Cartons.configure(this.v04.log.cartons, this.v04.physics)
    this.notify()
    return mode
  }
  loadSeed(value: number) {
    this.debugRun = true
    this.preview = undefined
    this.shift = new ShiftManager()
    this.life = new TruckLifecycle()
    this.replace(arrival(generateIncident(value)))
    this.frame(0)
  }
  get moving() {
    return this.life.phase !== 'docked'
  }
  get action() {
    return this.paused || this.preview ? '' : context(this.state, this.world.camera, this.moving)
  }
  protected override notify() {
    const s = this.state
    const h = this.shift
    s.shiftId = h.id
    s.truckIndex = h.index
    if (!this.preview && !this.debugRun) this.tutorial.sync(s)
    if (
      !this.preview &&
      s.report &&
      h.settle(h.index, s.report.score, s.report.criticalMisses ?? 0, s.tutorial)
    ) {
      h.validEvidence += s.photos.filter((p) => p.delta > 0).length
      h.misses.seal += Number(!recorded(s, 'seal'))
      h.misses.stowage += Number(!recorded(s, 'stowage'))
      h.misses.tally += Number(s.tally.length < s.pallets.length)
      h.misses.receipts += Number((s.report.breakdown.pod ?? 0) + (s.report.breakdown.eir ?? 0) < 20)
    }
    if (!this.preview && !this.debugRun && s.incident) {
      try {
        localStorage.setItem(
          key,
          JSON.stringify({ state: s, shift: this.shift, life: this.life, suspended: this.suspended, v04: this.v04?.serialize() }),
        )
      } catch {
        this.warning = true
      }
    }
    if (!this.preview && s.incident) void this.archive.save(h.key, s)
    super.notify()
  }
  override performAction(id: string) {
    if (id === 'open' && !this.debugRun && !this.preview && this.v04?.safetyStopActive) return false
    const ok = super.performAction(id)
    if (ok && id === 'inspect' && this.v04) this.v04.recordExteriorInspection(this.state.events.some((e) => e.id === 'open'))
    if (ok && (id === 'cut' || id === 'unlock' || id === 'open')) {
      const { x, z } = this.world.camera.position
      this.audio.play(id, 1 / (1 + Math.hypot(x, z) / 4))
    }
    return ok
  }
  override signPod(d: PodDecision) {
    const result = super.signPod(d)
    if (result) {
      this.v04?.settle(this.state.tally, d)
      this.audio.confirm()
      this.notify()
    }
    return result
  }
  async album() {
    const { id, index } = this.shift
    await Promise.all(this.pendingPhotos)
    return this.archive.album(id, index)
  }
  override triggerCapture() {
    this.frame(0)
    const p = super.triggerCapture()
    if (!this.preview && this.state.incident && !this.state.pod) {
      if (this.v04 && p.photoId) {
        const hit = this.world.v04Cartons.pickCarton(this.world.camera, 5)
        const targetId = hit?.cartonId ?? this.v04.targetedCartonId
        const pos = targetId ? this.world.v04Cartons.getCartonPosition(targetId) : null
        const opened = this.state.events.some((e) => e.id === 'open')
        this.v04.recordPhoto(p.photoId, this.world.camera, pos, targetId, opened)
      }
      const id = this.shift.key,
        index = p.photoId!
      this.audio.play('camera')
      const pending = new Promise<void>((resolve) =>
        this.canvas.toBlob(
          (blob) => {
            if (blob) resolve(this.archive.photo(id, index, blob))
            else {
              this.warning = true
              resolve()
            }
          },
          'image/jpeg',
          0.84,
        ),
      ).catch(() => {
        this.warning = true
      })
      this.pendingPhotos.add(pending)
      void pending.finally(() => this.pendingPhotos.delete(pending))
      void this.archive.checkQuota()
    }
    return p
  }
  override loadScenario(id: 'G01' | 'G02') {
    this.debugRun = true
    this.life = new TruckLifecycle()
    this.shift = new ShiftManager()
    super.loadScenario(id)
  }
  restartTutorial() {
    if (!this.debugRun && !this.preview && !this.state.tutorial && !this.shift.ended)
      this.suspended = { state: this.state, shift: this.shift, life: this.life }
    this.tutorial.restart()
    this.preview = undefined
    this.debugRun = false
    this.life = new TruckLifecycle()
    this.shift = new ShiftManager()
    this.replace(tutorialTruck())
  }
  skipTutorial() {
    this.tutorial.skip()
    if (this.state.tutorial) this.resumeShift()
  }
  private resumeShift() {
    const saved = this.suspended
    if (!saved) return false
    this.suspended = undefined
    this.shift = Object.assign(new ShiftManager(), saved.shift)
    this.life = Object.assign(new TruckLifecycle(), saved.life)
    this.replace(saved.state)
    if (this.moving) {
      this.view.move(views.safe, true)
      this.world.travel(this.life.phase, this.life.elapsed)
    }
    return true
  }
  end() {
    if (this.moving || this.preview) return
    if (this.state.tutorial) {
      if (this.tutorial.state.active) this.tutorial.skip()
      if (this.resumeShift()) return
    }
    this.shift.ended = true
    this.audio.pause(true)
    this.notify()
  }
  start() {
    this.preview = undefined
    this.debugRun = false
    this.shift = new ShiftManager()
    this.life = new TruckLifecycle()
    this.replace(arrival(generateIncident(seed())))
  }
  private replace(s: GameState) {
    const { language, quality } = this.state
    this.state = { ...s, language, quality }
    this.mount()
    if (this.v04) {
      this.v04.resetForTruck(this.shift.id, this.shift.index, this.state)
      this.world.v04Cartons.configure(this.v04.log.cartons, this.v04.physics)
      void this.initV04Physics()
    }
    this.notify()
  }
  release(safe: boolean) {
    if (!this.debugRun && !this.preview && this.v04) {
      const rel = this.v04.checkRelease()
      if (rel.hardBlocked) return false
      this.v04.markReleased(!rel.eirComplete)
    }
    if (
      this.preview ||
      this.shift.ended ||
      !this.life.release(!!this.state.report && this.state.pallets.every((p) => p.unloaded), safe)
    )
      return false
    if (this.state.tutorial && this.resumeShift()) return true
    const p = this.world.camera.position
    if (p.z < 2) this.view.move(views.safe, true)
    this.notify()
    return true
  }
  private exchange() {
    const old = this.state.incident
    let c = generateIncident(seed())
    while (
      old &&
      (c.seed === old.seed || c.color === old.color || c.number === old.number || c.seal === old.seal)
    )
      c = generateIncident((c.seed + 1) >>> 0)
    this.shift.next()
    const pos = this.world.camera.position.clone(),
      rot = this.world.camera.quaternion.clone()
    this.replace(arrival(c))
    this.world.camera.position.copy(pos)
    this.world.camera.quaternion.copy(rot)
  }
  protected override tick(dt: number) {
    if (!this.moving) return
    this.life.step(
      dt,
      () => this.exchange(),
      () => this.notify(),
    )
    this.world.travel(this.life.phase, this.life.elapsed)
  }
  /** Save the current truck, including v0.4 carton handling, so a reload restores the same cartons. */
  persistProgress() {
    this.notify()
  }
  /** Loose cartons are picked directly; aiming at an unloaded pallet targets a carton still stacked on it. */
  private pickTargetCarton() {
    const loose = this.world.v04Cartons.pickCarton(this.world.camera)?.cartonId
    if (loose || !this.v04) return loose ?? null
    const palletId = this.world.pickPallet(this.world.camera, 4.5)
    if (!palletId) return null
    if (!this.state.pallets.some((p) => p.id === palletId && p.unloaded)) return null
    const onPallet = this.v04.log.cartons.filter((c) => c.current.state === 'on_pallet' && c.palletId === palletId)
    const carryable = onPallet.filter((c) => c.handCarryAllowed)
    const pick =
      [...carryable].reverse().find((c) => c.appearance !== 'normal') ??
      carryable[carryable.length - 1] ??
      onPallet[onPallet.length - 1]
    return pick?.cartonId ?? null
  }
  override frame(dt: number) {
    this.view.disabled = !!this.preview || this.paused
    if (this.v04) {
      this.view.speedMultiplier = this.v04.carrySpeedMultiplier
      this.v04.step(this.paused ? 0 : dt, this.world.camera)
      this.v04.targetedCartonId = this.pickTargetCarton()
      this.world.v04Cartons.sync(this.v04.log.cartons, this.v04.physics, this.v04.preview, this.v04.heldCartonId)
    }
    super.frame(this.paused ? 0 : dt)
  }
  override stepSim(dt: number) {
    if (!this.paused && !this.preview) super.stepSim(dt)
  }
  triggerTruckSwap(instant = false) {
    if (this.moving && !this.preview) return false
    if (this.preview) this.life = new TruckLifecycle()
    this.preview = undefined
    this.debugRun = true
    if (this.shift.processed !== this.shift.index)
      this.shift.settle(this.shift.index, 0, 1, this.state.tutorial)
    this.life.release(true, true)
    this.view.move(views.safe, true)
    if (instant) this.tick(16)
    this.notify()
    this.frame(0)
    return true
  }
  override setPreset(id: CameraPresetId) {
    this.life = new TruckLifecycle()
    return super.setPreset(id)
  }
  setEvidenceView(type: 'seal_mismatch' | 'shortage' | 'side_perforation') {
    this.life = new TruckLifecycle()
    this.shift = new ShiftManager()
    this.preview = 'S01'
    const s = arrival(generateIncident(815, 1, [type]))
    act(s, 'inspect')
    if (type !== 'seal_mismatch') {
      for (const a of ['cut', 'unlock', 'open'] as const) {
        act(s, a)
        complete(s, a)
      }
      s.flashlight = true
    }
    this.replace(s)
    this.view.cancel()
    this.world.preset(type === 'seal_mismatch' ? 'S02' : 'S01')
    if (type === 'shortage')
      this.view.move(
        [
          [0, 1.84, -7],
          [0, 0.58, -10.55],
        ],
        true,
      )
    if (type === 'side_perforation')
      this.view.move(
        [
          [-0.08, 1.59, -8.935],
          [1.16, 1.77, -8.935],
        ],
        true,
      )
    this.notify()
    this.frame(0)
    return s.incident
  }
  setFixedView(id: FixedView) {
    const fixture: Record<FixedView, Anomaly[]> = {
      S01: [],
      S02: ['gasket_aging', 'seal_damaged'],
      S03: [],
      S04: ['roof_perforation', 'water_ingress'],
      S05: ['water_ingress'],
      S06: ['pallet_shifted', 'carton_crushed'],
      S07: [],
      S08: [],
      S09: ['seal_mismatch'],
      S10: [],
    }
    const c = generateIncident(700 + Number(id.slice(1)), 1, fixture[id])
    if (id === 'S05' || id === 'S04') c.affected.water_ingress = ['P09', 'P10', 'P11']
    if (id === 'S06') c.affected = { pallet_shifted: ['P01'], carton_crushed: ['P02'] }
    if (id === 'S08' || id === 'S09') c.color = id === 'S08' ? 0xac402b : 0x395786
    const s = arrival(c)
    this.preview = 'S01'
    this.life = new TruckLifecycle()
    this.shift = new ShiftManager()
    if (id !== 'S01' && id !== 'S09') act(s, 'inspect')
    if (id >= 'S03' && id !== 'S09') {
      for (const a of ['cut', 'unlock', 'open'] as const) {
        act(s, a)
        complete(s, a)
      }
      if (id >= 'S07') act(s, 'unload')
      if (id >= 'S08') s.pallets.forEach((_, i) => complete(s, 'unload', i))
    }
    s.flashlight = ['S03', 'S05', 'S06'].includes(id)
    if (id === 'S10') {
      act(s, 'pod')
      s.pod = { type: 'clean' }
      s.report = {
        score: 96,
        criticalMisses: 0,
        breakdown: { exterior: 25, interior: 26, tally: 15, pod: 20, discipline: 10 },
        events: s.events,
        feedback: {
          en: ['Seal and original load documented.', 'Tally and POD verified.'],
          'zh-TW': ['已完成封條及原始裝載取證。', '貨物盤點及簽收正確。'],
        },
      }
      Object.assign(this.shift, {
        index: 4,
        processed: 4,
        total: 374,
        officialProcessed: 4,
        officialTotal: 374,
        bestStreak: 4,
        streak: 4,
      })
    }
    this.replace(s)
    this.view.cancel()
    const preset: CameraPresetId = (
      {
        S01: 'S01',
        S02: 'S02',
        S03: 'S01',
        S04: 'S04',
        S05: 'S06',
        S06: 'S01',
        S07: 'S05',
        S08: 'S01',
        S09: 'S01',
        S10: 'S01',
      } as const
    )[id]
    this.preview = preset
    this.world.preset(preset)
    if (id === 'S02')
      this.view.move(
        [
          [0.56, 1.58, 1.78],
          [0.37, 1.7, 0.08],
        ],
        true,
      )
    if (id === 'S03')
      this.view.move(
        [
          [0, 1.6, -10.8],
          [0, 1, 0],
        ],
        true,
      )
    if (id === 'S04' || id === 'S05') this.node = 'container_rear'
    if (id === 'S06')
      this.view.move(
        [
          [0.06, 1.48, 0.65],
          [0, 0.82, -1.55],
        ],
        true,
      )
    if (id === 'S08' || id === 'S09') {
      this.life.phase = id === 'S08' ? 'departing' : 'arriving'
      this.life.elapsed = id === 'S08' ? 3.4 : 5.2
      this.world.travel(this.life.phase, this.life.elapsed)
      this.view.move(
        [
          [12, 2, -3],
          [0, 0.7, id === 'S08' ? -14 : -12],
        ],
        true,
      )
    }
    this.notify()
    this.frame(0)
    return { id, seed: c.seed, phase: this.life.phase, position: this.world.camera.position.toArray() }
  }
}
