import { test, expect } from '@playwright/test'

test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true })

/** Real touch sequences. Ids stay stable per finger, and end or cancel lists the released points. */
async function fingers(page) {
  const cdp = await page.context().newCDPSession(page)
  const send = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
  return {
    down: (id, [x, y]) => send('touchStart', { id, x, y }),
    move: (id, [x, y]) => send('touchMove', { id, x, y }),
    up: (id, [x, y]) => send('touchEnd', { id, x, y }),
    cancel: () => send('touchCancel'),
  }
}
const player = (page) => page.evaluate(() => window.__dockDebug.getPlayer())
const knob = (page) => page.evaluate(() => document.querySelector('#stick i').style.transform)
/** Software rendering can take a second per frame, so a pause in time alone could hide drift. */
const settle = (page, ms, frames) =>
  page.evaluate(
    ([ms, frames]) =>
      new Promise((done) => {
        const start = performance.now()
        let n = 0
        const tick = () => (++n >= frames && performance.now() - start >= ms ? done() : requestAnimationFrame(tick))
        requestAnimationFrame(tick)
      }),
    [ms, frames],
  )
const gap = (a, b) => Math.hypot(...a.position.map((v, i) => v - b.position[i]))

async function still(page) {
  expect(await knob(page)).toBe('')
  const before = await player(page)
  await settle(page, 600, 3)
  const after = await player(page)
  expect(gap(before, after)).toBe(0)
  expect(await knob(page)).toBe('')
}
async function moving(page) {
  expect(await knob(page)).not.toBe('')
  const before = await player(page)
  await expect.poll(async () => gap(before, await player(page)), { timeout: 20000 }).toBeGreaterThan(0.05)
}

let stick, camera, hand
test.beforeEach(async ({ page }) => {
  // Registered before the game, so a test can swallow every end event as a system gesture would.
  await page.addInitScript(() => {
    for (const type of ['pointerup', 'pointercancel', 'pointerleave', 'lostpointercapture', 'touchend', 'touchcancel'])
      window.addEventListener(type, (e) => window.__lost && e.stopImmediatePropagation(), true)
  })
  await page.goto('/?seed=77')
  await page.waitForFunction(() => Boolean(window.__dockDebug?.v04))
  await page.evaluate(() => {
    const d = window.__dockDebug
    d.dismissLoading()
    d.loadSeed(77)
    d.setQuality('low')
    // Open floor behind the staging rows, facing the dock.
    d.v04.setCamera([0, 1.62, 14], [0, 1.62, 0])
    // Touches as the page sees them, so a test cannot pass on input that never arrived.
    window.__touches = []
    for (const type of ['touchstart', 'touchend', 'touchcancel'])
      window.addEventListener(type, (e) => window.__touches.push([type, e.touches.length]), true)
  })
  const box = await page.locator('#stick').boundingBox()
  const at = (dx, dy) => [box.x + box.width * (0.5 + dx), box.y + box.height * (0.5 + dy)]
  stick = { centre: at(0, 0), up: at(0, -0.4), left: at(-0.35, -0.1), second: at(0.25, 0.25) }
  const shutter = await page.locator('[data-id=camera]').boundingBox()
  camera = [shutter.x + shutter.width / 2, shutter.y + shutter.height / 2]
  hand = await fingers(page)
})
const hold = async (page) => {
  await hand.down(1, stick.centre)
  await hand.move(1, stick.up)
  await moving(page)
}
const seen = (page) => page.evaluate(() => window.__touches)

test('nothing covers the joystick and a held stick walks until it is lifted', async ({ page }) => {
  const covered = await page.evaluate(() => {
    const el = document.querySelector('#stick'),
      b = el.getBoundingClientRect(),
      hits = []
    for (const x of [-0.32, 0, 0.32])
      for (const y of [-0.32, 0, 0.32]) {
        const hit = document.elementFromPoint(b.x + b.width * (0.5 + x), b.y + b.height * (0.5 + y))
        if (!el.contains(hit)) hits.push(hit?.outerHTML.slice(0, 80) ?? 'none')
      }
    const style = getComputedStyle(el)
    return { hits, touch: style.touchAction, select: style.userSelect }
  })
  expect(covered).toEqual({ hits: [], touch: 'none', select: 'none' })
  await hold(page)
  await hand.up(1, stick.up)
  await still(page)
  // The next press works at once.
  await hold(page)
  await hand.up(1, stick.up)
  await still(page)
})

