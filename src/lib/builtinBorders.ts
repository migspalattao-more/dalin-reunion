import familyArt from '../assets/family-strip.png'
import stripArt from '../assets/fun-run-strip.png'
import { borderText, event } from './event'
import { FORMATS, type Format } from './formats'
import { RUNNERS } from './runners'
import type { FormatId, Rect } from './types'

type C = CanvasRenderingContext2D
const NAVY = '#0b1f4f'
const BLUE = '#0f4fb3'
const RED = '#dc1f2b'
const GOLD = '#e3a81c'
const BLACK = '#23262b'
const GREEN = '#11713a'
const CREAM = '#fff8e6'
const FIVE = [BLUE, GOLD, BLACK, RED, GREEN]
const SLAB = '"Alfa Slab One"'
const SPORT = 'Kanit'
const SERIF = '"Libre Baskerville"'
const SCRIPT = '"Kaushan Script"'

export interface BuiltinDesign {
  id: string
  name: string
  openings: (f: Format) => Rect[]
  back: (c: C, f: Format) => void
  /** Finished artwork used for one format instead of drawing it. */
  art?: Partial<Record<FormatId, { url: string; over: (c: C) => void }>>
}

/* ---------- photo areas ---------- */

const r = (x: number, y: number, w: number, h: number): Rect => ({ x, y, w, h })

/** Title above the photos on tall prints, and below them on wide prints. */
const TITLE_TOP: Record<FormatId, Rect[]> = {
  strip: [r(45, 303, 510, 340), r(45, 673, 510, 340), r(45, 1043, 510, 340)],
  'single-p': [r(75, 330, 1050, 1285)],
  'triple-p': [r(75, 330, 1050, 690), r(75, 1048, 511, 567), r(614, 1048, 511, 567)],
  'single-l': [r(90, 60, 1620, 905)],
  'triple-l': [r(90, 60, 1040, 905), r(1158, 60, 552, 439), r(1158, 526, 552, 439)],
}
const up = (list: Rect[], by: number) => list.map((o) => ({ ...o, y: o.y - by }))
/** The same photo areas moved up, with the title underneath. */
const TITLE_BOTTOM: Record<FormatId, Rect[]> = {
  ...TITLE_TOP,
  strip: up(TITLE_TOP.strip, 243),
  'single-p': up(TITLE_TOP['single-p'], 255),
  'triple-p': up(TITLE_TOP['triple-p'], 255),
}
/** A shorter title above, and room for the family silhouette and motto below. */
const FAMILY: Record<FormatId, Rect[]> = {
  ...TITLE_TOP,
  strip: [r(45, 316, 510, 325), r(45, 667, 510, 325), r(45, 1018, 510, 325)],
  'single-p': [r(75, 285, 1050, 1225)],
  'triple-p': [r(75, 285, 1050, 660), r(75, 973, 511, 537), r(614, 973, 511, 537)],
}
const FAMILY_ART_STRIP = [r(36, 404, 525, 306), r(36, 732, 525, 300), r(36, 1054, 525, 305)]
const ART_STRIP = [r(45, 303, 510, 348), r(45, 677, 510, 340), r(45, 1043, 510, 341)]

const isWide = (f: Format) => f.w > f.h
const bottomOf = (list: Rect[]) => Math.max(...list.map((o) => o.y + o.h))

/* ---------- drawing helpers ---------- */

function random(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
}

function gold(c: C, x0: number, y0: number, x1: number, y1: number) {
  const g = c.createLinearGradient(x0, y0, x1, y1)
  ;['#b57a0e', '#f8d86f', '#d99c17', '#ffeaa6', '#c88b12', '#a66c0a'].forEach((color, i) => g.addColorStop(i / 5, color))
  return g
}

function roundRect(c: C, o: Rect, radius: number, grow = 0) {
  c.beginPath()
  c.roundRect(o.x - grow, o.y - grow, o.w + grow * 2, o.h + grow * 2, Math.max(0, radius + grow))
}

function frames(c: C, list: Rect[], color?: string) {
  for (const o of list) {
    c.save()
    c.shadowColor = 'rgba(10,20,50,.35)'
    c.shadowBlur = 14
    c.shadowOffsetY = 4
    roundRect(c, o, 16, 11)
    c.fillStyle = color ?? gold(c, o.x, o.y, o.x + o.w * 0.4, o.y + o.h)
    c.fill()
    c.restore()
    roundRect(c, o, 16, 11)
    c.strokeStyle = color ? 'rgba(10,20,50,.25)' : '#fff3c4'
    c.lineWidth = 2
    c.stroke()
    roundRect(c, o, 16, 1)
    c.strokeStyle = '#8f5f0a'
    c.stroke()
  }
}

function rays(c: C, f: Format, x: number, y: number, color: string, count = 36) {
  const reach = Math.hypot(f.w, f.h)
  c.fillStyle = color
  for (let i = 0; i < count; i += 2) {
    const a = (i / count) * Math.PI * 2 + 0.06
    c.beginPath()
    c.moveTo(x, y)
    c.arc(x, y, reach, a, a + (Math.PI * 2) / count)
    c.fill()
  }
}

function confetti(c: C, f: Format, n: number, seed: number, colors: string[], from = 0, to = f.h) {
  const rand = random(seed)
  const s = 15
  for (let i = 0; i < n; i++) {
    const x = rand() * f.w
    const y = from + rand() * (to - from)
    const logoBox = headerBox(f)
    // Keep the logo area clear.
    if (!isWide(f) && y < 300 && x > logoBox.x - 20 && x < logoBox.x + logoBox.w + 20) continue
    c.save()
    c.translate(x, y)
    c.rotate(rand() * 6)
    c.scale(0.8 + rand() * 0.7, 0.8 + rand() * 0.7)
    c.fillStyle = colors[i % colors.length]
    c.beginPath()
    c.moveTo(-s, -s * 0.45)
    c.quadraticCurveTo(0, -s * 0.9, s, -s * 0.35)
    c.lineTo(s, s * 0.45)
    c.quadraticCurveTo(0, -s * 0.1, -s, s * 0.4)
    c.fill()
    c.restore()
  }
}

