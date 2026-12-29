import { arrival, generateIncident } from './incidentGenerator'
import type { GameState } from '../contracts/types'
export const steps = [
  'move_look',
  'inspect_seal',
  'capture_photo',
  'open_and_light',
  'unload_inspect',
  'pod_release',
] as const
const key = 'btdk.tutorial.1'
type Status = 'active' | 'skipped' | 'completed'
export function tutorialTruck() {
  const incident = generateIncident(3001, 1, ['water_wet'])
  incident.tutorial = true
  incident.severity = 0.7
  incident.affected = { water_wet: ['P09'] }
  incident.eirApplicable = true
  return { ...arrival(incident), incident, tutorial: true }
}
export class Tutorial {
  private status: Status = 'active'
  private step = 0
  constructor(existing?: GameState) {
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? 'null')
      if (saved && ['active', 'skipped', 'completed'].includes(saved.status)) {
        this.status = saved.status
        if (steps[saved.step]) this.step = saved.step
      }
    } catch {
      /* Session only */
    }
    if (existing && !existing.tutorial && this.status === 'active') this.skip()
    else if (!existing && this.status === 'active') this.save('active')
  }
  get state() {
    return { status: this.status, active: this.status === 'active', step: this.step, node: steps[this.step] }
  }
  private save(status: Status, step = this.step) {
    this.status = status
    this.step = step
    try {
      localStorage.setItem(key, JSON.stringify({ status, step }))
    } catch {
      /* Session only */
    }
  }
  setStep(step: number) {
    if (Number.isInteger(step) && steps[step]) this.save('active', step)
  }
  restart() {
    this.setStep(0)
  }
  skip() {
    this.save('skipped')
  }
  complete() {
    if (this.state.active) this.save('completed', 5)
  }
  advance(step: number) {
    if (this.state.active && this.step < step) this.setStep(step)
  }
  sync(s: GameState) {
    if (!s.tutorial || !this.state.active) return
    if (s.report) this.complete()
    else if (s.stage === 'pod_and_debrief' || s.tally.length === s.pallets.length) this.advance(5)
    else if (
      s.stage === 'forklift_unloading' ||
      s.stage === 'tally_and_inspection' ||
      s.stage === 'initial_interior'
    )
      this.advance(4)
    else if (s.events.some((e) => e.id === 'cut') || s.photos.some((p) => p.hits.includes('seal')))
      this.advance(3)
    else if (s.stage === 'seal_and_doors') this.advance(2)
  }
}
