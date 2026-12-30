import { describe, expect, it } from 'vitest'
import { checkPhotos } from '../src/lib/accounting'
import { coverPlacement, dragCrop, CENTER, turnedSize } from '../src/lib/cover'
import { setDpi } from '../src/lib/dpi'
import { readCaptureTime } from '../src/lib/exif'
import { FORMATS, FORMAT_IDS } from '../src/lib/formats'
import { fillGroup, isLandscape, planDesigns, swapItems } from '../src/lib/grouping'
import { byCaptureTime, classify, findDuplicates, fingerprint } from '../src/lib/intake'
import { highestNumber, pictureName, resolveType, slug, zipName } from '../src/lib/naming'
import type { Rotation } from '../src/lib/types'

const photo = (id: string, landscape = true, rotation: Rotation = 0) => ({ id, width: landscape ? 6240 : 4160, height: landscape ? 4160 : 6240, rotation })
const many = (n: number) => Array.from({ length: n }, (_, i) => photo(String(i + 1)))
const idsOf = (p: ReturnType<typeof planDesigns>) => p.designs.map((d) => d.photoIds)

describe('grouping', () => {
  it('makes one design per photo and matches its orientation', () => {
    const plan = planDesigns([photo('a'), photo('b', false), photo('c', true, 90)], 'single', 'strip', null)
    expect(plan.designs.map((d) => d.formatId)).toEqual(['single-l', 'single-p', 'single-p'])
  })
  it('groups photos in order', () => {
    expect(idsOf(planDesigns(many(6), 'triple', 'strip', null))).toEqual([['1', '2', '3'], ['4', '5', '6']])
  })
  it('swaps two photos between groups', () => {
    const order = swapItems(many(6), 1, 4)
    expect(idsOf(planDesigns(order, 'triple', 'strip', null))).toEqual([['1', '5', '3'], ['4', '2', '6']])
  })
  it('treats turned photos by how they look', () => {
    expect(isLandscape(photo('a', true, 270))).toBe(false)
    expect(isLandscape(photo('a', false, 90))).toBe(true)
  })
})

describe('leftovers', () => {
  it.each([4, 5, 49, 50])('asks before doing anything with %i photos', (n) => {
    const plan = planDesigns(many(n), 'triple', 'strip', null)
    expect(plan.needsChoice).toBe(true)
    expect(plan.leftovers).toHaveLength(n % 3)
  })
  it.each([1, 2, 3, 4, 5, 50, 200])('accounts for every photo with each choice (%i photos)', (n) => {
    const photos = many(n)
    for (const choice of ['repeat', 'single', 'skip'] as const) {
      const plan = planDesigns(photos, 'triple', 'triple-l', choice)
      expect(plan.needsChoice).toBe(false)
      expect(new Set([...idsOf(plan).flat(), ...plan.leftOut])).toEqual(new Set(photos.map((p) => p.id)))
      for (const d of plan.designs) expect(d.photoIds).toHaveLength(FORMATS[d.formatId].openings.length)
    }
  })
  it('repeats the photos just before, not the same one three times', () => {
    expect(fillGroup(['4'], ['1', '2', '3'])).toEqual(['4', '3', '2'])
    expect(fillGroup(['4', '5'], ['1', '2', '3'])).toEqual(['4', '5', '3'])
    expect(fillGroup(['1'], [])).toEqual(['1', '1', '1'])
    expect(fillGroup(['1', '2'], [])).toEqual(['1', '2', '1'])
  })
})

