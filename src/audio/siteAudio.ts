import type { Phase } from '../core/truckLifecycle'
import { truckPose } from '../world/truckMotion'

const key = 'btdk.audio.1'
type Settings = { muted: boolean; volume: number }
type Voice = { osc: OscillatorNode; gain: AudioParam }
/**
 * Mechanical cues are mostly a band of noise over a low body. Pitch moves by less than an octave,
 * because wide sweeps sound like a game effect. Signing and drips are tones without noise.
 */
const cues = {
  cut: { from: 190, to: 120, time: 0.08, tone: 0.06, noise: 0.15, band: 2600 },
  unlock: { from: 150, to: 98, time: 0.24, tone: 0.05, noise: 0.1, band: 1500 },
  open: { from: 88, to: 62, time: 1.35, tone: 0.055, noise: 0.085, band: 420 },
  camera: { from: 240, to: 180, time: 0.05, tone: 0.018, noise: 0.09, band: 3400 },
  sign: { from: 420, to: 420, time: 0.18, tone: 0.035, noise: 0, band: 0 },
  drop: { from: 78, to: 46, time: 0.24, tone: 0.16, noise: 0.08, band: 320 },
  drip: { from: 820, to: 1180, time: 0.07, tone: 0.03, noise: 0, band: 0 },
}
type Cue = keyof typeof cues
type Scene = { x: number; z: number; wet: boolean; impacts: number; fork: number }
/** Inverse distance model. The level is full up to the reference distance in metres. */
export const attenuate = (distance: number, reference: number, rolloff = 1) =>
  reference / (reference + rolloff * Math.max(0, distance - reference))
