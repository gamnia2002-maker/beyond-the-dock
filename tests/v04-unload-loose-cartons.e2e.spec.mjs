import { test, expect } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'

const SHOTS_DIR = path.resolve('v04-p3-verify/shots')
fs.mkdirSync(SHOTS_DIR, { recursive: true })

const HOLD = { minX: 2.3, maxX: 5.5, minZ: 2.6, maxZ: 5.8 }
const inHold = (c) => c.x > HOLD.minX && c.x < HOLD.maxX && c.z > HOLD.minZ && c.z < HOLD.maxZ

async function snapshot(page) {
  return page.evaluate(() => {
    const d = window.__dockDebug
    const s = d.getState()
    const v = d.v04.getState()
    return {
      visible: d.v04.visibleCartons(),
      held: v.heldCartonId,
      states: Object.fromEntries(v.log.cartons.map((c) => [c.cartonId, c.current.state])),
      pallets: s.pallets.map((p) => ({ id: p.id, unloaded: p.unloaded })),
      index: d.getShiftState().index,
      logTruck: v.log.truckIndex,
      header: document.querySelector('header')?.innerText.split('\n')[0] ?? '',
    }
  })
}

function assertNoLooseCartons(snap, movedId) {
  // Every visible interactive carton must be the one the player moved by hand, and it must be in HOLD.
  const loose = snap.visible.filter((c) => c.cartonId !== movedId || !inHold(c))
  expect(loose).toEqual([])
  expect(snap.visible.map((c) => c.cartonId)).toEqual([movedId])
  expect(snap.held).toBeNull()
  expect(snap.states[movedId]).toBe('isolated')
  for (const [id, state] of Object.entries(snap.states)) {
    if (id !== movedId) expect(state).toBe('on_pallet')
  }
  expect(snap.pallets).toHaveLength(12)
  expect(snap.pallets.every((p) => p.unloaded)).toBe(true)
  expect(snap.index).toBe(1)
  expect(snap.logTruck).toBe(snap.index)
  expect(snap.header).toContain('車次 001')
}

for (const cfg of [
  { name: 'iphone', viewport: { width: 844, height: 390 }, suffix: 'iphone-844x390' },
  { name: 'desktop', viewport: { width: 1440, height: 900 }, suffix: 'desktop-1440x900' },
]) {
  test.describe('v0.4 unload keeps cartons on their pallets (' + cfg.name + ')', () => {
    test.use({ viewport: cfg.viewport, hasTouch: cfg.name === 'iphone' })

    test('full unload leaves no loose cartons, and a reload restores the same state', async ({ page }) => {
      await page.goto('/')
      await page.evaluate(() => { localStorage.clear(); sessionStorage.clear() })
      await page.reload()
      await page.waitForFunction(() => Boolean(window.__dockDebug?.v04?.visibleCartons))
      await page.evaluate(async () => {
        const d = window.__dockDebug
        d.dismissLoading()
        d.setLanguage('zh-TW')
        d.skipTutorial()
        await d.v04.initPhysics(false)
      })
      await page.waitForTimeout(300)
      expect((await snapshot(page)).visible).toEqual([])

      await page.evaluate(() => {
        const d = window.__dockDebug
        d.performAction('inspect')
        d.v04.confirmSafetyStop()
        for (const a of ['cut', 'unlock', 'open']) {
          d.performAction(a)
          d.stepSim(5)
        }
        d.performAction('unload')
        d.stepSim(80)
      })
      await page.waitForTimeout(500)
      const unloaded = await snapshot(page)
      expect(unloaded.pallets.every((p) => p.unloaded)).toBe(true)
      expect(unloaded.visible).toEqual([])

      // Aim at the unloaded pallet in slot P04 and take one carton off it by hand.
      await page.evaluate(() => window.__dockDebug.v04.setCamera([1.2, 1.5, 4.65], [3.0, 0.8, 4.65]))
      await page.waitForTimeout(300)
      const target = await page.evaluate(() => {
        const d = window.__dockDebug
        const id = d.v04.getState().targetedCartonId
        const rec = d.v04.getState().log.cartons.find((c) => c.cartonId === id)
        return { id, palletId: rec?.palletId, state: rec?.current.state }
      })
      expect(target.id).toBeTruthy()
      expect(target.state).toBe('on_pallet')
      expect(target.palletId).toBe('P04')

      const grabbed = await page.evaluate((id) => window.__dockDebug.v04.grabCarton(id), target.id)
      expect(grabbed.ok).toBe(true)
      await page.evaluate(() => {
        for (let i = 0; i < 40; i++) window.__dockDebug.v04.setCamera([3.1, 1.55, 4.1], [4.2, 0.35, 4.1])
      })
      await page.waitForTimeout(200)
      const placed = await page.evaluate(() => window.__dockDebug.v04.placeCarton())
      expect(placed.ok).toBe(true)
      expect(placed.inHold).toBe(true)

      await page.evaluate(() => window.__dockDebug.v04.setCamera([0.2, 2.2, 8.2], [0, 0.3, 3.6]))
      await page.waitForTimeout(400)
      assertNoLooseCartons(await snapshot(page), target.id)
      await page.screenshot({ path: path.join(SHOTS_DIR, '13-after-unload-' + cfg.suffix + '.png'), timeout: 120000 })

      await page.reload()
      await page.waitForFunction(() => Boolean(window.__dockDebug?.v04?.visibleCartons))
      await page.evaluate(async () => {
        window.__dockDebug.dismissLoading()
        await window.__dockDebug.v04.initPhysics(false)
      })
      await page.waitForTimeout(600)
      assertNoLooseCartons(await snapshot(page), target.id)
    })
  })
}
