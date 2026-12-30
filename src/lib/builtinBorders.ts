import { event, eventLine } from './event'
import { FORMATS, type Format } from './formats'
import type { FormatId, Rect } from './types'

type C = CanvasRenderingContext2D
const col = event.colors
const FIVE = [col.blue, col.yellow, col.black, col.green, col.red]
const SPORT = '"Barlow Condensed"'
const CLASSIC = 'Marcellus'

export interface BuiltinDesign {
  id: string
  name: string
  radius: number
  back: (c: C, f: Format, band: Rect) => void
  /** Drawn after the openings are cut, so it may hang over a photo's edge. */
  front?: (c: C, f: Format, band: Rect) => void
}

/* ---------- small drawing helpers ---------- */

function bandOf(f: Format): Rect {
  const top = Math.max(...f.openings.map((o) => o.y + o.h))
  return { x: 0, y: top, w: f.w, h: f.h - top }
}

function splitLines(words: string[], count: number): string[] {
  if (count <= 1 || words.length < 2) return [words.join(' ')]
  let best: string[] = [words.join(' ')]
  let bestLength = Infinity
  for (let i = 1; i <= words.length - count + 1; i++) {
    const lines = [words.slice(0, i).join(' '), ...splitLines(words.slice(i), count - 1)]
    const longest = Math.max(...lines.map((l) => l.length))
    if (longest < bestLength) [best, bestLength] = [lines, longest]
  }
  return best
}

interface TextStyle {
  font: string
  color: string
  subColor: string
  upper?: boolean
  spacing?: number
  italic?: boolean
}

/** Fits the event title, plus date and place when set, inside a box. */
function eventText(c: C, box: Rect, s: TextStyle) {
  const title = s.upper ? event.title.toUpperCase() : event.title
  const words = title.split(/\s+/)
  const set = (px: number, weight = 700) => {
    c.font = `${s.italic ? 'italic ' : ''}${s.font === CLASSIC ? 400 : weight} ${px}px ${s.font}`
    c.letterSpacing = `${(s.spacing ?? 0) * px}px`
  }
  const fit = (lines: string[], max: number, weight?: number) => {
    set(100, weight)
    return Math.min(max, (100 * box.w) / Math.max(...lines.map((l) => c.measureText(l).width)))
  }
  const subHeight = eventLine ? 0.4 : 0
  let lines = [title]
  let size = 0
  for (let n = 1; n <= Math.min(3, words.length); n++) {
    const option = splitLines(words, n)
    const px = fit(option, (box.h * (1 - subHeight)) / (n * 1.02))
    if (px > size * 1.12) [lines, size] = [option, px]
  }
  const subSize = eventLine ? fit([eventLine], Math.min(size * 0.62, Math.max(34, box.h * 0.24)), 600) : 0
  const total = lines.length * size * 1.0 + (eventLine ? subSize * 1.25 : 0)
  let y = box.y + (box.h - total) / 2
  c.textAlign = 'center'
  c.textBaseline = 'alphabetic'
  const cx = box.x + box.w / 2
  c.fillStyle = s.color
  set(size)
  for (const line of lines) {
    c.fillText(line, cx, y + size * 0.84)
    y += size
  }
  if (eventLine) {
    set(subSize, 600)
    c.fillStyle = s.subColor
    c.fillText(eventLine, cx, y + subSize * 1.05)
  }
  c.letterSpacing = '0px'
}

function roundRect(c: C, r: Rect, radius: number, grow = 0) {
  c.beginPath()
  c.roundRect(r.x - grow, r.y - grow, r.w + grow * 2, r.h + grow * 2, Math.max(0, radius + (radius ? grow : 0)))
}

function random(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
}