describe('cropping', () => {
  const sizes = [[6240, 4160], [4160, 6240], [1000, 1000], [9000, 1000]]
  it('fills every opening without gaps or stretching', () => {
    for (const id of FORMAT_IDS) for (const o of FORMATS[id].openings) for (const [w, h] of sizes)
      for (const crop of [CENTER, { zoom: 2.5, panX: 1, panY: -1 }, { zoom: 0.2, panX: 9, panY: -9 }]) {
        const p = coverPlacement(w, h, o, crop)
        expect(p.w / p.h).toBeCloseTo(w / h, 8)
        expect(p.x).toBeLessThanOrEqual(o.x + 1e-6)
        expect(p.y).toBeLessThanOrEqual(o.y + 1e-6)
        expect(p.x + p.w).toBeGreaterThanOrEqual(o.x + o.w - 1e-6)
        expect(p.y + p.h).toBeGreaterThanOrEqual(o.y + o.h - 1e-6)
      }
  })
  it('centers by default and follows the pointer when dragged', () => {
    const o = { x: 100, y: 100, w: 500, h: 500 }
    const a = coverPlacement(1500, 1000, o, CENTER)
    expect(a.x + a.w / 2).toBeCloseTo(350)
    const b = coverPlacement(1500, 1000, o, dragCrop(1500, 1000, o, CENTER, 40, 40))
    expect(b.x - a.x).toBeCloseTo(40)
    expect(b.y).toBeCloseTo(a.y)
  })
  it('swaps width and height for quarter turns', () => {
    expect(turnedSize(3, 2, 90)).toEqual({ w: 2, h: 3 })
    expect(turnedSize(3, 2, 180)).toEqual({ w: 3, h: 2 })
  })
})

describe('export sizes', () => {
  it('uses the exact 300 DPI pixel sizes', () => {
    expect(FORMAT_IDS.map((id) => [id, FORMATS[id].w, FORMATS[id].h])).toEqual([
      ['single-p', 1200, 1800], ['single-l', 1800, 1200], ['strip', 600, 1800], ['triple-p', 1200, 1800], ['triple-l', 1800, 1200],
    ])
  })
  it('keeps every opening inside the print', () => {
    for (const id of FORMAT_IDS) for (const o of FORMATS[id].openings) {
      expect(o.x).toBeGreaterThanOrEqual(0)
      expect(o.x + o.w).toBeLessThanOrEqual(FORMATS[id].w)
      expect(o.y + o.h).toBeLessThanOrEqual(FORMATS[id].h)
    }
  })
  it('writes 300 DPI into JPG and PNG files', () => {
    const jfif = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9])
    expect([...setDpi(jfif, 'jpg').slice(13, 18)]).toEqual([1, 1, 44, 1, 44])
    const bare = setDpi(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), 'jpg')
    expect([...bare.slice(13, 18)]).toEqual([1, 1, 44, 1, 44])
    const png = setDpi(new Uint8Array(45), 'png')
    expect(new TextDecoder().decode(png.slice(37, 41))).toBe('pHYs')
    expect(new DataView(png.buffer).getUint32(41)).toBe(11811)
  })
})

describe('file formats', () => {
  it('always gives JPG by default', () => {
    expect(resolveType(['png'], 'jpg')).toBe('jpg')
  })
  it('matches the original when asked', () => {
    expect(resolveType(['jpg'], 'same')).toBe('jpg')
    expect(resolveType(['png'], 'same')).toBe('png')
    expect(resolveType(['heif'], 'same')).toBe('jpg')
    expect(resolveType(['png', 'png', 'png'], 'same')).toBe('png')
    expect(resolveType(['png', 'jpg', 'png'], 'same')).toBe('jpg')
  })
  it('accepts photos and explains what it skips', () => {
    for (const n of ['a.JPG', 'a.jpeg', 'a.png']) expect(classify(n)).toHaveProperty('kind')
    for (const n of ['a.HIF', 'a.heic', 'a.heif']) expect(classify(n)).toEqual({ kind: 'heif' })
    expect(classify('DSCF1.RAF')).toEqual({ reason: 'RAW file' })
    expect(classify('clip.mov')).toEqual({ reason: 'Video' })
    expect(classify('noextension')).toHaveProperty('reason')
  })
})

