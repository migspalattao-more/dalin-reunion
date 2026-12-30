import { describe, expect, it } from 'vitest'
import { borderIssues, detectOpenings, fitBorder, readingOrder } from '../src/lib/borderDetect'
import { FORMATS, FORMAT_IDS } from '../src/lib/formats'
import type { Rect } from '../src/lib/types'

function image(w: number, h: number, holes: Rect[], alpha = 0) {
  const px = new Uint8Array(w * h * 4).fill(255)
  for (const o of holes) for (let y = o.y; y < o.y + o.h; y++) for (let x = o.x; x < o.x + o.w; x++) px[(y * w + x) * 4 + 3] = alpha
  return px
}

describe('border detection', () => {
  it.each(FORMAT_IDS)('finds the standard openings in %s, in order', (id) => {
    const f = FORMATS[id]
    expect(detectOpenings(image(f.w, f.h, f.openings), f.w, f.h)).toEqual({ openings: f.openings, hasTransparency: true })
  })
  it('reports no transparency for a solid border', () => {
    expect(detectOpenings(image(100, 100, []), 100, 100)).toEqual({ openings: [], hasTransparency: false })
  })
  it('ignores specks', () => {
    const main = { x: 10, y: 10, w: 60, h: 60 }
    expect(detectOpenings(image(100, 100, [main, { x: 90, y: 90, w: 3, h: 3 }]), 100, 100).openings).toEqual([main])
  })
  it('reaches under soft edges', () => {
    const px = image(100, 100, [{ x: 18, y: 18, w: 64, h: 64 }], 150)
    for (let y = 20; y < 80; y++) for (let x = 20; x < 80; x++) px[(y * 100 + x) * 4 + 3] = 0
    expect(detectOpenings(px, 100, 100).openings).toEqual([{ x: 18, y: 18, w: 64, h: 64 }])
  })
  it('handles round openings', () => {
    const px = image(100, 100, [])
    for (let y = 0; y < 100; y++) for (let x = 0; x < 100; x++) if (Math.hypot(x - 50, y - 50) <= 30) px[(y * 100 + x) * 4 + 3] = 0
    expect(detectOpenings(px, 100, 100).openings).toEqual([{ x: 20, y: 20, w: 61, h: 61 }])
  })
  it('reads slightly uneven rows from left to right', () => {
    const a = { x: 50, y: 0, w: 40, h: 40 }, b = { x: 0, y: 4, w: 40, h: 40 }, c = { x: 0, y: 60, w: 40, h: 40 }
    expect(readingOrder([c, a, b])).toEqual([b, a, c])
  })
})

describe('border checks', () => {
  it('never stretches', () => {
    for (const [w, h] of [[1200, 1800], [1800, 1200], [1000, 1000], [600, 900], [2400, 3600]]) {
      const r = fitBorder(w, h, 1200, 1800)
      expect(r.w / r.h).toBeCloseTo(w / h, 8)
    }
  })
  it('flags wrong shape and low resolution', () => {
    expect(fitBorder(1200, 1800, 1200, 1800)).toMatchObject({ x: 0, y: 0, w: 1200, h: 1800, wrongShape: false, lowResolution: false })
    expect(fitBorder(1800, 1200, 1200, 1800).wrongShape).toBe(true)
    expect(fitBorder(600, 900, 1200, 1800)).toMatchObject({ wrongShape: false, lowResolution: true })
  })
  it('explains each problem', () => {
    const size = { w: 10, h: 10 }
    const kinds = (found: number, clear: boolean, wrongShape = false, lowResolution = false) =>
      borderIssues(found, 3, { wrongShape, lowResolution }, clear, size, size).map((i) => i.kind)
    expect(kinds(3, true)).toEqual([])
    expect(kinds(2, true)).toEqual(['count'])
    expect(kinds(4, true, true, true)).toEqual(['shape', 'resolution', 'count'])
    expect(kinds(0, false)).toEqual(['opaque'])
  })
})