function leaf(c: C, x: number, y: number, angle: number, length: number) {
  c.save()
  c.translate(x, y)
  c.rotate(angle)
  c.beginPath()
  c.moveTo(0, 0)
  c.quadraticCurveTo(length * 0.45, -length * 0.34, length, 0)
  c.quadraticCurveTo(length * 0.45, length * 0.34, 0, 0)
  c.fill()
  c.restore()
}

/** One laurel branch curving up from (x, y). side: 1 bends right, -1 bends left. */
function laurel(c: C, x: number, y: number, size: number, side: 1 | -1) {
  c.save()
  c.translate(x, y)
  c.scale(side, 1)
  c.fillStyle = col.gold
  c.strokeStyle = col.gold
  c.lineWidth = size * 0.025
  // Arc centred to the inside; starts at the bottom and climbs the outer edge.
  const radius = size * 0.5
  c.beginPath()
  c.arc(0, -radius, radius, Math.PI * 0.5, Math.PI * 1.22)
  c.stroke()
  const count = 7
  for (let i = 0; i < count; i++) {
    const a = Math.PI * (0.56 + (i / (count - 1)) * 0.64)
    const px = Math.cos(a) * radius
    const py = -radius + Math.sin(a) * radius
    const along = a + Math.PI / 2
    const length = size * (0.25 - i * 0.012)
    leaf(c, px, py, along - 0.6, length)
    leaf(c, px, py, along + 0.6, length)
  }
  leaf(c, Math.cos(Math.PI * 1.22) * radius, -radius + Math.sin(Math.PI * 1.22) * radius, Math.PI * 1.72, size * 0.2)
  c.restore()
}

function medal(c: C, x: number, y: number, r: number) {
  const strap = (dir: 1 | -1, color: string, light: string) => {
    c.fillStyle = color
    c.beginPath()
    c.moveTo(x + dir * r * 1.05, y - r * 2.3)
    c.lineTo(x + dir * r * 0.3, y - r * 2.3)
    c.lineTo(x - dir * r * 0.32, y - r * 0.8)
    c.lineTo(x + dir * r * 0.36, y - r * 0.8)
    c.fill()
    c.fillStyle = light
    c.beginPath()
    c.moveTo(x + dir * r * 0.76, y - r * 2.3)
    c.lineTo(x + dir * r * 0.58, y - r * 2.3)
    c.lineTo(x - dir * r * 0.06, y - r * 0.8)
    c.lineTo(x + dir * r * 0.1, y - r * 0.8)
    c.fill()
  }
  strap(-1, col.red, col.cream)
  strap(1, col.blue, col.cream)
  c.fillStyle = '#b98524'
  c.beginPath()
  c.arc(x, y, r, 0, 7)
  c.fill()
  c.fillStyle = col.gold
  c.beginPath()
  c.arc(x, y, r * 0.9, 0, 7)
  c.fill()
  c.strokeStyle = '#a87518'
  c.lineWidth = r * 0.05
  c.beginPath()
  c.arc(x, y, r * 0.7, 0, 7)
  c.stroke()
  // Star
  c.fillStyle = col.cream
  c.beginPath()
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5
    const d = r * (i % 2 ? 0.22 : 0.52)
    c.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d)
  }
  c.fill()
}

