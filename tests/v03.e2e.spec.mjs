import { test, expect } from '@playwright/test'
import { writeFileSync, mkdirSync } from 'node:fs'
const shots = 'v03-verify/shots'
mkdirSync(shots, { recursive: true })
const ready = async (page) => {
  await page.goto('/')
  await page.waitForFunction(() => !!window.__dockDebug)
  await expect(page.locator('#loading')).toBeHidden({ timeout: 60000 })
}
const debug = (page, name, arg) => page.evaluate(([name, arg]) => window.__dockDebug[name](arg), [name, arg])
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.progress = []
    new MutationObserver(() => {
      const bar = document.querySelector('#loading [role=progressbar]')
      if (!bar) return
      const value = Number(bar.getAttribute('aria-valuenow'))
      if (value !== window.progress.at(-1)) window.progress.push(value)
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ['aria-valuenow'] })
    const contexts = new Set(),
      create = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      const ctx = create.call(this, type, ...args)
      if (type.startsWith('webgl') && ctx) contexts.add(ctx)
      window.glCount = contexts.size
      return ctx
    }
  })
  page.on('request', (r) => {
    const u = new URL(r.url())
    expect(['localhost', '127.0.0.1'].includes(u.hostname) || ['blob:', 'data:'].includes(u.protocol)).toBe(
      true,
    )
    expect(r.method()).toBe('GET')
  })
  page.on('pageerror', (error) => {
    throw error
  })
})
for (const [tag, width, height] of [
  ['iphone', 844, 390],
  ['desktop', 1440, 900],
]) {
  test.describe(tag, () => {
    test.use({ viewport: { width, height }, isMobile: tag === 'iphone', hasTouch: tag === 'iphone' })
    test('loading, tutorial, settings, evidence and local report', async ({ page }) => {
      const shot = async (id) => {
        await page.screenshot({
          path: shots + '/' + id + '-' + tag + '.png',
          animations: 'disabled',
          timeout: 90000,
        })
      }
      await ready(page)
      expect(await debug(page, 'getLoadingState')).toMatchObject({
        ready: true,
        progress: 100,
        firstFrame: true,
        canDismiss: true,
      })
      expect(await page.evaluate(() => window.progress)).toEqual([0, 10, 40, 65, 90, 100])
      expect(await page.evaluate(() => window.glCount)).toBe(1)
      expect(await debug(page, 'getAudioStats')).toMatchObject({ armed: false, createdCount: 0 })
      for (const [id, progress] of [
        ['S01', 35],
        ['S02', 100],
      ]) {
        await debug(page, 'setLoadingPreview', { progress })
        await expect(page.locator('#loading b')).toHaveText(progress + '%')
        await shot(id)
      }
      if (tag === 'desktop') {
        await debug(page, 'setLoadingPreview', { progress: 65, elapsedMs: 10000 })
        await expect(page.locator('.recovery')).toContainText('場景準備時間較長')
        await expect(page.locator('.recovery button').first()).toBeHidden()
        await debug(page, 'setLoadingPreview', { progress: 65, elapsedMs: 30000 })
        await expect(page.locator('.recovery button').first()).toBeVisible()
        await debug(page, 'setLoadingPreview', { progress: 65, elapsedMs: 61000, language: 'en' })
        await expect(page.locator('#loading')).toContainText('timed out')
        await expect(page.getByText('Reload', { exact: true })).toBeVisible()
        await shot('timeout')
        await page.getByText('Keep waiting').click()
        await expect(page.locator('.recovery')).toBeHidden()
      }
      await debug(page, 'dismissLoading')
      expect((await debug(page, 'getState')).incident.anomalies).toEqual(['water_wet'])
      await expect(page.locator('#stick.spot')).toBeVisible()
      await shot('S03')
      await debug(page, 'navigate', 'seal_closeup')
      await debug(page, 'stepSim', 1)
      await debug(page, 'performAction', 'inspect')
      await expect(page.locator('.spot[data-id=camera]')).toBeVisible({ timeout: 30000 })
      await shot('S04')
      await page.locator('[data-id=skip]').click()
      expect((await debug(page, 'getTutorialState')).status).toBe('skipped')
      await shot('S05')
      expect((await debug(page, 'getAudioStats')).armed).toBe(true)
      await page.locator('[data-id=mute]').click()
      await debug(page, 'openSettings')
      await page.locator('#volume').fill('0.35')
      expect(await debug(page, 'getAudioStats')).toMatchObject({
        volume: 0.35,
        muted: true,
        activeSources: 0,
      })
      await shot('S06')
      await page.locator('[data-id=restartTutorial]').click()
      expect(await debug(page, 'getTutorialState')).toMatchObject({ active: true, step: 0 })
      const first = await debug(page, 'triggerCapture')
      const result = await page.evaluate(() => {
        const d = window.__dockDebug
        d.performAction('inspect')
        d.navigate('seal_closeup')
        d.stepSim(1)
        const seal = d.triggerCapture()
        for (const action of ['cut', 'unlock', 'open', 'unload']) {
          d.performAction(action)
          d.stepSim(action === 'unload' ? 50 : 2)
        }
        for (const p of d.getState().pallets) d.performAction(p.id)
        d.performAction('pod')
        const report = d.signPod({
          type: 'qualified',
          record: { exceptions: ['water_wet'], affected: { water_wet: ['P09'] } },
          eir: { exceptions: [] },
        })
        return { report, seal, shift: d.getShiftState(), tutorial: d.getTutorialState() }
      })
      expect(result.seal.hits).toContain('seal')
      expect(result.tutorial.status).toBe('completed')
      expect(result.shift).toMatchObject({
        processed: 1,
        officialProcessed: 0,
        average: 0,
        bestStreak: 0,
        streak: 0,
      })
      await page.evaluate(() =>
        Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => false }),
      )
      await page.locator('dialog [data-id=card]').click()
      const data = await debug(page, 'exportScoreCardDataUrl')
      expect(data).toMatch(/^data:image\/png;base64,/)
      expect(
        await page.locator('#score-card').evaluate(async (img) => {
          await img.decode()
          return [img.naturalWidth, img.naturalHeight]
        }),
      ).toEqual([1600, 1000])
      expect(await page.locator('a[download]').getAttribute('href')).toBe(data)
      await expect(page.locator('[data-id=share]')).toBeHidden()
      await shot('S08')
      if (tag === 'desktop') {
        writeFileSync(shots + '/score-card.png', Buffer.from(data.split(',')[1], 'base64'))
        await page.evaluate(() => {
          Object.defineProperty(navigator, 'canShare', { value: () => true })
          navigator.share = async ({ files }) => (window.shared = files[0].type)
        })
        await debug(page, 'openScoreCard')
        await page.locator('[data-id=share]').click()
        expect(await page.evaluate(() => window.shared)).toBe('image/png')
      }
      await page.keyboard.press('Escape')
      await page.locator('[data-id=release]').click()
      await page.locator('[data-id=safe]').click()
      await debug(page, 'stepSim', 17)
      expect((await debug(page, 'getTutorialState')).active).toBe(false)
      const second = await debug(page, 'triggerCapture')
      const album = await debug(page, 'getPhotoAlbum')
      expect(album.map((g) => g.photos[0].photoId)).toEqual([first.photoId, second.photoId])
      expect(first.photoId).not.toBe(second.photoId)
      await debug(page, 'openPhotoAlbum')
      await page.locator('.album-grid img').evaluateAll((imgs) => Promise.all(imgs.map((im) => im.decode())))
      await expect(page.locator('.album-grid img')).toHaveCount(3)
      await shot('S07')
      await page.locator('.album-grid button').first().click()
      await expect(page.locator('#album > img')).toHaveAttribute('src', /^blob:/)
      await page.keyboard.press('Escape')
      const original = await debug(page, 'getState')
      await debug(page, 'restartTutorial')
      await debug(page, 'skipTutorial')
      expect((await debug(page, 'getState')).incident.seed).toBe(original.incident.seed)
      expect((await debug(page, 'getState')).photos).toEqual(original.photos)
    })
  })
}
test('viewport, input cancellation, pause and reload persistence', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 })
  await ready(page)
  await debug(page, 'skipTutorial')
  const captured = await debug(page, 'triggerCapture')
  await debug(page, 'getPhotoAlbum')
  await debug(page, 'setAudioSettings', { volume: 0.42 })
  await page.keyboard.down('w')
  const stick = await page.locator('#stick').boundingBox()
  await page.mouse.move(stick.x + 50, stick.y + 10)
  await page.mouse.down()
  await expect.poll(async () => (await debug(page, 'getAudioStats')).activeSources).toBeGreaterThan(0)
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  expect((await debug(page, 'getAudioStats')).activeSources).toBe(0)
  await page.evaluate(() => window.dispatchEvent(new Event('pageshow')))
  await expect.poll(async () => (await debug(page, 'getAudioStats')).activeSources).toBeGreaterThan(0)
  const before = await debug(page, 'getPlayer')
  await debug(page, 'stepSim', 1)
  expect(await debug(page, 'getPlayer')).toEqual(before)
  await page.mouse.up()
  await page.keyboard.up('w')
  const state = await debug(page, 'getState')
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.locator('#rotate')).toContainText('請將手機橫向旋轉')
  await page.screenshot({ path: shots + '/portrait.png' })
  await page.locator('#rotate button').click()
  await expect(page.locator('#rotate p')).toHaveCount(0)
  await page.setViewportSize({ width: 844, height: 390 })
  await expect(page.locator('#rotate')).toBeHidden()
  expect(await debug(page, 'getState')).toEqual(state)
  expect(
    await page.evaluate(() => {
      visualViewport.dispatchEvent(new Event('scroll'))
      const style = getComputedStyle(document.documentElement)
      return [
        style.getPropertyValue('--app-h'),
        style.getPropertyValue('--app-w'),
        parseFloat(getComputedStyle(document.querySelector('header')).left),
      ]
    }),
  ).toEqual(['390px', '844px', 18])
  await page.addInitScript(() => {
    window.AudioContext = class {
      constructor() {
        throw Error('Audio disabled')
      }
    }
  })
  await ready(page)
  await page.keyboard.press('f')
  expect((await debug(page, 'getState')).flashlight).toBe(true)
  expect((await debug(page, 'getPhotoAlbum'))[0].photos[0]).toEqual(captured)
  await debug(page, 'openPhotoAlbum')
  await page.locator('#album button img').evaluate((img) => img.decode())
  expect(await debug(page, 'getAudioStats')).toMatchObject({ armed: false, volume: 0.42 })
  expect(await debug(page, 'getTutorialState')).toMatchObject({ active: false, status: 'skipped' })
})
test('twenty exchanges keep one context and bounded voices', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 })
  await ready(page)
  await page.keyboard.press('f')
  const result = await page.evaluate(() => {
    const d = window.__dockDebug
    const stats = () => [
      window.glCount,
      d.getAudioStats().createdCount,
      d.getRendererMemory(),
      d.getResourcePoolStats().palletSlots,
    ]
    const before = stats()
    for (let i = 0; i < 20; i++) d.triggerTruckSwap(true)
    return [before, stats(), d.getShiftState().index]
  })
  expect(result[0][1]).toBeGreaterThan(0)
  expect(result[1]).toEqual(result[0])
  expect(result[2]).toBe(21)
})
