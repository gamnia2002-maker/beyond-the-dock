import * as T from 'three'
type Paint = (c: CanvasRenderingContext2D, w: number, h: number) => void
export function paint(w: number, h: number, fn: Paint) {
  const a = document.createElement('canvas')
  a.width = w
  a.height = h
  fn(a.getContext('2d')!, w, h)
  const map = new T.CanvasTexture(a)
  map.colorSpace = T.SRGBColorSpace
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.anisotropy = 4
  return map
}
export function ink(text: string, bg: string, fg: string, w = 512, h = 128) {
  return paint(w, h, (c, w, h) => {
    c.fillStyle = bg
    c.fillRect(0, 0, w, h)
    c.fillStyle = fg
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.font = '900 ' + Math.floor(h * 0.78) + 'px sans-serif'
    c.fillText(text, w / 2, h * 0.54, w * 0.92)
  })
}
export function surfaces() {
  let seed = 84
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  function surface(color: string, kind: string) {
    const map = paint(512, 512, (c, w, h) => {
      c.fillStyle = color
      c.fillRect(0, 0, w, h)
      for (let i = 0; i < 34000; i++) {
        c.fillStyle = rnd() < 0.5 ? '#ffffff16' : '#24190e1e'
        c.fillRect(rnd() * w, rnd() * h, rnd() * 3 + 1, rnd() * 3 + 1)
      }
      for (let i = 0; i < 320; i++) {
        c.fillStyle = '#28150712'
        c.fillRect(rnd() * w, rnd() * h, kind === 'wood' ? 55 : 2, kind === 'steel' ? rnd() * 90 : 2)
      }
      if (kind === 'wood')
        for (let i = 0; i < 8; i++) {
          c.fillStyle = '#402618'
          c.fillRect(0, i * 64, w, 3)
        }
      if (kind === 'floor') {
        c.strokeStyle = '#31394066'
        c.lineWidth = 3
        c.strokeRect(0, 0, w, h)
      }
      if (kind === 'wet' || kind === 'box') {
        c.fillStyle = '#ffdf9955'
        c.fillRect(222, 0, 68, h)
        c.fillStyle = '#54381e'
        c.font = 'bold 54px sans-serif'
        c.fillText('↑↑', 30, 86)
        for (let i = 0; i < 40; i++) c.fillRect(320 + i * 4, 375, rnd() * 4, 80)
        if (kind === 'wet')
          for (let i = 0; i < 60; i++) {
            c.fillStyle = '#40210d44'
            c.beginPath()
            c.ellipse(rnd() * 512, 490, 32 + rnd() * 60, rnd() * 380, 0, 0, 7)
            c.fill()
          }
      }
      if (kind === 'stripe')
        for (let i = -512; i < 600; i += 128) {
          c.fillStyle = '#182027'
          c.beginPath()
          c.moveTo(i, 0)
          c.lineTo(i + 64, 0)
          c.lineTo(i + 320, 512)
          c.lineTo(i + 256, 512)
          c.fill()
        }
    })
    return new T.MeshStandardMaterial({ map, roughness: kind === 'floor' ? 0.58 : 0.78 })
  }
  const floor = surface('#959ea0', 'floor')
  floor.map!.repeat.set(14, 10)
  const stripe = surface('#ffbb16', 'stripe')
  stripe.map!.repeat.set(5, 1)
  const wood = surface('#9e7048', 'wood')
  wood.map!.repeat.set(1, 5)
  return {
    floor,
    stripe,
    wood,
    steel: surface('#b43d22', 'steel'),
    box: surface('#d6a46b', 'box'),
    wet: surface('#ae7743', 'wet'),
  }
}