function torch(c: C, x: number, y: number, h: number) {
  // (x, y) is the bottom tip of the handle.
  c.save()
  c.translate(x, y)
  const w = h * 0.2
  const cup = -h * 0.52
  const flame = (color: string, s: number) => {
    c.fillStyle = color
    c.save()
    c.translate(0, cup)
    c.scale(s, s)
    c.beginPath()
    c.moveTo(-w * 0.75, 0)
    c.bezierCurveTo(-w * 1.5, -h * 0.17, -w * 0.35, -h * 0.24, -w * 0.25, -h * 0.47)
    c.bezierCurveTo(w * 0.35, -h * 0.38, w * 0.35, -h * 0.29, w * 0.42, -h * 0.25)
    c.bezierCurveTo(w * 0.55, -h * 0.29, w * 0.58, -h * 0.31, w * 0.56, -h * 0.35)
    c.bezierCurveTo(w * 1.35, -h * 0.2, w * 1.15, -h * 0.08, w * 0.75, 0)
    c.fill()
    c.restore()
  }
  flame(col.red, 1)
  flame('#f07f24', 0.72)
  flame(col.cream, 0.4)
  c.fillStyle = col.black
  c.beginPath()
  c.moveTo(-w * 0.62, cup + h * 0.05)
  c.lineTo(w * 0.62, cup + h * 0.05)
  c.lineTo(w * 0.16, 0)
  c.lineTo(-w * 0.16, 0)
  c.fill()
  c.fillStyle = col.blue
  c.beginPath()
  c.roundRect(-w * 0.85, cup - h * 0.01, w * 1.7, h * 0.075, h * 0.03)
  c.fill()
  c.restore()
}

/* ---------- the four designs ---------- */

