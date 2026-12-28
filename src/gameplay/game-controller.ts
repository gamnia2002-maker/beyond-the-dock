import type {
  GameState,
  Language,
  PodDecision,
  QualityLevel,
  ScenarioId,
  CameraPresetId,
} from '../contracts/types'
import type { WorldAdapter } from '../contracts/world-adapter'
import { act, complete, initial } from '../core/state-machine'
import { log } from '../core/event-log'
import { capture } from '../evidence/evidence-scorer'
import { scenario } from '../scenarios/scenarios'
import { report } from './scoring'
import { load, save, clear } from '../storage/persistence'
import { FixedStep } from '../core/fixed-timestep'
import { profiles } from '../rendering/quality'
import { allowed, views, palletView } from '../controls/navigation'
import type { FirstPerson } from '../controls/first-person-controller'
import { targets } from '../core/incidentRules'
export class GameController {
  state = load() ?? initial('G01')
  world!: WorldAdapter
  node = 'dock_overview'
  finder = false
  preview?: CameraPresetId
  private clock = new FixedStep()
  private listeners = new Set<() => void>()
  constructor(
    private create: (s: GameState) => WorldAdapter,
    readonly view: FirstPerson,
    private render: (w: WorldAdapter) => void,
    start?: GameState,
  ) {
    if (start) this.state = start
    this.mount()
  }
  subscribe(fn: () => void) {
    this.listeners.add(fn)
    fn()
  }
  protected notify() {
    if (!this.preview && !this.state.incident) save(this.state)
    this.listeners.forEach((fn) => fn())
  }
  protected mount() {
    const s = this.state
    if (this.world?.reset) this.world.reset(s)
    else {
      this.world?.dispose()
      this.world = this.create(s)
    }
    this.clock = new FixedStep()
    this.world.quality(profiles[s.quality])
    this.finder = false
    this.node =
      s.pending === 'unload'
        ? 'safe'
        : s.stage === 'tally_and_inspection'
          ? 'staging_zone'
          : s.stage === 'initial_interior' || s.pending === 'open'
            ? 'door_threshold'
            : 'dock_overview'
    this.view.move(views[this.node], true)
    if (s.incident) this.world.camera.position.y = 1.62
    this.world.sync(s)
  }
  loadScenario(id: ScenarioId) {
    this.preview = undefined
    const { quality, language } = this.state
    this.state = { ...initial(id), quality, language }
    this.mount()
    this.notify()
  }
  resetGame() {
    clear()
    this.loadScenario(this.state.scenario)
  }
  setLanguage(lang: Language) {
    this.state.language = lang
    this.notify()
  }
  setQuality(q: QualityLevel) {
    this.state.quality = q
    this.world.quality(profiles[q])
    this.notify()
  }
  navigate(id: string) {
    if (!allowed(this.state, id, this.world.collisions())) return false
    this.node = id
    this.view.move(
      views[id],
      id === 'container_rear' ||
        id === 'container_mid' ||
        id === 'dock_overview' ||
        id === 'staging_zone' ||
        this.state.stage === 'initial_interior',
    )
    this.notify()
    return true
  }
  count(id: string) {
    const s = this.state
    if (s.stage !== 'tally_and_inspection' || !s.pallets.some((p) => p.id === id)) return
    if (!s.tally.includes(id)) s.tally.push(id)
    this.node = 'staging_zone'
    if (!s.incident) this.view.move(palletView(s, id), true)
    this.notify()
  }
  performAction(id: string) {
    const s = this.state
    if (id === 'flashlight') {
      s.flashlight = !s.flashlight
      this.world.flashlight(s.flashlight)
      this.notify()
      return true
    }
    if (id === 'camera') {
      this.finder = !this.finder
      this.notify()
      return true
    }
    if (id.startsWith('P')) {
      this.count(id)
      return true
    }
    if (!act(s, id)) return false
    if (s.pending) this.world.motion.start(s.pending)
    if (id === 'unload') {
      this.node = 'safe'
      this.view.move(views.safe, true)
    }
    if (!s.incident && (id === 'unlock' || id === 'open')) {
      this.node = 'door_threshold'
      this.view.move(views.door_threshold, id === 'open')
    }
    this.notify()
    return true
  }
  triggerCapture() {
    const s = this.state
    this.world.sync(s)
    const photo = capture(s, s.incident ? targets(s.incident) : scenario(s.scenario).targets, this.world)
    if (!s.pod) s.photos.push(photo)
    this.notify()
    return photo
  }
  signPod(d: PodDecision) {
    const s = this.state
    if (s.stage !== 'pod_and_debrief' || s.pod || !['clean', 'qualified'].includes(d.type)) return
    s.pod = { ...d }
    log(s, 'sign')
    s.report = report(s, d)
    this.notify()
    return s.report
  }
  protected tick(_dt: number) {}
  private advance = (dt: number) => {
    this.tick(dt)
    this.view.step(dt)
    this.world.motion.step(dt, (id, i) => {
      complete(this.state, id, i)
      if (id === 'unload' && !this.state.pending && !this.state.incident) {
        this.node = 'staging_zone'
        this.view.move(views.staging_zone, true)
      }
      this.notify()
    })
  }
  frame(seconds: number) {
    if (!this.preview) this.clock.advance(seconds, this.advance)
    this.world.sync(this.state)
    this.render(this.world)
  }
  stepSim(dt: number) {
    if (!Number.isFinite(dt)) return
    for (let t = Math.min(dt, 120); t > 1e-9; t -= 0.1) this.clock.advance(Math.min(0.1, t), this.advance)
    this.frame(0)
  }
  setPreset(id: CameraPresetId) {
    this.preview = id
    const s = (this.state = {
      ...initial(id === 'S04' || id === 'S06' ? 'G02' : 'G01'),
      language: this.state.language,
      quality: this.state.quality,
    })
    if (id !== 'S01') act(s, 'inspect')
    if (id > 'S02')
      for (const m of ['cut', 'unlock', 'open'] as const) {
        act(s, m)
        if (m !== 'open' || id !== 'S03') complete(s, m)
      }
    if (id === 'S05') act(s, 'unload')
    s.flashlight = id === 'S06'
    this.mount()
    this.view.cancel()
    this.node = {
      S01: 'dock_overview',
      S02: 'seal_closeup',
      S03: 'door_threshold',
      S04: 'container_rear',
      S05: 'safe',
      S06: 'container_rear',
    }[id]
    this.finder = id === 'S06'
    this.world.preset(id)
    this.notify()
    this.frame(0)
    return {
      preset: id,
      scenario: s.scenario,
      stage: s.stage,
      doorAngle: id === 'S03' ? 45 : id > 'S03' ? 135 : 0,
      flashlight: s.flashlight,
      viewfinder: this.finder,
      position: this.world.camera.position.toArray(),
      direction: this.world.camera.getWorldDirection(this.world.camera.position.clone()).toArray(),
    }
  }
}
