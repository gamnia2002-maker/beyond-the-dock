import type { Phase } from '../core/truckLifecycle'
/** Local engine vibration and reverse alarm, armed only by a user gesture. */
export class TruckAudio {
  enabled = true
  private ctx?: AudioContext
  private engine?: OscillatorNode
  private motor?: GainNode
  private alarm?: GainNode
  arm = () => {
    if (!this.enabled || typeof AudioContext === 'undefined') return
    if (!this.ctx) {
      const ctx = (this.ctx = new AudioContext())
      const voice = (hz: number) => {
        const osc = ctx.createOscillator(),
          gain = ctx.createGain()
        osc.frequency.value = hz
        gain.gain.value = 0
        osc.connect(gain).connect(ctx.destination)
        osc.start()
        return { osc, gain }
      }
      const engine = voice(55)
      this.motor = engine.gain
      this.engine = engine.osc
      this.alarm = voice(1040).gain
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume()
  }
  update(phase: Phase, time: number, paused: boolean) {
    if (!this.ctx) return
    const on = this.enabled && !paused && phase !== 'docked',
      now = this.ctx.currentTime
    this.engine!.frequency.setTargetAtTime(46 + 32 * Math.sin((time * Math.PI) / 8), now, 0.1)
    this.motor!.gain.setTargetAtTime(on ? 0.055 : 0, now, 0.05)
    this.alarm!.gain.setTargetAtTime(on && phase === 'arriving' && time % 0.95 < 0.25 ? 0.026 : 0, now, 0.015)
  }
}