/** Five ribbons that start wide at the side of the print and meet at a point. */
function ribbons(c: C, f: Format, side: 'left' | 'right', y: number, width: number, height: number, drop: number) {
  c.save()
  if (side === 'right') {
    c.translate(f.w, 0)
    c.scale(-1, 1)
  }
  const edge = (i: number) => y + (height * i) / 5
  const tip = (i: number) => ({ x: width + i * 1.5, y: y + drop + i * 4 })
  const curve = (i: number, back: boolean) => {
    const t = tip(i)
    const a = { x: width * 0.42, y: edge(i) + (drop - (height * i) / 5) * 0.16 }
    const b = { x: width * 0.74, y: edge(i) + (drop - (height * i) / 5) * 0.52 }
    if (back) c.bezierCurveTo(b.x, b.y, a.x, a.y, -4, edge(i))
    else c.bezierCurveTo(a.x, a.y, b.x, b.y, t.x, t.y)
  }
  FIVE.forEach((color, i) => {
    c.beginPath()
    c.moveTo(-4, edge(i))
    curve(i, false)
    c.lineTo(tip(i + 1).x, tip(i + 1).y)
    curve(i + 1, true)
    c.closePath()
    c.fillStyle = color
    c.fill()
    const shade = c.createLinearGradient(0, 0, width, 0)
    shade.addColorStop(0, 'rgba(0,0,0,.28)')
    shade.addColorStop(0.35, 'rgba(255,255,255,.2)')
    shade.addColorStop(0.7, 'rgba(0,0,0,.05)')
    shade.addColorStop(1, 'rgba(0,0,0,.25)')
    c.fillStyle = shade
    c.fill()
    c.strokeStyle = CREAM
    c.lineWidth = 3
    c.stroke()
  })
  c.restore()
}

function leaf(c: C, x: number, y: number, angle: number, length: number) {
  c.save()
  c.translate(x, y)
  c.rotate(angle)
  c.beginPath()
  c.moveTo(0, 0)
  c.bezierCurveTo(length * 0.25, -length * 0.3, length * 0.7, -length * 0.26, length, 0)
  c.bezierCurveTo(length * 0.7, length * 0.2, length * 0.25, length * 0.24, 0, 0)
  c.fillStyle = gold(c, 0, -length * 0.25, length, length * 0.25)
  c.fill()
  c.strokeStyle = '#9a660c'
  c.lineWidth = Math.max(1, length * 0.03)
  c.stroke()
  c.beginPath()
  c.moveTo(length * 0.08, 0)
  c.lineTo(length * 0.8, 0)
  c.stroke()
  c.restore()
}

/** A pair of laurel branches around a circle. */
function laurels(c: C, x: number, y: number, radius: number, size: number, count = 8) {
  for (const side of [1, -1]) {
    c.save()
    c.translate(x, y)
    c.scale(side, 1)
    c.beginPath()
    c.arc(0, 0, radius, Math.PI * 0.56, Math.PI * 1.2)
    c.strokeStyle = '#b57a0e'
    c.lineWidth = size * 0.07
    c.stroke()
    for (let i = 0; i < count; i++) {
      const a = Math.PI * (0.58 + (i / (count - 1)) * 0.6)
      const s = size * (1 - i * 0.045)
      leaf(c, Math.cos(a) * radius, Math.sin(a) * radius, a + Math.PI / 2 - 0.62, s)
      leaf(c, Math.cos(a) * radius, Math.sin(a) * radius, a + Math.PI / 2 + 0.55, s * 0.92)
    }
    const end = Math.PI * 1.2
    leaf(c, Math.cos(end) * radius, Math.sin(end) * radius, end + Math.PI / 2, size * 0.85)
    c.restore()
  }
}

function runners(c: C, who: keyof typeof RUNNERS, x: number, ground: number, height: number, color = NAVY) {
  const art = RUNNERS[who]
  const k = height / art.h
  c.save()
  c.translate(x - (art.w * k) / 2, ground - height)
  c.scale(k, k)
  c.fillStyle = color
  c.fill(new Path2D(art.path), 'evenodd')
  c.restore()
}

/** Navy hill with a gold edge along the bottom. */
function hill(c: C, f: Format, crest: number, edge: number, from = NAVY, to = '#071538') {
  const shape = () => {
    c.beginPath()
    c.moveTo(-20, edge)
    c.quadraticCurveTo(f.w / 2, crest * 2 - edge, f.w + 20, edge)
    c.lineTo(f.w + 20, f.h + 20)
    c.lineTo(-20, f.h + 20)
    c.closePath()
  }
  shape()
  const g = c.createLinearGradient(0, crest, 0, f.h)
  g.addColorStop(0, from)
  g.addColorStop(1, to)
  c.fillStyle = g
  c.fill()
  c.beginPath()
  c.moveTo(-20, edge)
  c.quadraticCurveTo(f.w / 2, crest * 2 - edge, f.w + 20, edge)
  c.strokeStyle = gold(c, 0, 0, f.w, 0)
  c.lineWidth = Math.min(f.w, f.h) * 0.013
  c.stroke()
}

/* ---------- lettering ---------- */

const font = (px: number, family: string, style = '') => `${style} ${px}px ${family}`.trim()
const TEXT_FONT = (px: number) => font(px, SERIF, '700')

/** One centered line, made smaller if needed to fit. Returns the size used. */
function line(c: C, text: string, x: number, y: number, px: number, maxW: number, color: string | CanvasGradient, make = TEXT_FONT) {
  c.font = make(100)
  const size = Math.min(px, (maxW / c.measureText(text).width) * 100)
  c.font = make(size)
  c.fillStyle = color
  c.textAlign = 'center'
  c.textBaseline = 'alphabetic'
  c.fillText(text, x, y)
  return size
}

function outlined(c: C, text: string, x: number, y: number, fill: string | CanvasGradient, edge: number, inner = CREAM) {
  c.lineJoin = 'round'
  c.strokeStyle = '#a66c0a'
  c.lineWidth = edge * 2.5
  c.strokeText(text, x, y + edge * 0.35)
  c.strokeStyle = '#f3c84e'
  c.lineWidth = edge * 2
  c.strokeText(text, x, y)
  c.strokeStyle = inner
  c.lineWidth = edge
  c.strokeText(text, x, y)
  c.fillStyle = fill
  c.fillText(text, x, y)
}

