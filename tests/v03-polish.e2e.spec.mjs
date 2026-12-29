import { test, expect } from '@playwright/test'

const debug = (page, name, arg) => page.evaluate(([name, arg]) => window.__dockDebug[name](arg), [name, arg])
const ready = async (page) => {
  await page.goto('/')
  await page.waitForFunction(() => !!window.__dockDebug)
  await expect(page.locator('#loading')).toBeHidden({ timeout: 60000 })
}
/** Pairs of visible elements whose boxes intersect, and any box outside the viewport. */
const conflicts = (page, selectors) =>
  page.evaluate((selectors) => {
    const boxes = selectors.flatMap((name) =>
      [...document.querySelectorAll(name)]
        .map((el) => ({ name, r: el.getBoundingClientRect() }))
        .filter(({ r }) => r.width && r.height),
    )
    const found = []
    boxes.forEach(({ name, r }, i) => {
      if (r.left < 0 || r.top < 0 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5)
        found.push(name + ' leaves the viewport')
      for (const other of boxes.slice(i + 1))
        if (
          r.left < other.r.right - 0.5 &&
          other.r.left < r.right - 0.5 &&
          r.top < other.r.bottom - 0.5 &&
          other.r.top < r.bottom - 0.5
        )
          found.push(name + ' overlaps ' + other.name)
    })
    return found
  }, selectors)

for (const [tag, width, height] of [
  ['iphone', 844, 390],
  ['desktop', 1440, 900],
]) {
  test.describe(tag + ' polish', () => {
    test.use({ viewport: { width, height }, isMobile: tag === 'iphone', hasTouch: tag === 'iphone' })
    test('loading and tutorial layouts stay clear in both languages', async ({ page }) => {
      await ready(page)
      for (const language of ['zh-TW', 'en']) {
        for (const elapsedMs of [0, 5000, 10000, 15000, 20000, 30000, 61000]) {
          await debug(page, 'setLoadingPreview', { progress: 65, elapsedMs, language })
          expect(
            await conflicts(page, [
              '.brand strong',
              '.brand h1',
              '.brand div',
              '.brand small',
              '.recovery',
              '.load-head [role=status]',
              '.load-head b',
              '.load-foot .tip',
              '.load-foot .credit',
            ]),
          ).toEqual([])
          expect(
            await page.locator('#loading').evaluate((el) => el.scrollHeight <= el.clientHeight),
          ).toBe(true)
        }
        expect(await page.locator('#loading s.past').count()).toBe(3)
        await debug(page, 'dismissLoading')
        await debug(page, 'setLanguage', language)
        for (let step = 0; step < 6; step++) {
          await debug(page, 'setTutorialStep', step)
          await expect(page.locator('#tutorial b')).toHaveText('0' + (step + 1) + ' / 06')
          await expect(page.locator('main .spot')).toHaveCount(1)
          expect(
            await conflicts(page, ['header > div', '.tools', '#tutorial', '#stick', 'aside', '#aim']),
          ).toEqual([])
        }
      }
      const skip = await page.locator('[data-id=skip]').boundingBox()
      expect(skip.height).toBeGreaterThanOrEqual(44)
      expect(await page.locator('#tutorial').evaluate((el) => getComputedStyle(el).pointerEvents)).toBe('none')
    })
  })
}
test('portrait dismiss control is thin, muted and still easy to tap', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 })
  await ready(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.locator('#rotate')).toBeVisible()
  await expect(page.locator('#rotate .dismiss')).toBeVisible()
  const control = await page.locator('#rotate .dismiss').evaluate((el) => {
    const svg = el.querySelector('svg'),
      style = getComputedStyle(svg),
      box = el.getBoundingClientRect()
    return {
      width: svg.getBoundingClientRect().width,
      line: (parseFloat(style.strokeWidth) * svg.getBoundingClientRect().width) / 24,
      stroke: style.stroke,
      border: getComputedStyle(el).borderTopWidth,
      target: Math.min(box.width, box.height),
    }
  })
  expect(control.width).toBeLessThanOrEqual(16)
  expect(control.line).toBeLessThanOrEqual(1.25)
  expect(control.stroke).toBe('rgb(188, 199, 206)')
  expect(control.border).toBe('0px')
  expect(control.target).toBeGreaterThanOrEqual(44)
})