/** The cab stands this far beyond the rear doors, while the alarm is on the tail. */
const cabOffset = 12
export class SiteAudio {
  private ctx?: AudioContext
  private master?: GainNode
  private friction?: AudioParam
  private grain?: AudioParam
  private exhaust?: AudioParam
  private voices: Voice[] = []
  private createdCount = 0
  private paused = false
  private confirmation?: ReturnType<typeof setTimeout>
  private lastImpact = 0
  private lastFork = -1
  private settings: Settings = { muted: false, volume: 0.65 }
  constructor() {
    try {
      this.configure(JSON.parse(localStorage.getItem(key) ?? '{}'))
    } catch {
      /* Defaults */
    }
  }
  get stats() {
    return {
      ...this.settings,
      armed: !!this.ctx,
      createdCount: this.createdCount,
      activeSources:
        this.silent || this.ctx?.state !== 'running' ? 0 : this.voices.length + Number(!!this.friction),
    }
  }
  private get silent() {
    return this.paused || this.settings.muted || !this.settings.volume
  }
  configure(opts: Partial<Settings>) {
    if (typeof opts?.muted === 'boolean') this.settings.muted = opts.muted
    if (Number.isFinite(opts?.volume)) this.settings.volume = Math.min(1, Math.max(0, opts.volume!))
    try {
      localStorage.setItem(key, JSON.stringify(this.settings))
    } catch {
      /* Session only */
    }
    this.sync()
    return this.stats
  }
  private fail() {
    try {
      void this.ctx?.close().catch(() => {})
    } catch {}
    this.ctx = undefined
    this.voices = []
    this.friction = undefined
    this.grain = undefined
    this.exhaust = undefined
    this.master = undefined
  }
  arm = () => {
    if (this.ctx) {
      if (this.ctx.state !== 'running') this.sync()
      return
    }
    if (typeof AudioContext === 'undefined') return
    try {
      const ctx = (this.ctx = new AudioContext())
      const master = (this.master = ctx.createGain())
      master.gain.value = 0
      master.connect(ctx.destination)
      // A single loop supplies both filtered ventilation noise and short mechanical attacks.
      if (ctx.createBufferSource) {
        const noise = ctx.createBufferSource()
        noise.buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
        const samples = noise.buffer.getChannelData(0)
        for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
        const filter = ctx.createBiquadFilter(),
          grain = ctx.createBiquadFilter(),
          air = ctx.createGain(),
          friction = ctx.createGain()
        filter.type = 'lowpass'
        filter.frequency.value = 320
        air.gain.value = 0.04
        grain.type = 'bandpass'
        grain.frequency.value = 1500
        grain.Q.value = 0.8
        this.grain = grain.frequency
        this.friction = friction.gain
        this.friction.value = 0
        noise.connect(filter).connect(air).connect(master)
        noise.connect(grain).connect(friction).connect(master)
        noise.loop = true
        noise.start()
        this.createdCount++
      }
      // The diesel runs through one low filter that closes with distance, as air and steel would dull it.
      let truck: AudioNode = master
      if (ctx.createBiquadFilter) {
        const muffle = ctx.createBiquadFilter()
        muffle.type = 'lowpass'
        muffle.frequency.value = 300
        muffle.connect(master)
        this.exhaust = muffle.frequency
        truck = muffle
      }
      // Two beating low fundamentals, diesel, alarm, forklift, hydraulics and two reusable transient voices.
      for (const [i, hz] of [48, 49.3, 55, 975, 145, 310, 1, 1].entries()) {
        const osc = ctx.createOscillator(),
          level = ctx.createGain()
        osc.type = i === 2 && this.exhaust ? 'sawtooth' : [2, 4, 6].includes(i) ? 'triangle' : 'sine'
        osc.frequency.value = hz
        level.gain.value = 0
        osc.connect(level).connect(i === 2 ? truck : master)
        osc.start()
        this.createdCount++
        this.voices.push({ osc, gain: level.gain })
      }
      this.sync()
    } catch {
      this.fail()
    }
  }
  pause(value: boolean) {
    if (this.paused === value) return
    this.paused = value
    this.sync()
  }
  // The receipt dialog pauses the site mix synchronously. Briefly play only the
  // signing cue, with all site voices already at zero.
  confirm() {
    if (!this.ctx || this.settings.muted || !this.settings.volume) return
    if (!this.paused) {
      this.play('sign')
      return
    }
    this.stopConfirmation()
    this.paused = false
    this.sync()
    this.play('sign')
    this.paused = true
    this.confirmation = setTimeout(() => this.stopConfirmation(), 200)
  }
  stopConfirmation() {
    if (this.confirmation === undefined) return
    clearTimeout(this.confirmation)
    this.confirmation = undefined
    this.sync()
  }
  private sync() {
    const c = this.ctx
    if (!c || !this.master) return
    try {
      const master = this.master.gain
      master.cancelScheduledValues(c.currentTime)
      // The slider is tapered towards perceived loudness. A short rise keeps resuming free of clicks.
      if (this.silent) master.value = 0
      else master.setTargetAtTime(this.settings.volume ** 1.5, c.currentTime, 0.02)
      if (this.silent) {
        this.friction?.cancelScheduledValues(c.currentTime)
        if (this.friction) this.friction.value = 0
        for (const { gain } of this.voices) {
          gain.cancelScheduledValues(c.currentTime)
          gain.value = 0
        }
      }
      void (this.silent ? c.suspend() : c.resume()).catch(() => {})
    } catch {
      this.fail()
    }
  }
  play(name: Cue, scale = 1) {
    if (!this.ctx || this.silent) return
    try {
      const { from, to, time, tone, noise, band } = cues[name],
        now = this.ctx.currentTime
      const { osc, gain } = this.voices[name === 'drip' ? 7 : 6]
      if (this.friction && this.grain && noise) {
        this.grain.cancelScheduledValues(now)
        this.grain.setValueAtTime(band, now)
        this.friction.cancelScheduledValues(now)
        this.friction.setValueAtTime(0, now)
        this.friction.linearRampToValueAtTime(noise * scale, now + 0.003)
        this.friction.exponentialRampToValueAtTime(0.00001, now + time)
        this.friction.setValueAtTime(0, now + time)
      }
      osc.frequency.cancelScheduledValues(now)
      osc.frequency.setValueAtTime(from, now)
      osc.frequency.exponentialRampToValueAtTime(to, now + time)
      gain.cancelScheduledValues(now)
      gain.setValueAtTime(0, now)
      gain.linearRampToValueAtTime(tone * scale, now + 0.006)
      gain.exponentialRampToValueAtTime(0.00001, now + time)
      gain.setValueAtTime(0, now + time)
    } catch {
      this.fail()
    }
  }
  update(phase: Phase, time: number, paused: boolean, scene: Scene) {
    this.pause(paused)
    if (!this.ctx || this.silent) return
    try {
      const { x, z, wet, impacts, fork } = scene,
        now = this.ctx.currentTime
      const pose = truckPose(phase, time),
        moving = phase !== 'docked',
        motor = moving ? attenuate(Math.hypot(x - pose.x, z - pose.z + cabOffset), 9) : 0,
        tail = moving ? attenuate(Math.hypot(x - pose.x, z - pose.z), 5) : 0
      const near = attenuate(Math.hypot(x, z), 3)
      const levels = [
        0.016,
        0.01,
        0.06 * motor,
        pose.reverse && time % 0.95 < 0.25 ? 0.03 * tail : 0,
        fork >= 0 ? 0.042 * near : 0,
        fork === 3 || fork === 5 ? 0.02 * near : 0,
      ]
      // Engines swell and fade. Only the alarm needs a crisp edge, still slow enough not to click.
      levels.forEach((v, i) => this.voices[i].gain.setTargetAtTime(v, now, i === 3 ? 0.012 : 0.09))
      this.exhaust?.setTargetAtTime(150 + 420 * motor, now, 0.12)
      this.voices[2].osc.frequency.setTargetAtTime(44 + 24 * Math.sin((time * Math.PI) / 8), now, 0.15)
      this.voices[4].osc.frequency.setTargetAtTime(fork === 4 ? 185 : 135, now, 0.15)
      if (fork === 6 && this.lastFork !== 6) this.play('drop', near)
      if (wet && impacts !== this.lastImpact) this.play('drip', attenuate(Math.hypot(x + 0.7, z + 9), 1.5, 1.6))
      this.lastImpact = impacts
      this.lastFork = fork
    } catch {
      this.fail()
    }
  }
}