function banner(c: C, x: number, y: number, w: number, h: number, text: string) {
  const tail = h * 0.95
  c.strokeStyle = '#f3c84e'
  c.lineWidth = h * 0.06
  c.lineJoin = 'miter'
  for (const side of [-1, 1]) {
    c.beginPath()
    c.moveTo(x + side * (w / 2 - tail * 0.5), y + h * 0.25)
    c.lineTo(x + side * (w / 2 + tail), y + h * 0.25)
    c.lineTo(x + side * (w / 2 + tail * 0.55), y + h * 0.75)
    c.lineTo(x + side * (w / 2 + tail), y + h * 1.25)
    c.lineTo(x + side * (w / 2 - tail * 0.5), y + h * 1.25)
    c.closePath()
    c.fillStyle = '#071538'
    c.fill()
    c.stroke()
  }
  c.fillStyle = NAVY
  c.fillRect(x - w / 2, y, w, h)
  c.strokeRect(x - w / 2, y, w, h)
  for (const side of [-1, 1]) star(c, x + side * (w / 2 - h * 0.55), y + h * 0.5, h * 0.27)
  c.letterSpacing = `${h * 0.035}px`
  line(c, text, x, y + h * 0.68, h * 0.54, w - h * 2.1, CREAM)
  c.letterSpacing = '0px'
}

function star(c: C, x: number, y: number, s: number) {
  c.beginPath()
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5
    c.lineTo(x + Math.cos(a) * s * (i % 2 ? 0.42 : 1), y + Math.sin(a) * s * (i % 2 ? 0.42 : 1))
  }
  c.closePath()
  c.fillStyle = '#ffd45e'
  c.fill()
}

const vertical = (c: C, y0: number, y1: number, a: string, b: string) => {
  const g = c.createLinearGradient(0, y0, 0, y1)
  g.addColorStop(0, a)
  g.addColorStop(1, b)
  return g
}

/**
 * The event logo, drawn in its own units and then scaled into the box.
 * wide puts everything on one line for landscape prints.
 */
function logo(c: C, box: Rect, o: { wide?: boolean; dark?: boolean; date?: boolean; familyOnly?: boolean; tagline?: boolean } = {}) {
  const t = borderText
  const family = t.family.toUpperCase()
  const [first, second] = [t.first.toUpperCase(), t.second.toUpperCase()]
  if (o.familyOnly) return familyLogo(c, box, o)
  const slab = font(150, SLAB)
  const sport = (px: number) => font(px, SPORT, 'italic 900')
  const big = o.wide ? 205 : 250
  c.font = slab
  const familyW = c.measureText(family).width
  c.font = sport(big)
  const firstW = c.measureText(first).width
  const secondW = c.measureText(second).width
  const gap = big * 0.12
  const runW = firstW + gap + secondW
  const w = (o.wide ? familyW + 70 + runW : Math.max(familyW, runW)) + 90
  const lines = [event.dateText, event.place].filter(Boolean).join('  \u00b7  ')
  const h = (o.wide ? 306 : 560) + (o.date && lines ? 66 : 0)
  const k = Math.min(box.w / w, box.h / h)
  c.save()
  c.translate(box.x + box.w / 2, box.y + (box.h - h * k) / 2)
  c.scale(k, k)
  c.textAlign = 'left'
  c.textBaseline = 'alphabetic'
  const inner = o.dark ? '#071538' : CREAM
  const familyFill = (y: number) => (o.dark ? vertical(c, y - 110, y, '#ffffff', '#ffe9b0') : vertical(c, y - 110, y, '#173a86', '#081a45'))
  const run = (x: number, y: number) => {
    // Speed lines
    c.fillStyle = RED
    for (let i = 0; i < 4; i++) {
      c.beginPath()
      c.moveTo(x - 78 + i * 12, y - big * (0.5 - i * 0.125))
      c.lineTo(x + 14 - i * 6, y - big * (0.53 - i * 0.125))
      c.lineTo(x + 12 - i * 6, y - big * (0.485 - i * 0.125))
      c.fill()
    }
    c.font = sport(big)
    outlined(c, first, x, y, vertical(c, y - big * 0.7, y, '#1c6bdc', '#0a2f7d'), 13)
    outlined(c, second, x + firstW + gap, y, vertical(c, y - big * 0.7, y, '#f5333b', '#b80f1b'), 13)
  }
  const the = (x: number, y: number) => {
    line(c, t.the.toUpperCase(), x, y, 48, 400, o.dark ? CREAM : NAVY)
    c.strokeStyle = GOLD
    c.lineWidth = 4
    for (const s of [-1, 1]) {
      c.beginPath()
      c.moveTo(x + s * 85, y - 15)
      c.lineTo(x + s * 185, y - 15)
      c.stroke()
    }
    c.textAlign = 'left'
  }
  let y: number
  if (o.wide) {
    const x = -w / 2 + 45
    the(x + familyW / 2, 44)
    c.font = slab
    outlined(c, family, x, 190, familyFill(190), 11, inner)
    run(x + familyW + 70, 190)
    y = 224
    banner(c, 0, y, Math.min(w * 0.66, 1150), 66, t.banner.toUpperCase())
    y += 82
  } else {
    the(0, 46)
    c.font = slab
    outlined(c, family, -familyW / 2, 196, familyFill(196), 11, inner)
    run(-runW / 2, 392)
    y = 422
    banner(c, 0, y, Math.max(familyW, runW) * 0.92, 72, t.banner.toUpperCase())
    y += 138
    line(c, t.tagline, 0, y - 6, 66, w * 0.86, o.dark ? '#ffe39a' : NAVY, (px) => font(px, SCRIPT))
  }
  if (o.date && lines) line(c, lines, 0, y + (o.wide ? 50 : 54), 42, w * 0.98, o.dark ? CREAM : NAVY)
  c.restore()
}

