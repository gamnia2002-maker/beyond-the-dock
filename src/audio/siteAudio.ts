import type { Phase } from '../core/truckLifecycle'
import { truckPose } from '../world/truckMotion'

const key = 'btdk.audio.1'
type Settings = { muted: boolean; volume: number }
type Voice = { osc: OscillatorNode; gain: AudioParam }
const cues = {
  cut: [2100, 360, 0.09, 0.14],
  unlock: [540, 155, 0.34, 0.08],
  open: [180, 65, 1.35, 0.09],
  camera: [960, 120, 0.075, 0.1],
  sign: [470, 600, 0.18, 0.065],
  drop: [115, 38, 0.21, 0.19],
  drip: [740, 1240, 0.11, 0.06],
}
type Cue = keyof typeof cues
type Scene = { x: number; z: number; wet: boolean; impacts: number; fork: number }
export class SiteAudio {
  private ctx?: AudioContext
  private master?: GainNode
  private friction?: AudioParam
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
          air = ctx.createGain(),
          friction = ctx.createGain()
        filter.type = 'lowpass'
        filter.frequency.value = 380
        air.gain.value = 0.045
        this.friction = friction.gain
        this.friction.value = 0
        noise.connect(filter).connect(air).connect(master)
        noise.connect(friction).connect(master)
        noise.loop = true
        noise.start()
        this.createdCount++
      }
      // Two beating low fundamentals, diesel, alarm, forklift, hydraulics and two reusable transient voices.
      for (const [i, hz] of [48, 49.3, 55, 975, 145, 380, 1, 1].entries()) {
        const osc = ctx.createOscillator(),
          level = ctx.createGain()
        osc.type = [2, 4, 6].includes(i) ? 'triangle' : 'sine'
        osc.frequency.value = hz
        level.gain.value = 0
        osc.connect(level).connect(master)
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
      this.master.gain.value = this.silent ? 0 : this.settings.volume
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
      const [start, end, duration, level] = cues[name],
        now = this.ctx.currentTime
      const { osc, gain } = this.voices[name === 'drip' ? 7 : 6]
      if (this.friction && name !== 'drip' && name !== 'sign') {
        this.friction.cancelScheduledValues(now)
        this.friction.setValueAtTime(level * scale * 0.55, now)
        this.friction.exponentialRampToValueAtTime(0.00001, now + duration * 0.6)
        this.friction.setValueAtTime(0, now + duration * 0.6)
      }
      osc.frequency.cancelScheduledValues(now)
      osc.frequency.setValueAtTime(start, now)
      osc.frequency.exponentialRampToValueAtTime(end, now + duration)
      gain.cancelScheduledValues(now)
      gain.setValueAtTime(0, now)
      gain.linearRampToValueAtTime(level * scale, now + 0.005)
      gain.exponentialRampToValueAtTime(0.00001, now + duration)
      gain.setValueAtTime(0, now + duration)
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
        motor = phase === 'docked' ? 0 : 1 / (1 + Math.hypot(x - pose.x, z - pose.z) / 14)
      const near = 1 / (1 + Math.hypot(x, z) / 5)
      const levels = [
        0.021,
        0.013,
        0.09 * motor,
        pose.reverse && time % 0.95 < 0.25 ? 0.048 * motor : 0,
        fork >= 0 ? 0.055 * near : 0,
        fork === 3 || fork === 5 ? 0.04 * near : 0,
      ]
      levels.forEach((v, i) => this.voices[i].gain.setTargetAtTime(v, now, 0.035))
      this.voices[2].osc.frequency.setTargetAtTime(46 + 32 * Math.sin((time * Math.PI) / 8), now, 0.1)
      this.voices[4].osc.frequency.setTargetAtTime(fork === 4 ? 230 : 135, now, 0.08)
      if (fork === 6 && this.lastFork !== 6) this.play('drop', near)
      if (wet && impacts !== this.lastImpact) this.play('drip', 1 / (1 + Math.hypot(x + 0.7, z + 9) ** 2 / 5))
      this.lastImpact = impacts
      this.lastFork = fork
    } catch {
      this.fail()
    }
  }
}
