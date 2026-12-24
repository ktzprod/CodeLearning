import type { Frame, Thing } from '../python/types'

export const WIDTH = 400
export const HEIGHT = 300

export interface Renderer {
  draw(frame: Frame, showGrid: boolean): void
  /** A program starts from its beginning. */
  restart?(): void
  dispose(): void
}

const FONT = '"Bricolage Grotesque Variable", system-ui, sans-serif'
const EMOJI = '"Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif'

/** A repeatable random number, so that stars stay where they are. */
const scatter = (n: number) => {
  const value = Math.sin(n * 127.1) * 43758.5453
  return value - Math.floor(value)
}

const SKIES: Record<string, [string, string]> = {
  day: ['#8fd8f5', '#e6f7e4'],
  night: ['#141a3c', '#3a3f7a'],
  space: ['#0a0c1f', '#251a4a'],
  jungle: ['#0f3d33', '#2f7d4f'],
  sea: ['#38b6dd', '#0d4f86'],
  cave: ['#1d1822', '#4a3b44'],
}

export function skyColors(name: string) {
  return SKIES[name] ?? SKIES.day
}

export function paintScenery(c: CanvasRenderingContext2D, name: string) {
  const [top, bottom] = skyColors(name)
  const sky = c.createLinearGradient(0, 0, 0, HEIGHT)
  sky.addColorStop(0, top)
  sky.addColorStop(1, bottom)
  c.fillStyle = sky
  c.fillRect(0, 0, WIDTH, HEIGHT)

  const hill = (y: number, height: number, shift: number, color: string) => {
    c.fillStyle = color
    c.beginPath()
    c.moveTo(0, HEIGHT)
    for (let x = 0; x <= WIDTH; x += 8) c.lineTo(x, y - Math.sin(x / 58 + shift) * height)
    c.lineTo(WIDTH, HEIGHT)
    c.fill()
  }
  const dots = (count: number, color: string, size: number, maxY = HEIGHT) => {
    c.fillStyle = color
    for (let i = 1; i <= count; i++) {
      c.beginPath()
      c.arc(scatter(i) * WIDTH, scatter(i + 500) * maxY, size * (0.4 + scatter(i + 900)), 0, 7)
      c.fill()
    }
  }
  const disc = (x: number, y: number, r: number, color: string) => {
    c.fillStyle = color
    c.beginPath()
    c.arc(x, y, r, 0, 7)
    c.fill()
  }

  if (name === 'night' || name === 'space') {
    dots(name === 'space' ? 90 : 40, 'rgba(255,255,255,.75)', 1.2, name === 'space' ? HEIGHT : 180)
  }
  if (name === 'night') {
    disc(340, 50, 20, '#fff3c4')
    disc(332, 45, 18, '#1b2146')
    hill(262, 12, 1, '#20285a')
  } else if (name === 'space') {
    disc(62, 62, 20, '#5b3f8f')
  } else if (name === 'jungle') {
    hill(215, 18, 0, '#1f6644')
    hill(250, 14, 2, '#17523a')
  } else if (name === 'sea') {
    dots(26, 'rgba(255,255,255,.22)', 5)
    hill(284, 5, 0, '#e4cf96')
  } else if (name === 'cave') {
    hill(275, 9, 1, '#2b222c')
  } else {
    disc(345, 48, 22, '#ffe07a')
    hill(236, 16, 0, '#b3e29a')
    hill(262, 12, 2.4, '#8ed07b')
  }
}

function paintGrid(c: CanvasRenderingContext2D, scenery: string) {
  const dark = scenery !== 'day'
  c.save()
  c.strokeStyle = dark ? 'rgba(255,255,255,.35)' : 'rgba(27,33,64,.22)'
  c.fillStyle = dark ? '#fff' : '#1b2140'
  c.font = `9px ${FONT}`
  for (let x = -200; x <= 200; x += 50) {
    c.lineWidth = x === 0 ? 2 : 0.6
    line(c, x + 200, 0, x + 200, HEIGHT)
    if (x > -200 && x < 200) c.fillText(String(x), x + 203, 147)
  }
  for (let y = -150; y <= 150; y += 50) {
    c.lineWidth = y === 0 ? 2 : 0.6
    line(c, 0, 150 - y, WIDTH, 150 - y)
    if (y !== 0 && Math.abs(y) < 150) c.fillText(String(y), 203, 147 - y)
  }
  c.restore()
}

function line(c: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number) {
  c.beginPath()
  c.moveTo(x1, y1)
  c.lineTo(x2, y2)
  c.stroke()
}