/** The logo without the event name: family, banner and tagline. */
function familyLogo(c: C, box: Rect, o: { dark?: boolean; date?: boolean; tagline?: boolean }) {
  const t = borderText
  const family = t.family.toUpperCase()
  const lines = [event.dateText, event.place].filter(Boolean).join('  \u00b7  ')
  const tagline = o.tagline !== false
  c.font = font(170, SLAB)
  c.letterSpacing = '0px'
  const textW = c.measureText(family).width
  const w = textW + 130
  const h = 322 + (tagline ? 86 : 0) + (o.date && lines ? 60 : 0)
  const k = Math.min(box.w / w, box.h / h)
  c.save()
  c.translate(box.x + box.w / 2, box.y + (box.h - h * k) / 2)
  c.scale(k, k)
  line(c, t.the.toUpperCase(), 0, 50, 56, 400, o.dark ? CREAM : NAVY)
  c.strokeStyle = GOLD
  c.lineWidth = 4
  for (const s of [-1, 1]) {
    c.beginPath()
    c.moveTo(s * 100, 32)
    c.lineTo(s * 230, 32)
    c.stroke()
  }
  c.font = font(170, SLAB)
  c.textAlign = 'left'
  outlined(c, family, -textW / 2, 212, o.dark ? vertical(c, 90, 212, '#ffffff', '#ffe9b0') : vertical(c, 90, 212, '#173a86', '#081a45'), 12, o.dark ? '#071538' : CREAM)
  banner(c, 0, 240, textW * 0.94, 72, t.banner.toUpperCase())
  let y = 322
  if (tagline) {
    y += 78
    line(c, t.tagline, 0, y - 4, 70, w * 0.84, o.dark ? '#ffe39a' : NAVY, (px) => font(px, SCRIPT))
  }
  if (o.date && lines) line(c, lines, 0, y + 54, 40, w, o.dark ? CREAM : NAVY)
  c.restore()
}

interface GroundStyle {
  people: string
  band: string
  below: string
  dark?: boolean
}

/** Curved ribbon with the family motto, standing in for the ground under the silhouettes. */
function mottoBand(c: C, f: Format, crest: number, thick: number, style: GroundStyle) {
  const R0 = f.w * 1.9
  const cx = f.w / 2
  const cy = crest + R0
  const circle = (radius: number) => {
    c.beginPath()
    c.arc(cx, cy, radius, Math.PI * 1.3, Math.PI * 1.7)
  }
  circle(R0)
  c.lineTo(f.w + 50, f.h + 50)
  c.lineTo(-50, f.h + 50)
  c.fillStyle = style.below
  c.fill()
  circle(R0 - thick / 2)
  c.strokeStyle = style.band
  c.lineWidth = thick
  c.stroke()
  c.strokeStyle = gold(c, 0, 0, f.w, 0)
  c.lineWidth = thick * 0.14
  for (const edge of [0, thick]) {
    circle(R0 - edge)
    c.stroke()
  }

  const text = borderText.motto.map((m) => m.toUpperCase())
  const radius = R0 - thick * 0.67
  let px = thick * 0.46
  const starW = () => px * 2.1
  const width = () => {
    c.font = TEXT_FONT(px)
    return text.reduce((n, m) => n + c.measureText(m).width, 0) + starW() * (text.length - 1)
  }
  px *= Math.min(1, (f.w * 0.92) / width())
  let at = -width() / 2
  c.textAlign = 'center'
  c.textBaseline = 'alphabetic'
  const place = (advance: number, draw: () => void) => {
    c.save()
    c.translate(cx, cy)
    c.rotate((at + advance / 2) / radius)
    c.translate(0, -radius)
    draw()
    c.restore()
    at += advance
  }
  text.forEach((m, i) => {
    if (i) place(starW(), () => star(c, 0, -px * 0.36, px * 0.55))
    for (const letter of m) {
      c.font = TEXT_FONT(px)
      place(c.measureText(letter).width, () => {
        c.fillStyle = CREAM
        c.fillText(letter, 0, 0)
      })
    }
  })
}

function people(c: C, x: number, ground: number, height: number, color: string) {
  runners(c, 'family', x, ground, height, color)
}

/** Family silhouette, motto and date for the family designs. */
function familyFooter(c: C, f: Format, list: Rect[], style: GroundStyle) {
  const lines = [event.dateText, event.place].filter(Boolean)
  if (isWide(f)) {
    const top = bottomOf(list) + 11
    for (const x of [235, f.w - 235]) people(c, x, f.h - 8, 158, style.people)
    c.fillStyle = style.below
    c.fillRect(0, f.h - 24, f.w, 24)
    c.fillStyle = gold(c, 0, 0, f.w, 0)
    c.fillRect(0, f.h - 30, f.w, 9)
    logo(c, { x: 450, y: top + 4, w: f.w - 900, h: f.h - top - 40 }, { dark: style.dark, date: true, familyOnly: true, tagline: false })
    return
  }
  const strip = f.id === 'strip'
  const crest = f.h - (strip ? 184 : 170)
  const tall = strip ? 196 : 118
  if (!strip) for (const x of [215, f.w - 215]) people(c, x, crest + 62, tall * 0.94, style.people)
  people(c, f.w / 2, crest + tall * 0.13, tall, style.people)
  mottoBand(c, f, crest, strip ? 62 : 56, style)
  const sizes = strip ? [29, 22] : [32, 25]
  const base = strip ? [f.h - 66, f.h - 32] : [f.h - 58, f.h - 26]
  lines.forEach((text, i) => line(c, text, f.w / 2, base[i], sizes[i], f.w * 0.93, i ? '#ffe39a' : CREAM))
}

const familyBox = (f: Format): Rect => (f.id === 'strip' ? { x: 40, y: 16, w: 520, h: 280 } : { x: 190, y: 12, w: 820, h: 256 })

function firework(c: C, x: number, y: number, size: number, color: string, seed: number) {
  const rand = random(seed)
  c.lineCap = 'round'
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + rand() * 0.1
    const reach = size * (0.72 + rand() * 0.28)
    const g = c.createLinearGradient(x, y, x + Math.cos(a) * reach, y + Math.sin(a) * reach)
    g.addColorStop(0, `${color}00`)
    g.addColorStop(0.5, color)
    g.addColorStop(1, '#fff3c4')
    c.strokeStyle = g
    c.lineWidth = size * 0.022
    c.beginPath()
    c.moveTo(x + Math.cos(a) * size * 0.16, y + Math.sin(a) * size * 0.16)
    c.lineTo(x + Math.cos(a) * reach, y + Math.sin(a) * reach)
    c.stroke()
    c.beginPath()
    c.arc(x + Math.cos(a) * reach, y + Math.sin(a) * reach, size * 0.025, 0, 7)
    c.fillStyle = '#fff3c4'
    c.fill()
  }
  c.lineCap = 'butt'
}

