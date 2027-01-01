import { test, expect } from '@playwright/test'

test('fresh opening has no floor cartons, and the next truck does not keep the previous cartons', async ({ page }) => {
  await page.goto('/?seed=77')
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear() })
  await page.reload()
  await page.waitForFunction(() => Boolean(window.__dockDebug?.v04?.visibleCartons))
  await page.evaluate(async () => {
    const d = window.__dockDebug
    d.dismissLoading()
    d.setLanguage('zh-TW')
    d.loadSeed(77)
    await d.v04.initPhysics(false)
  })
  await page.waitForTimeout(300)
  const opening = await page.evaluate(() => window.__dockDebug.v04.visibleCartons())
  expect(opening).toEqual([])

  const before = await page.evaluate(() => {
    const s = window.__dockDebug.v04.getState()
    const ids = s.log.cartons.filter((c) => c.handCarryAllowed).map((c) => c.cartonId)
    const id = ids[ids.length - 1]
    const index = window.__dockDebug.getShiftState().index
    const grabbed = window.__dockDebug.v04.grabCarton(id)
    return { id, index, grabbed, visible: window.__dockDebug.v04.visibleCartons().map((c) => c.cartonId) }
  })
  expect(before.grabbed.ok).toBe(true)
  expect(before.visible).toContain(before.id)

  await page.evaluate(() => {
    window.__dockDebug.triggerTruckSwap(true)
    for (let i = 0; i < 40; i++) window.__dockDebug.stepSim(1)
  })
  await page.waitForFunction((index) => window.__dockDebug.getShiftState().index === index + 1, before.index, { timeout: 20000 })
  await page.evaluate(async () => { await window.__dockDebug.v04.initPhysics(false) })
  await page.waitForTimeout(400)
  const next = await page.evaluate(() => ({
    index: window.__dockDebug.getShiftState().index,
    visible: window.__dockDebug.v04.visibleCartons(),
    keys: window.__dockDebug.v04.getState().log.cartons.map((c) => c.cartonKey),
    held: window.__dockDebug.v04.getState().heldCartonId,
    states: window.__dockDebug.v04.getState().log.cartons.map((c) => c.current.state),
  }))
  expect(next.index).toBe(before.index + 1)
  expect(next.visible).toEqual([])
  expect(next.held).toBeNull()
  expect(next.states.every((state) => state === 'on_pallet')).toBe(true)
})
