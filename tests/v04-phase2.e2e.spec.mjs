import { test, expect } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'

const SHOTS_DIR = path.resolve('v04-p2-verify/shots')
fs.mkdirSync(SHOTS_DIR, { recursive: true })

for (const cfg of [
  { name: 'iphone', viewport: { width: 844, height: 390 }, suffix: 'iphone-844x390' },
  { name: 'desktop', viewport: { width: 1440, height: 900 }, suffix: 'desktop-1440x900' },
]) {
  test.describe(`v0.4 Phase 2 (${cfg.name})`, () => {
    test.use({ viewport: cfg.viewport, hasTouch: cfg.name === 'iphone' })

    test('full truck inspect, wide/close judge, carry, HOLD, EIR 3-col, refusal, settlement and FPS', async ({ page }) => {
      await page.goto('/?seed=77')
      await page.waitForFunction(() => Boolean(window.__dockDebug?.v04))
      await page.evaluate(async () => {
        window.__dockDebug.dismissLoading()
        window.__dockDebug.setLanguage('zh-TW')
        window.__dockDebug.loadSeed(77)
        await window.__dockDebug.v04.initPhysics(false)
      })

      // Verify Rapier WASM initialized cleanly
      const initState = await page.evaluate(() => window.__dockDebug.v04.getState())
      expect(initState.physicsMode).toBe('rapier')
      expect(initState.log.cartons.length).toBeGreaterThanOrEqual(16)
      expect(initState.log.cartons.length).toBeLessThanOrEqual(32)

      // Warm up 5 frames then measure emulated FPS over 20 frames
      const fps = await page.evaluate(() => new Promise((resolve) => {
        let frames = 0
        let start = 0
        function tick(now) {
          frames++
          if (frames === 5) start = now
          if (frames >= 25) {
            resolve(Math.round((20 * 1000) / Math.max(1, now - start)))
            return
          }
          requestAnimationFrame(tick)
        }
        requestAnimationFrame(tick)
      }))
      console.log(`[v04-p2 FPS] ${cfg.suffix}: ${fps} FPS`)

      // Step 1: Pre-door exterior inspection & photo
      await page.evaluate(() => {
        window.__dockDebug.performAction('inspect')
        window.__dockDebug.triggerCapture()
        window.__dockDebug.v04.confirmSafetyStop()
        for (const a of ['cut', 'unlock', 'open']) {
          window.__dockDebug.performAction(a)
          window.__dockDebug.stepSim(5)
        }
      })

      // Pick a top-stack carton that is hand-carryable (from the end of the stack so nothing rests on it)
      const targetCarton = await page.evaluate(() => {
        const s = window.__dockDebug.v04.getState()
        const rev = [...s.log.cartons].reverse()
        const c = rev.find((x) => x.appearance !== 'normal' && x.handCarryAllowed) ?? rev.find((x) => x.handCarryAllowed) ?? rev[0]
        return c.cartonId
      })

      // Step 2: Aim at cartons at wide distance (~2.2m) and close distance (~0.9m) -> Shot 02 (wide/close shot judging)
      await page.evaluate((cid) => {
        window.__dockDebug.v04.setCamera([0.2, 1.45, 6.0], [1.55, 0.25, 3.2])
        window.__dockDebug.triggerCapture()
        window.__dockDebug.v04.setCamera([1.55, 0.85, 4.05], [1.55, 0.22, 3.2])
        window.__dockDebug.triggerCapture()
        window.__dockDebug.v04.markCarton(cid, 'suspected_wet')
      }, targetCarton)

      await page.waitForTimeout(150)
      await page.screenshot({ path: path.join(SHOTS_DIR, `02-shot-judge-${cfg.suffix}.png`) })

      const afterShots = await page.evaluate(() => window.__dockDebug.v04.getState())
      expect(afterShots.log.evidence.length).toBeGreaterThanOrEqual(3)
      expect(afterShots.exteriorInspectedBeforeOpening).toBe(true)

      // Step 3: Grab carton, carry into HOLD zone -> Shot 01 (carrying carton + placement preview + carry bar)
      const grabRes = await page.evaluate((cid) => {
        window.__dockDebug.v04.setCamera([2.8, 1.55, 4.1], [4.0, 0.35, 4.1])
        const r = window.__dockDebug.v04.grabCarton(cid)
        for (let i = 0; i < 40; i++) window.__dockDebug.v04.setCamera([3.1, 1.55, 4.1], [4.2, 0.35, 4.1])
        return r
      }, targetCarton)
      expect(grabRes.ok).toBe(true)
      await page.waitForTimeout(150)
      await page.screenshot({ path: path.join(SHOTS_DIR, `01-carry-${cfg.suffix}.png`) })

      const persistedMidCarry = await page.evaluate(() => {
        const s = window.__dockDebug.v04.getState()
        return { held: s.heldCartonId, preview: s.preview }
      })
      expect(persistedMidCarry.held).toBe(targetCarton)
      expect(persistedMidCarry.preview?.valid).toBe(true)

      // Step 4: Place carton stably inside HOLD zone -> Shot 03 (HOLD area)
      const placeRes = await page.evaluate(() => window.__dockDebug.v04.placeCarton())
      expect(placeRes.ok).toBe(true)
      expect(placeRes.inHold).toBe(true)

      await page.evaluate(() => {
        window.__dockDebug.v04.setCamera([1.4, 1.85, 6.3], [3.9, 0.3, 4.1])
      })
      await page.waitForTimeout(150)
      await page.screenshot({ path: path.join(SHOTS_DIR, `03-hold-area-${cfg.suffix}.png`) })

      // Step 5: Open EIR 3-column workbench, add notation + causal link -> Shot 04 (EIR 3 columns)
      await page.evaluate(() => {
        const s = window.__dockDebug.v04.getState()
        const photoIds = s.log.evidence.map((e) => e.photoId)
        const dmg = s.log.containerDamages[0]
        window.__dockDebug.v04.addNotation({
          location: 'left_side',
          zone: 'middle',
          heightBand: 'middle',
          damageType: 'dent_or_impact',
          observation: '左側板中段可見凹陷撞損，已附本車實拍照片。',
          containerDamageId: dmg?.containerDamageId ?? null,
          photoIds,
        })
        window.__dockDebug.v04.submitLinkAssessment('possibly_related', photoIds)
        window.__dockDebug.v04.openEir()
      })
      await page.waitForTimeout(150)
      await page.screenshot({ path: path.join(SHOTS_DIR, `04-eir-columns-${cfg.suffix}.png`) })

      // Step 6: Record driver refusal with reason + supervisor notify + substitute evidence -> Shot 05 (driver refusal)
      await page.evaluate(() => {
        const s = window.__dockDebug.v04.getState()
        const photoIds = s.log.evidence.map((e) => e.photoId)
        window.__dockDebug.v04.confirmDriver('refused', {
          reason: '司機對左側板撞損時間點有異議而拒簽',
          supervisorNotified: true,
          substituteEvidenceIds: photoIds,
        })
        window.__dockDebug.v04.openEir()
      })
      await page.waitForTimeout(150)
      await page.screenshot({ path: path.join(SHOTS_DIR, `05-driver-refusal-${cfg.suffix}.png`) })

      // Step 7: Settle v0.4 100-point score & open settlement modal -> Shot 06 (settlement)
      const settlement = await page.evaluate(() => {
        const r = window.__dockDebug.v04.settle({ type: 'qualified', record: { exceptions: [] } })
        window.__dockDebug.v04.openSettlement()
        return r
      })
      expect(settlement.scoringVersion).toBe('v0.4')
      expect(settlement.score).toBeGreaterThanOrEqual(0)
      expect(settlement.score).toBeLessThanOrEqual(100)
      expect(settlement.debriefCards.some((c) => c.id === 'spatial_disclaimer')).toBe(true)

      await page.waitForTimeout(150)
      await page.screenshot({ path: path.join(SHOTS_DIR, `06-settlement-${cfg.suffix}.png`) })

      // Verify no forbidden placeholders or dashes in rendered DOM text
      const bodyText = await page.evaluate(() => document.body.innerText)
      expect(bodyText).not.toContain('待補')
      expect(bodyText).not.toMatch(/[\u2013\u2014]/)
    })
  })
}