export const BUILTINS: BuiltinDesign[] = [
  {
    id: 'ceremony',
    name: 'Opening Ceremony',
    radius: 14,
    back(c, f, band) {
      c.fillStyle = col.cream
      c.fillRect(0, 0, f.w, f.h)
      // Five streamers sweep through the frame and gather under the title.
      const t = Math.min(f.w, f.h) * 0.021
      c.lineCap = 'butt'
      c.lineWidth = t + 1
      FIVE.forEach((color, i) => {
        const d = i * t
        c.strokeStyle = color
        c.beginPath()
        c.moveTo(-20, f.h - band.h * 0.34 + d)
        c.bezierCurveTo(f.w * 0.28, f.h - band.h * 0.02 + d - t * 2, f.w * 0.62, f.h - t * 1.2 + d - t * 3.4, f.w + 20, f.h - band.h * 0.42 + d)
        c.stroke()
        // Corner sweep, top right.
        c.beginPath()
        c.moveTo(f.w * 0.56 + d * 1.4, -10)
        c.quadraticCurveTo(f.w - t * 4.6 + d, t * 4.6 - d, f.w + 10, f.h * 0.34 - d * 1.4)
        c.stroke()
        // Corner sweep, left edge.
        c.beginPath()
        c.moveTo(-10, f.h * 0.3 + d * 1.4)
        c.quadraticCurveTo(t * 4.4 - d, f.h * 0.48, -10, f.h * 0.66 - d * 1.4)
        c.stroke()
      })
      const rand = random(7)
      for (let i = 0; i < 70; i++) {
        const onBand = i % 2 === 0
        c.save()
        c.translate(rand() * f.w, onBand ? band.y + rand() * band.h * 0.5 : rand() * band.y)
        c.rotate(rand() * 6)
        c.fillStyle = FIVE[i % 5]
        c.globalAlpha = onBand ? 0.4 : 1
        c.fillRect(0, 0, t * 0.75, t * 0.36)
        c.restore()
      }
      const strip = f.id === 'strip'
      const box = { x: f.w * 0.07, y: band.y + band.h * 0.07, w: f.w * 0.86, h: band.h * (strip ? 0.58 : 0.55) }
      // Clear a calm patch behind the title.
      const glow = c.createRadialGradient(0, 0, 0, 0, 0, 1)
      glow.addColorStop(0.55, col.cream)
      glow.addColorStop(1, `${col.cream}00`)
      c.save()
      c.translate(f.w / 2, box.y + box.h / 2)
      c.scale(f.w * 0.52, box.h * 0.66)
      c.fillStyle = glow
      c.fillRect(-1, -1, 2, 2)
      c.restore()
      eventText(c, box, { font: SPORT, color: col.black, subColor: col.blue, upper: true, spacing: 0.01 })
    },
  },
  {
    id: 'medal',
    name: 'Gold Medal',
    radius: 0,
    back(c, f, band) {
      c.fillStyle = col.navy
      c.fillRect(0, 0, f.w, f.h)
      c.strokeStyle = col.gold
      const inset = Math.min(f.w, f.h) * 0.02
      c.lineWidth = 3
      c.strokeRect(inset, inset, f.w - inset * 2, f.h - inset * 2)
      for (const o of f.openings) {
        c.lineWidth = 14
        roundRect(c, o, 0)
        c.stroke()
      }
      if (f.id === 'strip') {
        medal(c, f.w / 2, band.y + band.h * 0.36, band.h * 0.115)
        laurel(c, f.w / 2 - 16, band.y + band.h * 0.53, band.h * 0.4, 1)
        laurel(c, f.w / 2 + 16, band.y + band.h * 0.53, band.h * 0.4, -1)
        eventText(c, { x: 60, y: band.y + band.h * 0.57, w: f.w - 120, h: band.h * 0.33 }, { font: CLASSIC, color: col.cream, subColor: col.gold })
        return
      }
      const s = band.h * 0.66
      const cy = band.y + band.h * 0.82
      const side = f.w * 0.075 + s * 0.36
      laurel(c, side, cy, s, 1)
      laurel(c, f.w - side, cy, s, -1)
      const left = side + s * 0.32
      eventText(c, { x: left, y: band.y + band.h * 0.14, w: f.w - left * 2, h: band.h * 0.68 }, { font: CLASSIC, color: col.cream, subColor: col.gold })
    },
    front(c, f, band) {
      if (f.id !== 'strip') medal(c, f.w / 2, band.y - f.h * 0.012, Math.min(f.w, f.h) * 0.036)
    },
  },
  {
    id: 'track',
    name: 'Track Day',
    radius: 34,
    back(c, f, band) {
      c.fillStyle = col.track
      c.fillRect(0, 0, f.w, f.h)
      const rand = random(3)
      c.fillStyle = 'rgba(0,0,0,.07)'
      for (let i = 0; i < 2600; i++) c.fillRect(rand() * f.w, rand() * f.h, 3, 3)
      // Lane lines run round the photos like a stadium track.
      const all: Rect = {
        x: Math.min(...f.openings.map((o) => o.x)),
        y: Math.min(...f.openings.map((o) => o.y)),
        w: Math.max(...f.openings.map((o) => o.x + o.w)) - Math.min(...f.openings.map((o) => o.x)),
        h: band.y - Math.min(...f.openings.map((o) => o.y)),
      }
      const gap = all.x / 3.4
      c.strokeStyle = col.cream
      c.lineWidth = Math.max(4, gap * 0.2)
      for (let i = 0; i < 4; i++) {
        roundRect(c, all, 34, gap * 0.45 + i * gap)
        c.stroke()
      }
      // The title sits between the lanes and the finish line.
      const wide = f.w > f.h
      const n = f.id === 'strip' ? 20 : wide ? 90 : 48
      const q = f.w / n
      const top = band.y + gap * (wide ? 0.95 : 3.75)
      const bottom = f.h - q * 2
      const w = f.w * (f.id === 'strip' ? 0.9 : 0.86)
      const pad = (bottom - top) * 0.1
      c.fillStyle = col.track
      c.fillRect(0, top, f.w, f.h - top)
      eventText(c, { x: (f.w - w) / 2, y: top + pad, w, h: bottom - top - pad * 2 }, { font: SPORT, color: col.cream, subColor: '#ffe3a3', upper: true, italic: true })
      // Checkered finish line.
      for (let row = 0; row < 2; row++)
        for (let i = 0; i < n; i++) {
          c.fillStyle = (i + row) % 2 ? col.cream : col.black
          c.fillRect(i * q, f.h - q * (2 - row), q + 0.5, q + 0.5)
        }
    },
  },
  {
    id: 'torch',
    name: 'Torch Relay',
    radius: 14,
    back(c, f, band) {
      c.fillStyle = col.yellow
      c.fillRect(0, 0, f.w, f.h)
      const strip = f.id === 'strip'
      const th = band.h * (strip ? 0.46 : 0.86)
      const tx = strip ? f.w / 2 : f.w * 0.105
      const ty = strip ? band.y + band.h * 0.5 : band.y + band.h * 0.94
      c.fillStyle = '#ffd169'
      const reach = Math.hypot(f.w, f.h)
      for (let i = 0; i < 24; i += 2) {
        const a = (i / 24) * Math.PI * 2
        c.beginPath()
        c.moveTo(tx, ty - th * 0.65)
        c.arc(tx, ty - th * 0.65, reach, a, a + Math.PI / 12)
        c.fill()
      }
      for (const o of f.openings) {
        roundRect(c, o, 14, 9)
        c.fillStyle = col.cream
        c.fill()
      }
      torch(c, tx, ty, th)
      const box = strip
        ? { x: 40, y: band.y + band.h * 0.53, w: f.w - 80, h: band.h * 0.41 }
        : { x: f.w * 0.19, y: band.y + band.h * 0.16, w: f.w * 0.74, h: band.h * 0.7 }
      eventText(c, box, { font: SPORT, color: col.black, subColor: col.black, upper: true })
    },
    front(c, f) {
      // Bunting along the top.
      const n = f.id === 'strip' ? 9 : f.w > 1500 ? 23 : 15
      const w = f.w / n
      const sag = (x: number) => 10 + Math.sin((x / f.w) * Math.PI) * 12
      for (let i = 0; i < n; i++) {
        c.fillStyle = FIVE[i % 5] === col.yellow ? col.cream : FIVE[i % 5]
        c.beginPath()
        c.moveTo(i * w + 3, sag(i * w))
        c.lineTo((i + 1) * w - 3, sag((i + 1) * w))
        c.lineTo((i + 0.5) * w, sag((i + 0.5) * w) + w * 0.92)
        c.fill()
      }
      c.strokeStyle = col.black
      c.lineWidth = 5
      c.beginPath()
      for (let x = 0; x <= f.w; x += 20) c.lineTo(x, sag(x))
      c.stroke()
    },
  },
]