/** A string of cut-paper fiesta flags. */
function flags(c: C, x0: number, y0: number, x1: number, y1: number, sag: number, n: number, colors: string[]) {
  const point = (t: number) => ({ x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t + Math.sin(t * Math.PI) * sag })
  c.strokeStyle = NAVY
  c.lineWidth = 4
  c.beginPath()
  for (let i = 0; i <= 40; i++) c.lineTo(point(i / 40).x, point(i / 40).y)
  c.stroke()
  for (let i = 0; i < n; i++) {
    const a = point((i + 0.08) / n)
    const b = point((i + 0.92) / n)
    const w = Math.hypot(b.x - a.x, b.y - a.y)
    c.save()
    c.translate(a.x, a.y)
    c.rotate(Math.atan2(b.y - a.y, b.x - a.x))
    c.fillStyle = colors[i % colors.length]
    c.beginPath()
    c.moveTo(0, 0)
    c.lineTo(w, 0)
    c.lineTo(w, w * 1.25)
    c.lineTo(w / 2, w * 0.92)
    c.lineTo(0, w * 1.25)
    c.fill()
    c.restore()
  }
}

function wrap(text: string, count: number): string[] {
  const words = text.split(/\s+/)
  if (count <= 1 || words.length < 2) return [words.join(' ')]
  let best = [words.join(' ')]
  let size = Infinity
  for (let i = 1; i <= words.length - count + 1; i++) {
    const option = [words.slice(0, i).join(' '), ...wrap(words.slice(i).join(' '), count - 1)]
    const longest = Math.max(...option.map((l) => l.length))
    if (longest < size) [best, size] = [option, longest]
  }
  return best
}

/** Event name and date, written inside a medal of radius r2. */
function medalText(c: C, x: number, y: number, r2: number) {
  const words = event.title.split(/\s+/).length
  const title = wrap(event.title, words > 2 ? 2 : words)
  const size = r2 * 0.3
  let at = y - (event.dateText ? r2 * 0.24 : -r2 * 0.02) - ((title.length - 1) * size * 1.12) / 2
  for (const text of title) {
    line(c, text, x, at + size * 0.35, size, r2 * 1.55, NAVY)
    at += size * 1.15
  }
  if (!event.dateText) return
  c.fillStyle = NAVY
  c.fillRect(x - r2 * 0.72, y + r2 * 0.24, r2 * 1.44, Math.max(2, r2 * 0.018))
  line(c, event.dateText, x, y + r2 * 0.54, r2 * 0.25, r2 * 1.5, NAVY)
}

function medal(c: C, x: number, y: number, radius: number) {
  laurels(c, x, y, radius * 1.2, radius * 0.42)
  c.save()
  c.shadowColor = 'rgba(10,20,50,.4)'
  c.shadowBlur = 18
  const disc = (s: number, fill: string | CanvasGradient) => {
    c.beginPath()
    c.arc(x, y, radius * s, 0, 7)
    c.fillStyle = fill
    c.fill()
  }
  disc(1.14, gold(c, x - radius, y - radius, x + radius, y + radius))
  c.restore()
  disc(1.08, '#a66c0a')
  disc(1.065, gold(c, x + radius, y - radius, x - radius, y + radius))
  disc(0.97, '#a66c0a')
  const face = c.createRadialGradient(x, y - radius * 0.2, 0, x, y, radius)
  face.addColorStop(0, '#fffdf4')
  face.addColorStop(1, '#f7e8c4')
  disc(0.95, face)
  medalText(c, x, y, radius * 0.95)
}

/** Bottom of the print: medal on strips, date line on tall prints, logo on wide ones. */
function footer(c: C, f: Format, list: Rect[], dark = false) {
  const top = bottomOf(list) + 11
  const room = f.h - top
  const lines = [event.dateText, event.place].filter(Boolean)
  if (f.id === 'strip') {
    hill(c, f, f.h - 118, f.h - 90)
    runners(c, 'pairA', 62, f.h - 92, 124, dark ? '#ffd76a' : NAVY)
    runners(c, 'pairB', f.w - 62, f.h - 92, 118, dark ? '#ffd76a' : NAVY)
    medal(c, f.w / 2, top + (room - 50) * 0.49, 122)
    if (event.place) line(c, event.place, f.w / 2, f.h - 24, 27, f.w - 50, CREAM)
  } else if (isWide(f)) {
    const ground = f.h - 26
    hill(c, f, f.h - 24, f.h - 30)
    runners(c, 'pairA', 150, ground, 168, dark ? '#ffd76a' : NAVY)
    runners(c, 'pairB', f.w - 150, ground, 160, dark ? '#ffd76a' : NAVY)
    logo(c, { x: 265, y: top + 6, w: f.w - 530, h: room - 40 }, { wide: true, dark, date: true })
  } else {
    hill(c, f, f.h - 142, f.h - 74)
    runners(c, 'pairA', 105, f.h - 78, 100, dark ? '#ffd76a' : NAVY)
    runners(c, 'pairB', f.w - 105, f.h - 78, 98, dark ? '#ffd76a' : NAVY)
    lines.forEach((text, i) => line(c, text, f.w / 2, f.h - (lines.length > 1 ? 74 - i * 42 : 48), i ? 30 : 42, f.w * 0.72, i ? '#ffe39a' : CREAM))
  }
}

const headerBox = (f: Format): Rect => (f.id === 'strip' ? { x: 60, y: 12, w: 480, h: 276 } : { x: 190, y: 10, w: 820, h: 306 })

/** Logo, date and medal for the designs that have their title under the photos. */
function titleBelow(c: C, f: Format, list: Rect[], dark = false) {
  const top = bottomOf(list) + 11
  if (isWide(f)) logo(c, { x: 265, y: top + 6, w: f.w - 530, h: f.h - top - 22 }, { wide: true, dark, date: true })
  else if (f.id === 'strip') {
    logo(c, { x: 50, y: top + 18, w: 500, h: 285 }, { dark })
    medal(c, f.w / 2, f.h - 210, 108)
    if (event.place) line(c, event.place, f.w / 2, f.h - 16, 25, f.w - 60, dark ? CREAM : NAVY)
  } else logo(c, { x: 170, y: top + 12, w: f.w - 340, h: f.h - top - 34 }, { dark, date: true })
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
  flame(RED, 1)
  flame('#f07f24', 0.72)
  flame(CREAM, 0.4)
  c.fillStyle = NAVY
  c.beginPath()
  c.moveTo(-w * 0.62, cup + h * 0.05)
  c.lineTo(w * 0.62, cup + h * 0.05)
  c.lineTo(w * 0.16, 0)
  c.lineTo(-w * 0.16, 0)
  c.fill()
  c.fillStyle = BLUE
  c.beginPath()
  c.roundRect(-w * 0.85, cup - h * 0.01, w * 1.7, h * 0.075, h * 0.03)
  c.fill()
  c.restore()
}

