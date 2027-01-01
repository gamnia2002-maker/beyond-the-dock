import './styles.css'
import { PerspectiveCamera } from 'three'
import { renderer } from './rendering/renderer'
import { savedShift, ShiftGame } from './gameplay/shiftGame'
import { hud } from './ui/hud'
import { profiles } from './rendering/quality'
import type { LightingPreset } from './world/lighting/indirectMixer'
import { LoadingTracker } from './core/loadingTracker'
import { loadingScreen } from './ui/loadingScreen'
import { scoreCard } from './export/scoreCard'
const tracker = new LoadingTracker()
const saved = savedShift()
const loading = loadingScreen(tracker, saved?.state?.language ?? 'zh-TW')
const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
async function boot() {
  await nextFrame()
  await nextFrame()
  const canvas = document.querySelector('canvas')!
  const camera = new PerspectiveCamera(48, 1, 0.025, 125)
  let wide = false
  function fit() {
    camera.fov = wide ? 92 : innerWidth < innerHeight ? 76 : 48
    camera.updateProjectionMatrix()
  }
  fit()

  const display = renderer(canvas, camera)
  let dirty = false
  let viewportWidth = 0,
    viewportHeight = 0
  function resize() {
    const style = document.documentElement.style,
      v = window.visualViewport
    const w = v?.width || innerWidth,
      h = v?.height || innerHeight
    if (viewportWidth === w && viewportHeight === h) return
    viewportWidth = w
    viewportHeight = h
    dirty = true
    style.setProperty('--app-w', w + 'px')
    style.setProperty('--app-h', h + 'px')
    fit()
    display.resize()
  }
  resize()
  window.addEventListener('resize', resize)
  window.visualViewport?.addEventListener('resize', resize)
  window.visualViewport?.addEventListener('scroll', resize)
  tracker.finish('init')
  loading.paint()
  await nextFrame()
  const game = new ShiftGame(camera, canvas, (w) => display.draw(w.scene), saved)
  tracker.finish('scene')
  loading.paint()
  await nextFrame()
  display.prepare(game.world.scene)
  tracker.finish('materials')
  loading.paint()
  await nextFrame()
  tracker.fallback = !(await display.compile(game.world.scene))
  window.addEventListener('pointerdown', game.audio.arm)
  window.addEventListener('keydown', game.audio.arm)
  let quality = ''
  game.subscribe(() => {
    wide = game.node === 'container_rear'
    fit()
    if (quality !== game.state.quality) {
      quality = game.state.quality
      display.quality(profiles[game.state.quality])
      dirty = true
    }
    // Mounting a truck restores the chosen preset, so hand the adapted values back to the world.
    game.world.quality(display.profile)
  })
  const ui = hud(game)
  game.frame(0)
  if (!display.available) throw Error('WebGL context lost')
  tracker.finish('shader')
  loading.paint()
  await nextFrame()
  tracker.firstFrame = true
  tracker.finish('restore')
  loading.paint()
  function view<T, R>(fn: (id: T) => R) {
    return (id: T) => {
      loading.dismiss()
      ui.close()
      const result = fn(id)
      ui.update()
      return result
    }
  }
  const debug = {
    getLoadingState: loading.state,
    setLoadingPreview: loading.preview,
    dismissLoading: loading.dismiss,
    getTutorialState: () => ({
      ...game.tutorial.state,
      active: !!game.state.tutorial && !game.preview && game.tutorial.state.active,
    }),
    setTutorialStep: (idx: number) => {
      game.tutorial.setStep(idx)
      ui.update()
    },
    restartTutorial: ui.restart,
    skipTutorial: ui.skip,
    getAudioStats: () => game.audio.stats,
    setAudioSettings: ui.audioSettings,
    getPhotoAlbum: () => game.album(),
    openPhotoAlbum: ui.album,
    openSettings: ui.settings,
    openScoreCard: ui.card,
    exportScoreCardDataUrl: () => scoreCard(game.shift, game.state),
    loadSeed: game.loadSeed.bind(game),
    setEvidenceView: view(game.setEvidenceView.bind(game)),
    setFixedView: view(game.setFixedView.bind(game)),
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
    setLightingPreset: (preset: LightingPreset) => {
      game.world.setLightingPreset(preset)
      game.frame(0)
      return game.world.lightingPreset
    },
    getLightingPreset: () => game.world.lightingPreset,
    getDustStats: () => game.world.dust.stats(),
    triggerDust: (source: 'door' | 'forklift' = 'door') => {
      const { dust } = game.world
      if (source === 'forklift') dust.triggerForkliftBurst()
      else dust.triggerDoorBurst()
      game.frame(0)
      return dust.stats()
    },
    performAction: game.performAction.bind(game),
    stepSim: game.stepSim.bind(game),
    triggerCapture: game.triggerCapture.bind(game),
    signPod: game.signPod.bind(game),
    resetGame: game.resetGame.bind(game),
    setPreset: view(game.setPreset.bind(game)),
    navigate: game.navigate.bind(game),
    v04: {
      getState: () => structuredClone({
        physicsMode: game.v04.physicsMode,
        heldCartonId: game.v04.heldCartonId,
        targetedCartonId: game.v04.targetedCartonId,
        preview: game.v04.preview,
        safetyStopActive: game.v04.safetyStopActive,
        exteriorInspectedBeforeOpening: game.v04.exteriorInspectedBeforeOpening,
        lastShot: game.v04.lastShot,
        settlement: game.v04.settlement,
        log: game.v04.log,
        truck: game.v04.truck,
      }),
      initPhysics: (fail?: boolean) => game.initV04Physics(fail),
      visibleCartons: () => game.world.v04Cartons.visibleCartons(),
      grabCarton: (id: string) => { const r = game.v04.grabCarton(id); game.persistProgress(); game.frame(0.016); ui.update(); return r },
      placeCarton: () => { const r = game.v04.placeCarton(); game.persistProgress(); game.frame(0.016); ui.update(); return r },
      markCarton: (id: string, mark?: 'suspected_wet' | 'suspected_crushed' | 'needs_check') => { game.v04.markCarton(id, mark); game.frame(0); ui.update() },
      confirmSafetyStop: () => { game.v04.confirmSafetyStop(); ui.update() },
      openEir: () => ui.openEir(),
      openSettlement: () => ui.debrief(),
      setCamera: (pos: [number, number, number], target: [number, number, number]) => {
        game.view.move([pos, target], true)
        game.frame(0.016)
        ui.update()
      },
      addNotation: (n: Parameters<typeof game.v04.addNotation>[0]) => { game.v04.addNotation(n); ui.update() },
      confirmDriver: (o: Parameters<typeof game.v04.confirmDriver>[0], d?: Parameters<typeof game.v04.confirmDriver>[1]) => { game.v04.confirmDriver(o, d); ui.update() },
      submitLinkAssessment: (j: Parameters<typeof game.v04.submitLinkAssessment>[0], ids: string[]) => { game.v04.submitLinkAssessment(j, ids); ui.update() },
      settle: (pod: Parameters<typeof game.v04.settle>[1]) => { const r = game.v04.settle(game.state.tally, pod); game.frame(0); ui.update(); return r },
      checkRelease: () => game.v04.checkRelease(),
    },
  }
  window.__dockDebug = debug
  let last = performance.now()
  function loop(now: number) {
    if ((!game.paused && !game.preview && !loading.visible) || !display.available || dirty) {
      if (!game.paused && !game.preview && !loading.visible) {
        const adapted = display.recordFrame(now - last)
        if (adapted) game.world.quality(adapted)
      }
      game.frame((now - last) / 1000)
      dirty = false
    }
    ui.update()
    const m = game.world.motion,
      { x, z } = camera.position
    game.audio.update(game.life.phase, game.life.elapsed, game.paused || !!game.preview || game.shift.ended, {
      x,
      z,
      wet: !game.moving && game.state.pallets.some((p) => p.wet),
      impacts: m.impacts,
      fork: m.active === 'unload' ? m.phase : -1,
    })
    last = now
    requestAnimationFrame(loop)
  }
  document.addEventListener('visibilitychange', () => {
    last = performance.now()
    if (document.hidden) game.persistProgress()
  })
  window.addEventListener('pagehide', () => game.persistProgress())
  dirty = false
  loop(last)
  return debug
}
declare global {
  interface Window {
    __dockDebug: Awaited<ReturnType<typeof boot>>
  }
}
void boot().catch((error) => {
  tracker.error = String(error)
  loading.paint()
})
