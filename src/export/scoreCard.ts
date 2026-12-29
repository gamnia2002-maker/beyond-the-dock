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
export function scoreCard(h: ShiftManager, s: GameState) {
  const d = reportData(h, s),
    en = s.language === 'en'
  const canvas = document.createElement('canvas')
  canvas.width = 1600
  canvas.height = 1000
  const ctx = canvas.getContext('2d')!
  const orange = '#ED9248',
    muted = '#b9cbd6',
    white = '#F1F4F6'
  function write(
    value: string | number,
    x: number,
    y: number,
    size: number,
    color = white,
    weight = 500,
    max = 1440,
  ) {
    ctx.fillStyle = color
    ctx.font = weight + ' ' + size + 'px Arial, sans-serif'
    ctx.fillText(String(value), x, y, max)
  }
  ctx.fillStyle = '#101923'
  ctx.fillRect(0, 0, 1600, 1000)
  ctx.fillStyle = '#192834'
  ctx.fillRect(0, 234, 1600, 355)
  ctx.fillStyle = orange
  ctx.fillRect(80, 230, 1440, 4)
  write('BEYOND SERIES · 03', 80, 85, 30, orange, 700)
  write('BEYOND THE DOCK', 80, 176, 74, white, 800)
  write('SHIFT PERFORMANCE REPORT', 1000, 169, 32, muted, 600, 520)
  write(
    (en ? 'Claims Readiness' : '理賠準備度 / Claims Readiness') +
      (d.practice ? (en ? ' · Tutorial' : ' · 教學') : ''),
    80,
    325,
    36,
  )
  write(d.score.toFixed(1), 72, 516, 172, orange, 700, 490)
  write('/ 100', 585, 510, 48, muted)
  const names = en
    ? ['Completed trucks', 'Valid evidence', 'Best streak']
    : ['完成車次', '有效取證', '最佳連勝']
  ;[d.completed, d.valid, d.best].forEach((v, i) => {
    write(names[i], 790 + i * 250, 385, 29, muted, 500, 224)
    write(v, 790 + i * 250, 493, 78, white, 700, 220)
  })
  write(en ? 'Procedural misses' : '主要程序缺失', 80, 670, 35, orange, 600)
  const labels = en
    ? ['Seal photo', 'Original load', 'Tally', 'POD / EIR']
    : ['封條照片', '原始裝載', '盤點', 'POD / EIR']
  write(
    Object.values(d.misses)
      .map((n, i) => labels[i] + '  ' + n)
      .join('     /     '),
    80,
    735,
    35,
  )
  write('The first 30 minutes matter.', 80, 857, 38, white, 700)
  write('Designed by Gary Chen', 1130, 857, 32, white, 500, 390)
  write(
    en
      ? 'Simulated training result. Not a professional certification or coverage determination.'
      : '模擬訓練成果，非專業認證或承保責任判定。',
    80,
    931,
    28,
    muted,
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
