import { LabSimulation, CARRY_SPEED, WALK_SPEED, clampCartonCount, loadRapier } from './simulation'
import { canvas, render, syncCartons, syncPlayer, syncPreview } from './scene'

const params = new URLSearchParams(location.search)
const count = document.querySelector<HTMLSelectElement>('#count')!
const mode = document.querySelector('#mode')!
const steps = document.querySelector('#steps')!
const fps = document.querySelector('#fps')!
const status = document.querySelector('#status')!
const grabBtn = document.querySelector<HTMLButtonElement>('#grab')!
const dropBtn = document.querySelector<HTMLButtonElement>('#drop')!
for (let n = 16; n <= 32; n++) count.add(new Option(String(n)))

let sim: LabSimulation
let ready = false
const keys = new Set<string>()
const stick = { x: 0, z: 0 }

function setCartonCount(value: number) {
  sim.setCartonCount(value)
  count.value = String(sim.cartonCount)
}

const lab = {
  get ready() { return ready },
  get mode() { return sim?.mode ?? 'loading' },
  get cartonCount() { return sim?.cartonCount ?? 0 },
  get stepCount() { return sim?.stepCount ?? 0 },
  fixedDt: 1 / 60,
  walkSpeed: WALK_SPEED,
  carrySpeed: CARRY_SPEED,
  setCartonCount,
  getCartons: () => sim.getCartons(),
  getPlayer: () => ({ ...sim.player }),
  setPlayer: (x: number, z: number, yaw?: number) => sim.setPlayer(x, z, yaw),
  setInput: (x: number, z: number) => sim.setInput(x, z),
  targetCarton: () => sim.targetCarton(),
  grab: (id?: string) => sim.grab(id),
  drop: () => sim.drop(),
  getHeld: () => sim.heldId,
  getPreview: () => JSON.parse(JSON.stringify(sim.preview)),
  getLastDrop: () => sim.lastDrop,
  impulse: (id: string, x: number, y: number, z: number) => sim.impulse(id, { x, y, z }),
  sleepingCount: () => sim.sleepingCount(),
  runSteps: (n: number) => sim.run(n),
  memory: () => (performance as unknown as { memory?: { usedJSHeapSize: number; totalJSHeapSize: number } }).memory ?? null,
}
declare global { interface Window { __physicsLab: typeof lab } }
window.__physicsLab = lab

count.onchange = () => setCartonCount(Number(count.value))
count.value = String(clampCartonCount(Number(params.get('cartons') ?? 16)))

function updateStatus() {
  if (sim.mode === 'fallback') { status.textContent = ''; return }
  const held = sim.heldId
  if (held) {
    const p = sim.preview
    status.textContent = '搬運中 Carrying ' + held + ' · 預覽 Preview: ' + (p.valid ? '可放置 OK' : p.reason === 'out_of_reach' ? '超出距離 too far' : '受阻 blocked')
  } else {
    const t = sim.targetCarton()
    status.textContent = t ? '可抓取 Target ' + t : (sim.lastDrop ? '已放置 Placed ' + sim.lastDrop.id : '')
  }
  grabBtn.disabled = !!held || !sim.targetCarton()
  dropBtn.disabled = !held
}

function refreshInput() {
  let x = stick.x, z = stick.z
  if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1
  if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1
  if (keys.has('KeyW') || keys.has('ArrowUp')) z -= 1
  if (keys.has('KeyS') || keys.has('ArrowDown')) z += 1
  sim.setInput(x, z)
}
window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault()
  keys.add(e.code)
  if (e.code === 'KeyG' || e.code === 'KeyE') sim.grab()
  if (e.code === 'KeyP' || e.code === 'Space') sim.drop()
  refreshInput()
})
window.addEventListener('keyup', (e) => { keys.delete(e.code); refreshInput() })
window.addEventListener('blur', () => { keys.clear(); stick.x = stick.z = 0; refreshInput() })
document.addEventListener('visibilitychange', () => { keys.clear(); stick.x = stick.z = 0; refreshInput() })
grabBtn.onclick = () => { sim.grab() }
dropBtn.onclick = () => { sim.drop() }

const stickEl = document.querySelector<HTMLElement>('#stick')!
const knob = document.querySelector<HTMLElement>('#knob')!
let stickPointer: number | null = null
function moveKnob(e: PointerEvent) {
  const r = stickEl.getBoundingClientRect()
  let dx = (e.clientX - (r.left + r.width / 2)) / 36
  let dy = (e.clientY - (r.top + r.height / 2)) / 36
  const len = Math.hypot(dx, dy)
  if (len > 1) { dx /= len; dy /= len }
  stick.x = dx; stick.z = dy
  knob.style.transform = 'translate(' + dx * 36 + 'px,' + dy * 36 + 'px)'
  refreshInput()
}
stickEl.addEventListener('pointerdown', (e) => { stickPointer = e.pointerId; stickEl.setPointerCapture(e.pointerId); moveKnob(e); e.preventDefault() })
stickEl.addEventListener('pointermove', (e) => { if (stickPointer === e.pointerId) moveKnob(e) })
const endStick = (e: PointerEvent) => {
  if (stickPointer !== e.pointerId) return
  stickPointer = null; stick.x = stick.z = 0; knob.style.transform = ''; refreshInput()
}
stickEl.addEventListener('pointerup', endStick)
stickEl.addEventListener('pointercancel', endStick)
canvas.addEventListener('gesturestart', (e) => e.preventDefault())

async function initialize() {
  const rapier = await loadRapier({ simulateFailure: params.get('physics') === 'fail' })
  sim = new LabSimulation(rapier, Number(count.value))
  if (!rapier) document.querySelector<HTMLElement>('#fallback')!.hidden = false
  if (!rapier) { grabBtn.disabled = true; dropBtn.disabled = true }
  mode.textContent = sim.mode
  ready = true
}

let last = performance.now()
let sampleStart = last
let frames = 0
function frame(now: number) {
  if (ready) {
    sim.advance(Math.min(Math.max(0, now - last) / 1000, 0.2))
    syncCartons(sim.getCartons(), sim.heldId)
    syncPlayer(sim.player)
    syncPreview(sim.preview)
    steps.textContent = String(sim.stepCount)
    updateStatus()
    render()
  }
  last = now
  frames++
  if (now - sampleStart >= 500) {
    fps.textContent = String(Math.round(frames * 1000 / (now - sampleStart)))
    frames = 0
    sampleStart = now
  }
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
void initialize()
