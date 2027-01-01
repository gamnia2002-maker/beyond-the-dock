import { test, expect } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'

const SHOTS_DIR = path.resolve('v04-p3-verify/shots')
fs.mkdirSync(SHOTS_DIR, { recursive: true })

async function screenshotStats(page, file) {
  const data = fs.readFileSync(file).toString('base64')
  return page.evaluate(async (data) => {
    const img = new Image()
    img.src = 'data:image/png;base64,' + data
    await img.decode()
    const c = document.createElement('canvas')
    c.width = img.width
    c.height = img.height
    const ctx = c.getContext('2d')
    ctx.drawImage(img, 0, 0)
    const { data: px } = ctx.getImageData(0, 0, c.width, c.height)
    let red = 0, streaks = 0, total = 0
    for (let y = 0; y < c.height; y++) {
      for (let x = 0; x < c.width; x++) {
        const i = (y * c.width + x) * 4
        const r = px[i], g = px[i + 1], b = px[i + 2]
        const lum = (r + g + b) / 3
        total += r * 0.2126 + g * 0.7152 + b * 0.0722
        const fx = x / c.width, fy = y / c.height
        if (fy >= 0.15 && fy < 0.40 && ((fx >= 0.14 && fx < 0.43) || (fx >= 0.64 && fx < 0.96)) && x >= 2 && x < c.width - 2) {
          if (r > g + 6 && r > b + 6 && r > 28) red++
          const left = (px[i - 8] + px[i - 7] + px[i - 6]) / 3
          const right = (px[i + 8] + px[i + 7] + px[i + 6]) / 3
          if (lum - (left + right) / 2 > 18) streaks++
        }
      }
    }
    return { red, streaks, mean: total / (c.width * c.height) }
  }, data)
}

