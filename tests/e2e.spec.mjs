import { test, expect } from '@playwright/test'

for (const [name, width, height] of [
  ['desktop', 1440, 900],
  ['iphone', 390, 844],
]) {
  test.describe(name, () => {
    test.use({ viewport: { width, height }, hasTouch: width === 390, isMobile: width === 390 })
    let errors
    test.beforeEach(async ({ page }) => {
      errors = []
      page.on('console', (msg) => {
        if (msg.type() === 'error') errors.push(msg.text())
      })
      page.on('pageerror', (e) => errors.push(e.message))
      page.on('request', (req) => {
        const u = new URL(req.url())
        if (!['localhost', '127.0.0.1'].includes(u.hostname) && u.protocol !== 'data:')
          errors.push(req.url())
      })
      await page.goto('/')
      await page.waitForFunction(() => !!window.__dockDebug)
    })
    test.afterEach(async ({ page }) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
      expect(errors).toEqual([])
    })
    for (const scenario of ['G01', 'G02']) {
      test(scenario + ' inspection and signed report', async ({ page }) => {
        const click = (id) => page.locator('main [data-id="' + id + '"]').click()
        const state = () => page.evaluate(() => window.__dockDebug.getState())
        const step = (seconds) => page.evaluate((dt) => window.__dockDebug.stepSim(dt), seconds)
        await page.selectOption('#scenario', scenario)
        await click('camera')
        await click('language')
        expect((await state()).language).toBe('en')
        await click('inspect')
        await step(1)
        await click('camera')
        expect((await state()).photos.flatMap((p) => p.hits)).toContain('seal')
        await page.reload()
        await page.waitForFunction(() => !!window.__dockDebug)
        expect((await state()).photos.length).toBe(2)
        for (const q of ['low', 'high', 'medium']) {
          await page.selectOption('#quality', q)
          expect((await state()).quality).toBe(q)
          expect((await state()).photos.length).toBe(2)
        }
        for (const action of ['cut', 'unlock', 'open']) {
          await click(action)
          await step(2)
        }
        await click('camera')
        if (scenario === 'G02') {
          await click('container_rear')
          await step(1)
          await click('camera')
        }
        await click('unload')
        await step(50)
        for (let i = 1; i <= 12; i++) {
          await click('P' + String(i).padStart(2, '0'))
          if (scenario === 'G01' ? i === 1 : i >= 9 && i <= 11) await click('camera')
        }
        await click('pod')
        if (scenario === 'G02') {
          await page.locator('[value="qualified"]').check()
          await page.locator('#wet').check()
        }
        await page.locator('form button').click()
        expect((await state()).report.score).toBe(100)
        await expect(page.locator('dialog')).toContainText('Gary Chen')
      })
    }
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
        await page.screenshot({ path: info.outputPath(name + '-' + id + '.png') })
      }
    })
  })
}