function paintThing(c: CanvasRenderingContext2D, thing: Thing) {
  c.save()
  c.translate(thing.x + 200, 150 - thing.y)
  c.rotate((-thing.angle * Math.PI) / 180)
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  if (thing.kind === 'sprite') {
    // Emoji are slightly wider than their font size.
    c.font = `${Math.max(1, Math.abs(thing.w) * 0.86)}px ${EMOJI}`
    c.fillStyle = '#000'
    c.fillText(thing.text, 0, thing.h * 0.05)
  } else if (thing.kind === 'box') {
    const w = Math.abs(thing.w)
    const h = Math.abs(thing.h)
    c.fillStyle = '#888'
    c.fillStyle = thing.color // an unknown colour keeps the gray
    c.beginPath()
    c.roundRect(-w / 2, -h / 2, w, h, Math.min(4, w / 6, h / 6))
    c.fill()
  } else if (thing.kind === 'label') {
    c.font = `700 ${Math.max(1, thing.h)}px ${FONT}, ${EMOJI}`
    c.lineJoin = 'round'
    c.lineWidth = Math.max(2, thing.h / 7)
    c.strokeStyle = 'rgba(20,24,48,.75)'
    c.strokeText(thing.text, 0, 0)
    c.fillStyle = '#fff'
    c.fillStyle = thing.color
    c.fillText(thing.text, 0, 0)
  }
  c.restore()
}

/** A speech bubble whose tail points at (x, y), in canvas units. */
export function paintSpeech(c: CanvasRenderingContext2D, words: string, x: number, y: number) {
  c.save()
  c.font = `600 13px ${FONT}, ${EMOJI}`
  const lines: string[] = []
  let current = ''
  for (const word of words.split(' ')) {
    const next = current ? `${current} ${word}` : word
    if (current && c.measureText(next).width > 150) {
      lines.push(current)
      current = word
    } else current = next
  }
  lines.push(current)
  const width = Math.max(...lines.map((l) => c.measureText(l).width)) + 18
  const height = lines.length * 16 + 10
  const left = Math.min(Math.max(x - width / 2, 4), Math.max(4, WIDTH - width - 4))
  const top = Math.max(y - height - 9, 4)
  c.fillStyle = '#fff'
  c.shadowColor = 'rgba(10,14,40,.35)'
  c.shadowBlur = 6
  c.shadowOffsetY = 2
  c.beginPath()
  c.roundRect(left, top, width, height, 9)
  const tail = Math.min(Math.max(x, left + 14), left + width - 14)
  c.moveTo(tail - 6, top + height - 1)
  c.lineTo(tail, top + height + 7)
  c.lineTo(tail + 6, top + height - 1)
  c.fill()
  c.shadowColor = 'transparent'
  c.fillStyle = '#1b2140'
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  lines.forEach((l, i) => c.fillText(l, left + width / 2, top + 13 + i * 16))
  c.restore()
}

/** Sizes the canvas for sharp drawing and returns a context in stage units. */
export function prepare(canvas: HTMLCanvasElement) {
  const ratio = Math.min(window.devicePixelRatio || 1, 2)
  const width = Math.round(canvas.clientWidth * ratio)
  const height = Math.round(canvas.clientHeight * ratio)
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width
    canvas.height = height
  }
  const c = canvas.getContext('2d')!
  c.setTransform(width / WIDTH, 0, 0, height / HEIGHT, 0, 0)
  c.clearRect(0, 0, WIDTH, HEIGHT)
  return c
}

const LAYERS: Partial<Record<Thing['kind'], number>> = { box: 0, sprite: 1, label: 2 }

/** Boxes go behind pictures, and words go in front, so nothing important is hidden. */
export function paintFlatThings(c: CanvasRenderingContext2D, things: Thing[]) {
  const layer = (thing: Thing) => LAYERS[thing.kind] ?? 0
  for (const thing of things.toSorted((a, b) => layer(a) - layer(b))) paintThing(c, thing)
  for (const thing of things) {
    if (thing.speech && thing.kind !== 'cube' && thing.kind !== 'ball') {
      paintSpeech(c, thing.speech, thing.x + 200, 150 - thing.y - thing.h / 2)
    }
  }
}

export class Renderer2D implements Renderer {
  constructor(private canvas: HTMLCanvasElement) {}

  draw(frame: Frame, showGrid: boolean) {
    const c = prepare(this.canvas)
    paintScenery(c, frame.background)
    if (showGrid) paintGrid(c, frame.background)
    paintFlatThings(c, frame.things)
  }

  dispose() {}
}