for (const cfg of [
  { name: 'iphone', viewport: { width: 844, height: 390 }, suffix: 'iphone-844x390' },
  { name: 'desktop', viewport: { width: 1440, height: 900 }, suffix: 'desktop-1440x900' },
]) {
  test.describe(`v0.4 Phase 3 (${cfg.name})`, () => {
    test.use({ viewport: cfg.viewport, hasTouch: cfg.name === 'iphone' })

    test('factory dock, baked lighting, dust, EIR map live edit, night variant and 12 shots', async ({ page }) => {
      if (cfg.name === 'desktop') test.setTimeout(600000) // 12 full-size captures under SwiftShader
      await page.goto('/?seed=77')
      await page.waitForFunction(() => Boolean(window.__dockDebug?.v04))

      // 01: Loading screen
      await page.evaluate(() => {
        window.__dockDebug.setLoadingPreview({ progress: 55, elapsedMs: 600, language: 'zh-TW' })
      })
      await page.waitForTimeout(120)
      await page.screenshot({ path: path.join(SHOTS_DIR, `01-loading-${cfg.suffix}.png`) })

      await page.evaluate(async () => {
        window.__dockDebug.dismissLoading()
        window.__dockDebug.setLanguage('zh-TW')
        window.__dockDebug.loadSeed(77)
        await window.__dockDebug.v04.initPhysics(false)
        window.__dockDebug.setLightingPreset('day')
      })

      // Measure emulated FPS over 16 frames
      const fps = await page.evaluate(() => new Promise((resolve) => {
        let frames = 0
        let start = 0
        function tick(now) {
          frames++
          if (frames === 4) start = now
          if (frames >= 20) {
            resolve(Math.round((16 * 1000) / Math.max(1, now - start)))
            return
          }
          requestAnimationFrame(tick)
        }
        requestAnimationFrame(tick)
      }))
      console.log(`[v04-p3 FPS] ${cfg.suffix}: ${fps} FPS`)

      // 02: Factory dock panorama (epoxy floor, steel hall, signage, walkways, cleanroom buffer)
      await page.evaluate(() => {
        window.__dockDebug.v04.setCamera([-5.4, 2.35, 9.6], [1.2, 1.35, 1.2])
      })
      await page.waitForTimeout(150)
      await page.screenshot({ path: path.join(SHOTS_DIR, `02-factory-panorama-${cfg.suffix}.png`) })

      // 04: Roller shutter door + steel dock leveler + dock bumpers + bollards
      await page.evaluate(() => {
        window.__dockDebug.v04.setCamera([2.7, 1.75, 4.6], [0, 1.45, 0.0])
      })
      await page.waitForTimeout(150)
      await page.screenshot({ path: path.join(SHOTS_DIR, `04-roller-door-leveler-${cfg.suffix}.png`) })

      // 05: Walk-around exterior inspection
      await page.evaluate(() => {
        window.__dockDebug.performAction('inspect')
        window.__dockDebug.triggerCapture()
        window.__dockDebug.v04.setCamera([5.6, 1.9, -4.2], [0, 1.4, -6.5])
      })
      await page.waitForTimeout(150)
      await page.screenshot({ path: path.join(SHOTS_DIR, `05-exterior-inspection-${cfg.suffix}.png`) })

      // 06: Door opening with dust burst + light beams
      await page.evaluate(() => {
        window.__dockDebug.v04.confirmSafetyStop()
        for (const a of ['cut', 'unlock', 'open']) {
          window.__dockDebug.performAction(a)
          window.__dockDebug.stepSim(5)
        }
        window.__dockDebug.triggerDust('door')
        window.__dockDebug.triggerDust('forklift')
        window.__dockDebug.v04.setCamera([0.85, 1.65, 3.3], [0, 1.35, -3.5])
      })
      const dustStats = await page.evaluate(() => window.__dockDebug.getDustStats())
      expect(dustStats.doorBursts).toBeGreaterThanOrEqual(1)
      expect(dustStats.forkliftBursts).toBeGreaterThanOrEqual(1)
      expect(dustStats.activeCount).toBeLessThanOrEqual(dustStats.poolSize)
      await page.waitForTimeout(150)
      await page.screenshot({ path: path.join(SHOTS_DIR, `06-door-open-dust-beams-${cfg.suffix}.png`) })

      // 07: In-container anomaly
      await page.evaluate(() => {
        window.__dockDebug.v04.setCamera([0.15, 1.55, -2.2], [-0.45, 0.85, -8.2])
        window.__dockDebug.performAction('flashlight')
      })
      await page.waitForTimeout(150)
      await page.screenshot({ path: path.join(SHOTS_DIR, `07-in-container-anomaly-${cfg.suffix}.png`) })
      if (cfg.name === 'desktop') {
        const walls = await screenshotStats(page, path.join(SHOTS_DIR, '07-in-container-anomaly-' + cfg.suffix + '.png'))
        expect(walls.red).toBeLessThan(100)
        expect(walls.streaks).toBeLessThan(400)
      }

      // 08: Carrying a carton
      const targetCarton = await page.evaluate(() => {
        const s = window.__dockDebug.v04.getState()
        const rev = [...s.log.cartons].reverse()
        return (rev.find((x) => x.appearance !== 'normal' && x.handCarryAllowed) ?? rev.find((x) => x.handCarryAllowed) ?? rev[0]).cartonId
      })
      const grabRes = await page.evaluate((cid) => {
        window.__dockDebug.v04.setCamera([2.8, 1.55, 4.1], [4.0, 0.35, 4.1])
        const r = window.__dockDebug.v04.grabCarton(cid)
        for (let i = 0; i < 40; i++) window.__dockDebug.v04.setCamera([3.1, 1.55, 4.1], [4.2, 0.35, 4.1])
        return r
      }, targetCarton)
      expect(grabRes.ok).toBe(true)
      await page.waitForTimeout(150)
      await page.screenshot({ path: path.join(SHOTS_DIR, `08-carry-carton-${cfg.suffix}.png`) })

      // 09: HOLD area with isolated carton
      const placeRes = await page.evaluate(() => window.__dockDebug.v04.placeCarton())
      expect(placeRes.ok).toBe(true)
      expect(placeRes.inHold).toBe(true)
      await page.evaluate(() => {
        window.__dockDebug.v04.setCamera([1.3, 1.9, 6.4], [3.9, 0.3, 4.1])
      })
      await page.waitForTimeout(150)
      await page.screenshot({ path: path.join(SHOTS_DIR, `09-hold-area-${cfg.suffix}.png`) })

      // 10: EIR workbench + test live container map location click update!
      await page.evaluate(() => {
        const s = window.__dockDebug.v04.getState()
        const photoIds = s.log.evidence.map((e) => e.photoId)
        window.__dockDebug.v04.addNotation({
          location: 'left_side',
          zone: 'middle',
          heightBand: 'middle',
          damageType: 'dent_or_impact',
          observation: '左側板中段可見凹陷撞損，已附實拍照片。',
          containerDamageId: s.log.containerDamages[0]?.containerDamageId ?? null,
          photoIds,
        })
        window.__dockDebug.v04.openEir()
      })
      await page.waitForTimeout(120)
      // On iPhone, switch to diagram tab first, then click 'right_side' face to verify live update!
      if (cfg.name === 'iphone') {
        await page.click('[data-col="diagram"]')
      }
      await page.click('[data-face="right_side"]')
      const updatedLoc = await page.evaluate(() => window.__dockDebug.v04.getState().log.eir.notations[0]?.location)
      expect(updatedLoc).toBe('right_side')
      await page.waitForTimeout(120)
      await page.screenshot({ path: path.join(SHOTS_DIR, `10-eir-workbench-${cfg.suffix}.png`) })

      // Close EIR modal cleanly, then capture 12: Night lighting variant unobstructed!
      await page.click('dialog [data-id="close"]')
      await page.evaluate(() => {
        window.__dockDebug.setLightingPreset('night')
        window.__dockDebug.v04.setCamera([-5.4, 2.35, 9.6], [1.2, 1.35, 1.2])
      })
      expect(await page.evaluate(() => window.__dockDebug.getLightingPreset())).toBe('night')
      await page.waitForTimeout(150)
      await page.screenshot({ path: path.join(SHOTS_DIR, `12-night-lighting-${cfg.suffix}.png`) })
      const dayStats = await screenshotStats(page, path.join(SHOTS_DIR, '02-factory-panorama-' + cfg.suffix + '.png'))
      const nightStats = await screenshotStats(page, path.join(SHOTS_DIR, '12-night-lighting-' + cfg.suffix + '.png'))
      expect(nightStats.mean).toBeLessThan(dayStats.mean * 0.55)

      // 03: Truck reversing into position (daylight)
      await page.evaluate(() => {
        window.__dockDebug.setLightingPreset('day')
        window.__dockDebug.triggerTruckSwap(false)
        window.__dockDebug.stepSim(10.5)
        window.__dockDebug.v04.setCamera([4.8, 2.1, -6.5], [0, 1.6, -12.0])
      })
      await page.waitForTimeout(150)
      await page.screenshot({ path: path.join(SHOTS_DIR, `03-truck-reversing-${cfg.suffix}.png`) })

      // 11: Settlement (captured last so summary modal stays clean)
      await page.evaluate(() => {
        window.__dockDebug.v04.settle({ type: 'qualified', record: { exceptions: [] } })
        window.__dockDebug.v04.openSettlement()
      })
      await page.waitForTimeout(150)
      await page.screenshot({ path: path.join(SHOTS_DIR, `11-settlement-${cfg.suffix}.png`) })


      // Verify no forbidden placeholders or dashes in rendered DOM
      const bodyText = await page.evaluate(() => document.body.innerText)
      expect(bodyText).not.toContain('待補')
      expect(bodyText).not.toMatch(/[\u2013\u2014]/)
    })
  })
}
