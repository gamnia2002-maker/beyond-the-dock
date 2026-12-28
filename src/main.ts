import './styles.css'
import { PerspectiveCamera } from 'three'
import { renderer } from './rendering/renderer'
import { ShiftGame } from './gameplay/shiftGame'
import { hud } from './ui/hud'
import { profiles } from './rendering/quality'
const canvas = document.querySelector('canvas')!
const camera = new PerspectiveCamera(48, 1, 0.025, 125)
let wide = false
function fit() {
  camera.fov = wide ? 92 : innerWidth < innerHeight ? 76 : 48
  camera.updateProjectionMatrix()
}
fit()
window.addEventListener('resize', fit)
const display = renderer(canvas, camera)
const game = new ShiftGame(camera, canvas, (w) => display.draw(w.scene))
window.addEventListener('pointerdown', game.audio.arm)
window.addEventListener('keydown', game.audio.arm)
let quality = ''
game.subscribe(() => {
  wide = game.node === 'container_rear'
  fit()
  if (quality !== game.state.quality) {
    quality = game.state.quality
    display.quality(profiles[game.state.quality])
  }
})
const update = hud(game)
const debug = {
  loadSeed: game.loadSeed.bind(game),
  setEvidenceView: game.setEvidenceView.bind(game),
  setFixedView: game.setFixedView.bind(game),
  getShiftState: () => ({
    ...game.shift,
    average: game.shift.average,
    phase: game.life.phase,
    elapsed: game.life.elapsed,
    paused: game.paused,
  }),
  triggerTruckSwap: game.triggerTruckSwap.bind(game),
  getResourcePoolStats: () => game.world.pool.stats(),
  getRendererMemory: display.memory,
  getPlayer: () => ({
    position: camera.position.toArray(),
    direction: camera.getWorldDirection(camera.position.clone()).toArray(),
    action: game.action,
  }),
  getState: () => structuredClone({ ...game.state, node: game.node, viewfinder: game.finder }),
  loadScenario: game.loadScenario.bind(game),
  setLanguage: game.setLanguage.bind(game),
  setQuality: game.setQuality.bind(game),
  performAction: game.performAction.bind(game),
  stepSim: game.stepSim.bind(game),
  triggerCapture: game.triggerCapture.bind(game),
  signPod: game.signPod.bind(game),
  resetGame: game.resetGame.bind(game),
  setPreset: game.setPreset.bind(game),
  navigate: game.navigate.bind(game),
}
declare global {
  interface Window {
    __dockDebug: typeof debug
  }
}
window.__dockDebug = debug
let last = performance.now()
function loop(now: number) {
  game.frame((now - last) / 1000)
  update()
  game.audio.update(game.life.phase, game.life.elapsed, game.paused || !!game.preview)
  last = now
  requestAnimationFrame(loop)
}
document.addEventListener('visibilitychange', () => {
  last = performance.now()
  game.audio.update(game.life.phase, game.life.elapsed, game.paused)
})
loop(last)