describe('file naming', () => {
  it('numbers pictures after the event', () => {
    expect(pictureName(slug('Santos Reunion'), 1, 'jpg')).toBe('Santos-Reunion-001.jpg')
    expect(pictureName('X', 1234, 'png')).toBe('X-1234.png')
    expect(slug("Peña's Family & Friends!")).toBe('Penas-Family-Friends')
  })
  it('names the ZIP after the event and date', () => {
    const today = new Date(2027, 5, 12)
    expect(zipName('Santos-Reunion', '2027-06-11', 1, today)).toBe('Santos-Reunion-2027-06-11.zip')
    expect(zipName('Santos-Reunion', '', 2, today)).toBe('Santos-Reunion-2027-06-12-batch-2.zip')
  })
  it('finds the last number used in a Drive folder', () => {
    expect(highestNumber(['R-001.jpg', 'R-048.png', 'R-x.jpg', 'Other-900.jpg', 'R-1000.jpg.bak'], 'R')).toBe(48)
    expect(highestNumber([], 'R')).toBe(0)
  })
})

describe('sorting and duplicates', () => {
  it('sorts by time, then by filename number', () => {
    const list = [{ name: 'DSCF10.JPG', takenAt: 5 }, { name: 'DSCF9.JPG', takenAt: 5 }, { name: 'Z.JPG', takenAt: 1 }]
    expect(list.sort(byCaptureTime).map((p) => p.name)).toEqual(['Z.JPG', 'DSCF9.JPG', 'DSCF10.JPG'])
  })
  it('flags copies and JPG + HEIF pairs, but not burst shots', () => {
    const p = (id: string, name: string, print: string, exifTime: number | null = 1) => ({ id, name, fingerprint: print, exifTime })
    const found = findDuplicates([p('a', 'DSCF1.JPG', 'x'), p('b', 'DSCF1 copy.JPG', 'x'), p('c', 'DSCF1.HIF', 'y'), p('d', 'DSCF2.JPG', 'z'), p('e', 'DSCF2.JPG', 'q', null)])
    expect([...found]).toEqual([['b', 'a'], ['c', 'a']])
    expect(fingerprint(5, new Uint8Array([1, 2]))).not.toBe(fingerprint(5, new Uint8Array([2, 1])))
  })
  it('reads capture time and survives damaged data', () => {
    const b = new Uint8Array(120)
    const v = new DataView(b.buffer)
    b.set(new TextEncoder().encode('Exif\0\0II'), 10)
    const t = 16
    v.setUint16(t + 2, 42, true); v.setUint32(t + 4, 8, true)
    v.setUint16(t + 8, 1, true); v.setUint16(t + 10, 0x8769, true); v.setUint32(t + 18, 30, true)
    v.setUint16(t + 30, 1, true); v.setUint16(t + 32, 0x9003, true); v.setUint16(t + 34, 2, true); v.setUint32(t + 36, 20, true); v.setUint32(t + 40, 60, true)
    b.set(new TextEncoder().encode('2027:06:12 10:20:30'), t + 60)
    expect(readCaptureTime(b)).toBe(new Date(2027, 5, 12, 10, 20, 30).getTime())
    expect(readCaptureTime(b.slice(0, 50))).toBeNull()
    expect(readCaptureTime(new Uint8Array(9))).toBeNull()
  })
})

describe('photo accounting', () => {
  it('puts every photo in exactly one list', () => {
    const photos = Object.fromEntries('abcdefg'.split('').map((id) => [id, { status: id === 'g' ? 'error' as const : 'ready' as const }]))
    const c = checkPhotos(Object.keys(photos), photos, [
      { photoIds: ['a'], status: 'done', excluded: false }, { photoIds: ['b'], status: 'done', excluded: true },
      { photoIds: ['c'], status: 'failed', excluded: false }, { photoIds: ['d'], status: 'pending', excluded: false },
      { photoIds: ['a', 'e'], status: 'done', excluded: true },
    ])
    expect(c).toEqual({ used: ['a'], excluded: ['b', 'e'], failed: ['c'], waiting: ['d'], notInDesign: ['f'], unreadable: ['g'] })
  })
})