/* ---------- the designs ---------- */

export const BUILTINS: BuiltinDesign[] = [
  {
    id: 'funrun',
    name: 'Family Fun Run',
    openings: (f) => (f.id === 'strip' ? ART_STRIP : TITLE_TOP[f.id]),
    // The family's own artwork, fitted to 2x6 in. The medal text comes from event.config.ts.
    art: {
      strip: {
        url: stripArt,
        over(c) {
          medalText(c, 300, 1551, 114)
          if (event.place) line(c, event.place, 300, 1762, 26, 540, CREAM)
        },
      },
    },
    back(c, f) {
      const list = this.openings(f)
      const sky = c.createLinearGradient(0, 0, 0, f.h * (isWide(f) ? 0.6 : 0.3))
      sky.addColorStop(0, '#2a7fe0')
      sky.addColorStop(0.45, '#a9d8fa')
      sky.addColorStop(1, '#fff6df')
      c.fillStyle = sky
      c.fillRect(0, 0, f.w, f.h)
      rays(c, f, f.w / 2, isWide(f) ? f.h * 0.4 : 170, 'rgba(255,255,255,.34)')
      if (!isWide(f)) {
        const glow = c.createRadialGradient(f.w / 2, 170, 60, f.w / 2, 170, f.w * 0.52)
        glow.addColorStop(0, 'rgba(255,250,235,1)')
        glow.addColorStop(0.6, 'rgba(255,250,235,.8)')
        glow.addColorStop(1, 'rgba(255,250,235,0)')
        c.fillStyle = glow
        c.fillRect(0, 0, f.w, 700)
      }
      const s = isWide(f) ? 0.8 : 1
      const h = f.h
      for (const side of ['left', 'right'] as const) {
        ribbons(c, f, side, h * 0.09, 210 * s, h * 0.1, h * 0.1)
        ribbons(c, f, side, h * 0.4, 150 * s, h * 0.13, h * 0.12)
        ribbons(c, f, side, h * (isWide(f) ? 0.66 : 0.74), 270 * s, h * 0.12, h * 0.15)
      }
      confetti(c, f, 90, 11, [BLUE, RED, GOLD, GOLD], 0, bottomOf(list) - 30)
      frames(c, list)
      if (!isWide(f)) logo(c, headerBox(f))
      footer(c, f, list)
    },
  },
  {
    id: 'champion',
    name: 'Champions Night',
    openings: (f) => TITLE_TOP[f.id],
    back(c, f) {
      const list = this.openings(f)
      c.fillStyle = vertical(c, 0, f.h, '#16357c', '#050d26')
      c.fillRect(0, 0, f.w, f.h)
      // Stadium lights
      for (const [x, tilt] of [[0.02, 0.5], [0.2, 0.22], [0.8, -0.22], [0.98, -0.5]]) {
        const g = c.createLinearGradient(0, 0, 0, f.h * 0.75)
        g.addColorStop(0, 'rgba(255,240,190,.42)')
        g.addColorStop(1, 'rgba(255,240,190,0)')
        c.fillStyle = g
        c.save()
        c.translate(f.w * x, -20)
        c.rotate(-tilt)
        c.beginPath()
        c.moveTo(-14, 0)
        c.lineTo(14, 0)
        c.lineTo(f.h * 0.13, f.h * 0.8)
        c.lineTo(-f.h * 0.13, f.h * 0.8)
        c.fill()
        c.restore()
      }
      confetti(c, f, 130, 5, ['#f8d86f', '#d99c17', '#ffeaa6'], 0, bottomOf(list) - 30)
      frames(c, list)
      if (!isWide(f)) {
        if (f.id !== 'strip') for (const x of [112, f.w - 112]) {
          laurels(c, x, 165, 72, 40, 7)
          star(c, x, 165, 42)
        }
        logo(c, headerBox(f), { dark: true })
      }
      footer(c, f, list, true)
    },
  },
  {
    id: 'stadium',
    name: 'On the Track',
    openings: (f) => TITLE_TOP[f.id],
    back(c, f) {
      const list = this.openings(f)
      c.fillStyle = vertical(c, 0, f.h, '#cf4a2c', '#a83320')
      c.fillRect(0, 0, f.w, f.h)
      const rand = random(3)
      c.fillStyle = 'rgba(60,10,0,.1)'
      for (let i = 0; i < 5000; i++) c.fillRect(rand() * f.w, rand() * f.h, 3, 3)
      // Lanes bend down the print and past the photos.
      c.strokeStyle = 'rgba(255,248,230,.92)'
      c.lineWidth = 6
      const n = isWide(f) ? 22 : f.id === 'strip' ? 9 : 14
      const step = f.w / (n - 3)
      for (let i = -2; i < n; i++) {
        const x = i * step
        c.beginPath()
        c.moveTo(x + step * 1.6, -10)
        c.bezierCurveTo(x - step * 1.2, f.h * 0.3, x + step * 2.6, f.h * 0.65, x, f.h + 10)
        c.stroke()
      }
      // Calm patch behind the logo.
      const patch = isWide(f) ? { y: f.h - 110, h: 150 } : { y: 165, h: 190 }
      c.save()
      c.translate(f.w / 2, patch.y)
      c.scale(f.w * (isWide(f) ? 0.46 : 0.5), patch.h)
      const g = c.createRadialGradient(0, 0, 0.55, 0, 0, 1)
      g.addColorStop(0, '#bd4027')
      g.addColorStop(1, 'rgba(189,64,39,0)')
      c.fillStyle = g
      c.fillRect(-1, -1, 2, 2)
      c.restore()
      frames(c, list, '#fffaf0')
      if (!isWide(f)) logo(c, headerBox(f), { dark: true })
      footer(c, f, list, true)
    },
  },
  {
    id: 'torch',
    name: 'Torch Relay',
    openings: (f) => TITLE_BOTTOM[f.id],
    back(c, f) {
      const list = this.openings(f)
      const cy = isWide(f) ? f.h : bottomOf(list) + 150
      const g = c.createRadialGradient(f.w / 2, cy, 40, f.w / 2, cy, f.h * 0.95)
      g.addColorStop(0, '#fff3c9')
      g.addColorStop(0.35, '#ffcf55')
      g.addColorStop(1, '#f0861f')
      c.fillStyle = g
      c.fillRect(0, 0, f.w, f.h)
      rays(c, f, f.w / 2, cy, 'rgba(255,255,255,.26)')
      confetti(c, f, 60, 21, [RED, BLUE, CREAM], 0, bottomOf(list) - 30)
      frames(c, list, '#fffaf0')
      const strip = f.id === 'strip'
      const h = strip ? 210 : isWide(f) ? 205 : 330
      for (const x of strip ? [70, f.w - 70] : isWide(f) ? [140, f.w - 140] : [92, f.w - 92]) torch(c, x, f.h - (strip ? 80 : 22), h)
      titleBelow(c, f, list)
    },
  },
  {
    id: 'ribbons',
    name: 'Victory Ribbons',
    openings: (f) => TITLE_BOTTOM[f.id],
    back(c, f) {
      const list = this.openings(f)
      c.fillStyle = '#fffdf7'
      c.fillRect(0, 0, f.w, f.h)
      const wide = isWide(f)
      for (const side of ['left', 'right'] as const) {
        ribbons(c, f, side, -f.h * 0.02, f.w * (wide ? 0.4 : 0.47), f.h * 0.3, -f.h * 0.02)
        ribbons(c, f, side, f.h * (wide ? 0.42 : 0.52), f.w * (wide ? 0.2 : 0.3), f.h * (wide ? 0.42 : 0.3), f.h * (wide ? 0.55 : 0.46))
      }
      const top = bottomOf(list)
      c.save()
      c.translate(f.w / 2, (top + f.h) / 2)
      c.scale(f.w * (wide ? 0.42 : 0.52), (f.h - top) * 0.62)
      const g = c.createRadialGradient(0, 0, 0.6, 0, 0, 1)
      g.addColorStop(0, '#fffdf7')
      g.addColorStop(1, 'rgba(255,253,247,0)')
      c.fillStyle = g
      c.fillRect(-1, -1, 2, 2)
      c.restore()
      frames(c, list, NAVY)
      titleBelow(c, f, list)
    },
  },
  {
    id: 'family',
    name: 'Celebration of Generations',
    openings: (f) => (f.id === 'strip' ? FAMILY_ART_STRIP : FAMILY[f.id]),
    // The family's second artwork, already 2x6 in. Only the date and place are added.
    art: {
      strip: {
        url: familyArt,
        over(c) {
          if (event.dateText) line(c, event.dateText, 300, 1754, 21, 300, CREAM)
          if (event.place) line(c, event.place, 300, 1779, 19, 540, '#ffe39a')
        },
      },
    },
    back(c, f) {
      const list = this.openings(f)
      const wide = isWide(f)
      const sky = c.createLinearGradient(0, 0, 0, f.h * (wide ? 0.6 : 0.28))
      sky.addColorStop(0, '#1f7ae6')
      sky.addColorStop(0.5, '#b4dcfb')
      sky.addColorStop(1, '#fffcf2')
      c.fillStyle = sky
      c.fillRect(0, 0, f.w, f.h)
      rays(c, f, f.w / 2, wide ? f.h * 0.4 : 150, 'rgba(255,255,255,.36)')
      if (!wide) {
        const glow = c.createRadialGradient(f.w / 2, 140, 60, f.w / 2, 140, f.w * 0.5)
        glow.addColorStop(0, '#fffcf2')
        glow.addColorStop(0.6, 'rgba(255,252,242,.8)')
        glow.addColorStop(1, 'rgba(255,252,242,0)')
        c.fillStyle = glow
        c.fillRect(0, 0, f.w, 660)
      }
      const s = wide ? 0.8 : 1
      for (const side of ['left', 'right'] as const) {
        ribbons(c, f, side, f.h * 0.08, 210 * s, f.h * 0.1, f.h * 0.09)
        ribbons(c, f, side, f.h * 0.38, 150 * s, f.h * 0.14, f.h * 0.12)
        ribbons(c, f, side, f.h * (wide ? 0.6 : 0.7), 270 * s, f.h * 0.13, f.h * 0.14)
      }
      confetti(c, f, 90, 31, [BLUE, RED, GOLD, '#d9702a'], 0, bottomOf(list) - 30)
      frames(c, list, '#f7b500')
      if (!wide) {
        logo(c, familyBox(f), { familyOnly: true })
        for (const x of [112, f.w - 112]) laurels(c, x, 142, 68, 40, 7)
      }
      familyFooter(c, f, list, { people: NAVY, band: '#12327a', below: NAVY })
    },
  },
  {
    id: 'sunset',
    name: 'Golden Generations',
    openings: (f) => FAMILY[f.id],
    back(c, f) {
      const list = this.openings(f)
      const g = c.createLinearGradient(0, 0, 0, f.h)
      ;['#5b1230', '#a32a35', '#e2662c', '#f9b233', '#ffe08a'].forEach((color, i) => g.addColorStop(i / 4, color))
      c.fillStyle = g
      c.fillRect(0, 0, f.w, f.h)
      const y = f.h - (isWide(f) ? 60 : 200)
      rays(c, f, f.w / 2, y, 'rgba(255,236,170,.17)', 44)
      // Setting sun behind the family.
      const size = isWide(f) ? 560 : f.id === 'strip' ? 250 : 420
      const sun = c.createRadialGradient(f.w / 2, y, size * 0.2, f.w / 2, y, size)
      sun.addColorStop(0, '#fffbe6')
      sun.addColorStop(0.55, 'rgba(255,240,180,.9)')
      sun.addColorStop(1, 'rgba(255,220,120,0)')
      c.fillStyle = sun
      c.fillRect(0, y - size, f.w, size * 2)
      frames(c, list)
      if (!isWide(f)) logo(c, familyBox(f), { familyOnly: true, dark: true })
      familyFooter(c, f, list, { people: '#4a0f28', band: '#7a1a33', below: '#3a0b20' })
    },
  },
  {
    id: 'fireworks',
    name: 'Legacy Fireworks',
    openings: (f) => FAMILY[f.id],
    back(c, f) {
      const list = this.openings(f)
      c.fillStyle = vertical(c, 0, f.h, '#0a1238', '#27317c')
      c.fillRect(0, 0, f.w, f.h)
      const rand = random(17)
      for (let i = 0; i < 260; i++) {
        c.fillStyle = `rgba(255,255,255,${0.25 + rand() * 0.6})`
        c.beginPath()
        c.arc(rand() * f.w, rand() * f.h, 1 + rand() * 2.2, 0, 7)
        c.fill()
      }
      const colors = ['#4f9dff', '#ffc93d', '#ff5661', '#3fd07f']
      const spots = isWide(f)
        ? [[0.02, 0.1], [0.98, 0.14], [0.03, 0.5], [0.975, 0.55], [0.02, 0.84], [0.98, 0.86], [0.3, 0.01], [0.7, 0.01]]
        : [[0.07, 0.06], [0.93, 0.07], [0.02, 0.27], [0.985, 0.36], [0.015, 0.52], [0.985, 0.62], [0.03, 0.76], [0.1, 0.85], [0.9, 0.86]]
      const big = f.id === 'strip' ? 82 : 135
      spots.forEach(([x, y], i) => firework(c, x * f.w, y * f.h, big * (i % 3 ? 0.85 : 1.1), colors[i % 4], 40 + i))
      frames(c, list)
      if (!isWide(f)) logo(c, familyBox(f), { familyOnly: true, dark: true })
      familyFooter(c, f, list, { people: '#ffd76a', band: '#8f1c2c', below: '#060b26', dark: true })
    },
  },
  {
    id: 'fiesta',
    name: 'Family Fiesta',
    openings: (f) => FAMILY[f.id],
    back(c, f) {
      const list = this.openings(f)
      c.fillStyle = vertical(c, 0, f.h, '#8fdcf0', '#fff3cf')
      c.fillRect(0, 0, f.w, f.h)
      rays(c, f, f.w / 2, f.h * 0.5, 'rgba(255,255,255,.32)', 40)
      const colors = [RED, '#f7b500', BLUE, '#ee6fa0', '#1c9a55', '#f0802a']
      const strip = f.id === 'strip'
      const rows = isWide(f) ? 4 : strip ? 5 : 5
      // Flags hang down both sides, behind the photos.
      for (let i = 0; i < rows; i++) {
        const y = (isWide(f) ? 0.04 : 0.2) * f.h + (i * f.h * (isWide(f) ? 0.78 : 0.66)) / rows
        flags(c, -20, y, f.w + 20, y, strip ? 34 : 60, strip ? 11 : isWide(f) ? 30 : 20, colors)
      }
      if (!isWide(f)) {
        flags(c, -10, 0, f.w * (strip ? 0.34 : 0.2), -30, strip ? 60 : 70, 5, colors)
        flags(c, f.w * (strip ? 0.66 : 0.8), -30, f.w + 10, 0, strip ? 60 : 70, 5, colors)
      }
      frames(c, list, '#ffffff')
      if (!isWide(f)) logo(c, familyBox(f), { familyOnly: true })
      familyFooter(c, f, list, { people: NAVY, band: '#c81f3a', below: '#0f6a6e' })
    },
  },
  {
    id: 'laurel',
    name: 'Laurel Classic',
    openings: (f) => TITLE_BOTTOM[f.id],
    back(c, f) {
      const list = this.openings(f)
      c.fillStyle = '#0f4a33'
      c.fillRect(0, 0, f.w, f.h)
      const inset = f.id === 'strip' ? 14 : 24
      c.fillStyle = '#fffaf0'
      c.fillRect(inset, inset, f.w - inset * 2, f.h - inset * 2)
      c.strokeStyle = gold(c, 0, 0, f.w, f.h)
      c.lineWidth = 5
      c.strokeRect(inset + 9, inset + 9, f.w - inset * 2 - 18, f.h - inset * 2 - 18)
      frames(c, list, '#0f4a33')
      const top = bottomOf(list) + 11
      if (isWide(f)) {
        for (const x of [270, f.w - 270]) {
          laurels(c, x, f.h - 122, 62, 34, 7)
          star(c, x, f.h - 122, 34)
        }
        logo(c, { x: 400, y: top + 4, w: f.w - 800, h: f.h - top - 46 }, { familyOnly: true, tagline: false, date: true })
      } else if (f.id === 'strip') {
        logo(c, { x: 44, y: top + 14, w: 512, h: 270 }, { familyOnly: true })
        medal(c, f.w / 2, f.h - 222, 108)
        if (event.place) line(c, event.place, f.w / 2, f.h - 36, 22, f.w - 80, NAVY)
      } else {
        for (const x of [142, f.w - 142]) {
          laurels(c, x, top + 190, 78, 44, 8)
          star(c, x, top + 190, 44)
        }
        logo(c, { x: 250, y: top + 22, w: f.w - 500, h: 250 }, { familyOnly: true })
        if (event.dateText) line(c, event.dateText, f.w / 2, f.h - 102, 40, 900, NAVY)
        if (event.place) line(c, event.place, f.w / 2, f.h - 58, 29, 1000, NAVY)
      }
    },
  },
]

export const builtinOpenings = (designId: string, formatId: FormatId) =>
  (BUILTINS.find((d) => d.id === designId) ?? BUILTINS[0]).openings(FORMATS[formatId])

let fonts: Promise<unknown> | undefined

export async function drawBuiltin(designId: string, formatId: FormatId): Promise<HTMLCanvasElement> {
  fonts ??= Promise.all(
    [font(40, SLAB), font(40, SPORT, 'italic 900'), TEXT_FONT(40), font(40, SCRIPT)].map((f) => document.fonts.load(f)),
  )
  await fonts
  const design = BUILTINS.find((d) => d.id === designId) ?? BUILTINS[0]
  const f = FORMATS[formatId]
  const canvas = document.createElement('canvas')
  canvas.width = f.w
  canvas.height = f.h
  const c = canvas.getContext('2d', { willReadFrequently: true })!
  const art = design.art?.[formatId]
  if (art) {
    const image = new Image()
    image.src = art.url
    await image.decode()
    c.drawImage(image, 0, 0)
    art.over(c)
  } else {
    design.back(c, f)
    cutOpenings(c, design.openings(f), 16)
  }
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