test('the joystick and the camera button release independently in either order', async ({ page }) => {
  await hold(page)
  await hand.down(2, camera)
  await hand.up(2, camera)
  expect(await seen(page)).toEqual([
    ['touchstart', 1],
    ['touchstart', 2],
    ['touchend', 1],
  ])
  await moving(page)
  await hand.up(1, stick.up)
  await still(page)

  await hold(page)
  await hand.down(2, camera)
  await hand.up(1, stick.up)
  await still(page)
  await hand.up(2, camera)
  await still(page)
})

test('lifting the look finger keeps walking and lifting the stick keeps looking', async ({ page }) => {
  const look = [600, 150],
    turned = [660, 150],
    further = [720, 150]
  await hold(page)
  await hand.down(2, look)
  await hand.move(2, turned)
  await hand.up(2, turned)
  await moving(page)
  await hand.down(2, look)
  await hand.up(1, stick.up)
  await still(page)
  const before = await player(page)
  await hand.move(2, turned)
  await hand.move(2, further)
  await expect
    .poll(async () => Math.abs((await player(page)).direction[0] - before.direction[0]))
    .toBeGreaterThan(0.05)
  expect(gap(before, await player(page))).toBe(0)
  await hand.up(2, further)
  await still(page)
})

test('a cancelled touch stops the player, also while another finger stays down', async ({ page }) => {
  await hold(page)
  await hand.cancel()
  await still(page)
  expect((await seen(page)).at(-1)[0]).toBe('touchcancel')

  await hold(page)
  await hand.down(2, camera)
  // Chromium cancels the whole sequence. The unit tests cover a cancel that leaves fingers down.
  await hand.cancel()
  await still(page)
})

test('sliding far away and lifting over the top right controls stops the player', async ({ page }) => {
  await hold(page)
  const tools = await page.locator('.tools').boundingBox(),
    corner = [tools.x + tools.width / 2, tools.y + tools.height / 2]
  for (const p of [[300, 200], [600, 60], corner]) await hand.move(1, p)
  await moving(page)
  await hand.up(1, corner)
  await still(page)
  expect(await page.locator('dialog').evaluate((d) => d.open)).toBe(false)
})

test('a second finger on the joystick neither steals nor freezes it', async ({ page }) => {
  await hold(page)
  const before = await knob(page)
  await hand.down(2, stick.second)
  await hand.move(2, stick.left)
  expect(await knob(page)).toBe(before)
  await moving(page)
  await hand.up(1, stick.up)
  await still(page)
  await hand.move(2, stick.second)
  await hand.up(2, stick.second)
  await still(page)
  await hold(page)
  await hand.up(1, stick.up)
  await still(page)
})

test('hiding the page or losing focus stops the player for good', async ({ page }) => {
  const hide = (hidden) =>
    page.evaluate((hidden) => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => (hidden ? 'hidden' : 'visible'),
      })
      document.dispatchEvent(new Event('visibilitychange'))
    }, hidden)
  const fire = (type) => page.evaluate((type) => window.dispatchEvent(new Event(type)), type)
  for (const [leave, back] of [
    [() => hide(true), () => hide(false)],
    [() => fire('blur'), () => fire('focus')],
    [() => fire('pagehide'), () => fire('pageshow')],
  ]) {
    await hold(page)
    await leave()
    await still(page)
    // Play resumes, yet the finger that was down before the interruption no longer steers.
    await back()
    await hand.move(1, stick.left)
    await still(page)
    await hand.up(1, stick.left)
    await hold(page)
    await hand.up(1, stick.up)
    await still(page)
  }
})

test('a release that never reached the page is recovered by the next touch', async ({ page }) => {
  const lose = async () => {
    await hold(page)
    await page.evaluate(() => (window.__lost = true))
    await hand.up(1, stick.up)
    await page.evaluate(() => (window.__lost = false))
    // Nothing told the page, so the stick is still held here. This is the reported fault.
    expect(await knob(page)).not.toBe('')
  }
  // A new press on the stick takes over and its own release counts.
  await lose()
  await hand.down(1, stick.centre)
  await hand.move(1, stick.left)
  await moving(page)
  await hand.up(1, stick.left)
  await still(page)
  // A touch anywhere else also shows that the old finger is gone.
  await lose()
  await hand.down(1, [600, 150])
  await still(page)
  await hand.up(1, [600, 150])
})