let fonts: Promise<unknown> | undefined

export async function drawBuiltin(designId: string, formatId: FormatId): Promise<HTMLCanvasElement> {
  fonts ??= Promise.all(
    [`700 40px ${SPORT}`, `600 40px ${SPORT}`, `italic 700 40px ${SPORT}`, `italic 600 40px ${SPORT}`, `40px ${CLASSIC}`]
      .map((f) => document.fonts.load(f, event.title + eventLine)),
  )
  await fonts
  const design = BUILTINS.find((d) => d.id === designId) ?? BUILTINS[0]
  const f = FORMATS[formatId]
  const canvas = document.createElement('canvas')
  canvas.width = f.w
  canvas.height = f.h
  const c = canvas.getContext('2d', { willReadFrequently: true })!
  const band = bandOf(f)
  design.back(c, f, band)
  cutOpenings(c, f.openings, design.radius)
  design.front?.(c, f, band)
  return canvas
}

export function cutOpenings(c: C, openings: Rect[], radius = 0) {
  c.save()
  c.globalCompositeOperation = 'destination-out'
  c.fillStyle = '#000'
  for (const o of openings) {
    roundRect(c, o, radius)
    c.fill()
  }
  c.restore()
}

/** Plain white frame with see-through photo areas, ready to decorate in any image editor. */
export function drawTemplate(formatId: FormatId): HTMLCanvasElement {
  const f = FORMATS[formatId]
  const canvas = document.createElement('canvas')
  canvas.width = f.w
  canvas.height = f.h
  const c = canvas.getContext('2d')!
  c.fillStyle = '#ffffff'
  c.fillRect(0, 0, f.w, f.h)
  cutOpenings(c, f.openings)
  return canvas
}
