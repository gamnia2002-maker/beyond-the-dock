import { test, expect } from '@playwright/test'

for (const [name, width, height] of [
  ['desktop', 1440, 900],
  ['iphone', 844, 390],
]) {
  test.describe(name, () => {
    test.use({ viewport: { width, height }, hasTouch: width === 844, isMobile: width === 844 })
    let errors
    test.beforeEach(async ({ page }) => {
      errors = []
      page.on('console', (msg) => {
        if (msg.type() === 'error') errors.push(msg.text())
      })
      page.on('pageerror', (e) => errors.push(e.message))
      page.on('request', (req) => {
        const u = new URL(req.url())
        if (!['localhost', '127.0.0.1'].includes(u.hostname) && u.protocol !== 'data:') errors.push(req.url())
      })
      await page.goto('/')
      await page.waitForFunction(() => !!window.__dockDebug)
    })
    test.afterEach(async ({ page }) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
      expect(errors).toEqual([])
    })
    test('portrait suspends the shift and preserves progress', async ({ page }) => {
      await page.keyboard.press('c')
      const before = await page.evaluate(() => window.__dockDebug.getState())
      await page.setViewportSize({ width: 390, height: 844 })
      await expect(page.locator('#rotate')).toBeVisible()
      await expect(page.locator('#rotate')).toContainText('請將手機橫向握持')
      expect(await page.evaluate(() => window.__dockDebug.getShiftState().paused)).toBe(true)
      await page.keyboard.press('c')
      await page.setViewportSize({ width, height })
      await expect(page.locator('#rotate')).toBeHidden()
      expect(await page.evaluate(() => window.__dockDebug.getState())).toEqual(before)
    })
    test('sequential truck exchange keeps the document and renderer alive', async ({ page }) => {
      const result = await page.evaluate(() => {
        const d = window.__dockDebug
        window.sceneToken = document.querySelector('canvas')
        const seed = d.getState().incident.seed
        const first = d.triggerTruckSwap(),
          second = d.triggerTruckSwap()
        d.stepSim(7)
        const departing = d.getShiftState().phase
        d.stepSim(2)
        const arriving = d.getShiftState().phase
        d.stepSim(8)
        return {
          first,
          second,
          departing,
          arriving,
          phase: d.getShiftState().phase,
          newSeed: d.getState().incident.seed !== seed,
        }
      })
      expect(result).toEqual({
        first: true,
        second: false,
        departing: 'departing',
        arriving: 'arriving',
        phase: 'docked',
        newSeed: true,
      })
      expect(await page.evaluate(() => window.sceneToken === document.querySelector('canvas'))).toBe(true)
    })
    test('twenty swaps reuse warmed geometry and textures', async ({ page }) => {
      const stats = await page.evaluate(() => {
        const d = window.__dockDebug
        for (let i = 1; i <= 10; i++) d.setFixedView('S' + String(i).padStart(2, '0'))
        for (let i = 0; i < 100; i++) {
          d.loadSeed(i)
          if (d.getState().incident.anomalies.includes('side_perforation')) break
        }
        const first = d.getResourcePoolStats(),
          memory = d.getRendererMemory()
        for (let i = 0; i < 20; i++) d.triggerTruckSwap(true)
        return { first, last: d.getResourcePoolStats(), memory, after: d.getRendererMemory() }
      })
      expect(stats.last.palletSlots).toEqual(stats.first.palletSlots)
      expect(stats.last.trailer).toBe(stats.first.trailer)
      expect(stats.after.geometries).toBeLessThanOrEqual(stats.memory.geometries)
      expect(stats.after.textures).toBeLessThanOrEqual(stats.memory.textures)
    })
    test('signing, reload, safety confirmation and next arrival', async ({ page }) => {
      await page.evaluate(() => {
        const d = window.__dockDebug
        for (const action of ['inspect', 'cut', 'unlock', 'open', 'unload']) {
          d.performAction(action)
          d.stepSim(action === 'unload' ? 50 : 2)
        }
        for (const p of d.getState().pallets) d.performAction(p.id)
        d.performAction('pod')
        d.signPod({ type: 'clean', record: { exceptions: [] }, eir: { exceptions: [] } })
      })
      await expect(page.locator('[data-id=release]')).toBeVisible()
      await page.reload()
      await page.waitForFunction(() => !!window.__dockDebug)
      expect(await page.evaluate(() => window.__dockDebug.getShiftState().processed)).toBe(1)
      await page.locator('[data-id=release]').click()
      expect(await page.evaluate(() => window.__dockDebug.getShiftState().phase)).toBe('docked')
      await page.locator('[data-id=safe]').click()
      await page.evaluate(() => window.__dockDebug.stepSim(17))
      const state = await page.evaluate(() => window.__dockDebug.getState())
      expect(state.stage).toBe('arrival_exterior')
      expect(state.photos).toEqual([])
      await page.keyboard.press('Tab')
      await page.locator('[data-id=prior]').click()
      await expect(page.locator('dialog')).toContainText('上一車紀錄')
    })
    test('ten landscape views', async ({ page }, info) => {
      for (let i = 1; i <= 10; i++) {
        const id = 'S' + String(i).padStart(2, '0')
        const meta = await page.evaluate((id) => window.__dockDebug.setFixedView(id), id)
        expect(meta.id).toBe(id)
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
        if (i === 10) await expect(page.locator('dialog')).toContainText('放行並迎接下一車')
        await page.screenshot({ path: info.outputPath(name + '-' + id + '.png') })
      }
    })
    test('additional deterministic evidence fixtures', async ({ page }, info) => {
      for (const type of ['seal_mismatch', 'shortage', 'side_perforation']) {
        const incident = await page.evaluate((type) => window.__dockDebug.setEvidenceView(type), type)
        expect(incident.anomalies).toEqual([type])
        await page.screenshot({ path: info.outputPath(name + '-' + type + '.png') })
      }
    })
    test('six fixed views', async ({ page }, info) => {
      for (const id of ['S01', 'S02', 'S03', 'S04', 'S05', 'S06']) {
        const result = await page.evaluate((id) => {
          const meta = window.__dockDebug.setPreset(id)
          const sample = document.createElement('canvas')
          sample.width = 64
          sample.height = 48
          const ctx = sample.getContext('2d')
          ctx.drawImage(document.querySelector('canvas'), 0, 0, 64, 48)
          const pixels = ctx.getImageData(0, 0, 64, 48)
          return { meta, colors: new Set(new Uint32Array(pixels.data.buffer)).size }
        }, id)
        expect(result.meta.preset).toBe(id)
        expect(result.colors).toBeGreaterThan(24)
        await page.screenshot({ path: info.outputPath(name + '-legacy-' + id + '.png') })
      }
    })
  })
}
