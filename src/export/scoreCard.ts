import type { GameState } from '../contracts/types'
import type { ShiftManager } from '../core/shiftManager'

export function reportData(h: ShiftManager, s: GameState) {
  const practice = !h.officialProcessed && !!s.tutorial && !!s.report
  return {
    score: practice ? s.report!.score : h.average,
    practice,
    completed: h.processed,
    valid: h.validEvidence,
    best: h.bestStreak,
    misses: { ...h.misses },
  }
}
const ink = {
  ground: '#101923',
  panel: '#192834',
  rib: '#1D2E3B',
  edge: '#24394A',
  line: '#3A4C59',
  orange: '#ED9248',
  muted: '#B9CBD6',
  white: '#F1F4F6',
}
type Style = {
  color?: string
  weight?: number
  align?: CanvasTextAlign
  /** Letter spacing in pixels. Browsers without canvas support ignore it. */
  track?: number
  max?: number
}
/** Editorial sheet on 80 px margins. Only filled rectangles and text are used, so it needs no assets. */
export function scoreCard(h: ShiftManager, s: GameState) {
  const d = reportData(h, s),
    en = s.language === 'en'
  const canvas = document.createElement('canvas')
  canvas.width = 1600
  canvas.height = 1000
  const ctx = canvas.getContext('2d')!
  const left = 80,
    right = 1520
  function write(value: string | number, x: number, y: number, size: number, style: Style = {}) {
    const { color = ink.white, weight = 400, align = 'left', track = 0, max = 1440 } = style
    ctx.fillStyle = color
    ctx.font = weight + ' ' + size + 'px Arial, "PingFang TC", "Noto Sans TC", sans-serif'
    ctx.textAlign = align
    ctx.letterSpacing = track + 'px'
    ctx.fillText(String(value), x, y, max)
  }
  function box(x: number, y: number, width: number, height: number, color: string) {
    ctx.fillStyle = color
    ctx.fillRect(x, y, width, height)
  }
  box(0, 0, 1600, 1000, ink.ground)

  // Masthead
  write('BEYOND SERIES · 03', left, 92, 26, { color: ink.orange, weight: 700, track: 4, max: 640 })
  write('SHIFT PERFORMANCE REPORT', right, 92, 26, { color: ink.muted, align: 'right', track: 3, max: 720 })
  box(left, 118, right - left, 1, ink.line)
  write('BEYOND THE DOCK', left - 6, 222, 104, { weight: 700, track: -3 })

  // Readiness, read against the same divided scale as the loading screen
  write(
    (en ? 'Claims Readiness' : '理賠準備度 / Claims Readiness') +
      (d.practice ? (en ? ' · Tutorial' : ' · 教學') : ''),
    left,
    322,
    34,
    { max: 740 },
  )
  const score = d.score.toFixed(1),
    size = 240
  write(score, left - 8, 536, size, { color: ink.orange, weight: 700, max: 620 })
  // Arial digits are 0.556 em wide and its full stop is 0.278 em.
  const scoreWidth = ((score.length - 1) * 0.556 + 0.278) * size
  write('/ 100', left + scoreWidth + 18, 536, 52, { color: ink.muted, max: 160 })
  const scale = 740,
    filled = (Math.min(100, Math.max(0, d.score)) / 100) * scale
  box(left, 598, scale, 3, ink.line)
  box(left, 598, filled, 3, ink.orange)
  for (let i = 0; i <= 10; i++) box(left + (i * (scale - 2)) / 10, 607, 2, i % 5 ? 8 : 16, ink.line)
  box(left + Math.max(0, filled - 4), 588, 4, 23, ink.orange)

  // Shift ledger on a corrugated container wall that runs off the sheet
  box(900, 274, 700, 384, ink.panel)
  for (let x = 908; x + 22 <= 1600; x += 44) {
    box(x, 274, 22, 384, ink.rib)
    box(x, 274, 1, 384, ink.edge)
  }
  const ledger: [string, string, number][] = [
    ['完成車次', 'Completed trucks', d.completed],
    ['有效取證', 'Valid evidence', d.valid],
    ['最佳連勝', 'Best streak', d.best],
  ]
  ledger.forEach(([tw, english, value], i) => {
    const top = 274 + i * 128
    if (i) box(952, top, right - 952, 1, '#4A5F6E')
    if (en) write(english, 952, top + 76, 34, { max: 340 })
    else {
      write(tw, 952, top + 62, 34, { max: 340 })
      write(english, 952, top + 95, 22, { color: ink.muted, max: 340 })
    }
    write(value, right, top + 93, 80, { weight: 700, align: 'right', max: 210 })
  })

  // Misses. Only a category with a recorded miss takes the accent.
  write(en ? 'Main procedural misses' : '主要程序缺失 / Procedural Misses', left, 722, 28)
  const names = en
    ? ['Seal photo', 'Original load', 'Tally', 'POD / EIR']
    : ['封條照片', '原始裝載', '盤點', 'POD / EIR']
  Object.values(d.misses).forEach((n, i) => {
    const x = left + i * 368
    box(x, 746, 336, n ? 3 : 1, n ? ink.orange : ink.line)
    write(names[i] + '  ' + n, x, 796, 34, {
      color: n ? ink.orange : ink.white,
      weight: n ? 700 : 400,
      max: 336,
    })
  })

  // Colophon
  box(left, 846, right - left, 1, ink.line)
  write('The first 30 minutes matter.', left, 896, 32, { weight: 700, max: 800 })
  write('Designed by Gary Chen', right, 896, 26, { align: 'right', max: 480 })
  write(
    en
      ? 'Simulated training result. Not a professional certification or coverage determination.'
      : '模擬訓練成果，非專業認證或承保責任判定。',
    left,
    936,
    24,
    { color: ink.muted },
  )
  return canvas.toDataURL('image/png')
}
export function offerShare(btn: HTMLButtonElement, url: string) {
  btn.hidden = true
  try {
    if (!navigator.share || !navigator.canShare) return
    const bytes = Uint8Array.from(atob(url.split(',')[1]), (c) => c.charCodeAt(0))
    const data = { files: [new File([bytes], 'beyond-the-dock.png', { type: 'image/png' })] }
    if (!navigator.canShare(data)) return
    btn.hidden = false
    btn.onclick = async () => {
      try {
        await navigator.share(data)
      } catch {
        /* Download stays available */
      }
    }
  } catch {
    /* File sharing unavailable */
  }
}
