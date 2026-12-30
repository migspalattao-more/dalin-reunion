import type { Rect } from './types'

export interface Detection {
  openings: Rect[]
  hasTransparency: boolean
}

const CLEAR = 40 // alpha at or below this counts as open
const SOLID = 250 // alpha below this is a soft edge the photo must still reach
const MAX_SOFT_EDGE = 80

/** Finds the see-through photo areas in a border. `rgba` is canvas ImageData. */
export function detectOpenings(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number): Detection {
  const seen = new Uint8Array(w * h)
  const open = (i: number) => rgba[i * 4 + 3] <= CLEAR
  const found: Rect[] = []
  const stack: number[] = []
  let clearPixels = 0

  for (let start = 0; start < w * h; start++) {
    if (seen[start] || !open(start)) continue
    let minX = w, minY = h, maxX = 0, maxY = 0, area = 0
    seen[start] = 1
    stack.push(start)
    while (stack.length) {
      const i = stack.pop()!
      const x = i % w
      const y = (i - x) / w
      area++
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y
      const visit = (j: number) => {
        if (!seen[j] && open(j)) {
          seen[j] = 1
          stack.push(j)
        }
      }
      if (x > 0) visit(i - 1)
      if (x < w - 1) visit(i + 1)
      if (y > 0) visit(i - w)
      if (y < h - 1) visit(i + w)
    }
    clearPixels += area
    // Ignore specks and thin gaps between decorations.
    if (area >= w * h * 0.01) found.push({ x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 })
  }

  return {
    openings: readingOrder(found.map((r) => includeSoftEdge(rgba, w, h, r))),
    hasTransparency: clearPixels >= w * h * 0.001,
  }
}

function includeSoftEdge(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number, r: Rect): Rect {
  const soft = (x: number, y: number) => rgba[(y * w + x) * 4 + 3] < SOLID
  let { x, y } = r
  let right = x + r.w
  let bottom = y + r.h
  const column = (cx: number) => {
    for (let i = r.y; i < r.y + r.h; i++) if (soft(cx, i)) return true
    return false
  }
  const row = (cy: number) => {
    for (let i = r.x; i < r.x + r.w; i++) if (soft(i, cy)) return true
    return false
  }
  for (let n = 0; n < MAX_SOFT_EDGE && x > 0 && column(x - 1); n++) x--
  for (let n = 0; n < MAX_SOFT_EDGE && right < w && column(right); n++) right++
  for (let n = 0; n < MAX_SOFT_EDGE && y > 0 && row(y - 1); n++) y--
  for (let n = 0; n < MAX_SOFT_EDGE && bottom < h && row(bottom); n++) bottom++
  return { x, y, w: right - x, h: bottom - y }
}

/** Top to bottom, then left to right for openings that sit side by side. */
export function readingOrder(openings: Rect[]): Rect[] {
  const rows: Rect[][] = []
  for (const o of [...openings].sort((a, b) => a.y - b.y)) {
    const row = rows.find((r) => o.y < r[0].y + r[0].h * 0.4)
    if (row) row.push(o)
    else rows.push([o])
  }
  return rows.flatMap((r) => r.sort((a, b) => a.x - b.x))
}

export interface FitResult extends Rect {
  wrongShape: boolean
  lowResolution: boolean
}

/** Fits a border into the print size with a single scale, so it is never stretched. */
export function fitBorder(w: number, h: number, targetW: number, targetH: number): FitResult {
  const drift = Math.abs((w / h) / (targetW / targetH) - 1)
  const wrongShape = drift > 0.015
  const scale = wrongShape ? Math.min(targetW / w, targetH / h) : Math.max(targetW / w, targetH / h)
  return {
    x: (targetW - w * scale) / 2,
    y: (targetH - h * scale) / 2,
    w: w * scale,
    h: h * scale,
    wrongShape,
    lowResolution: scale > 1.02,
  }
}

export type BorderIssue =
  | { kind: 'shape' | 'resolution' | 'opaque'; text: string }
  | { kind: 'count'; text: string }

export function borderIssues(
  found: number, needed: number, fit: Pick<FitResult, 'wrongShape' | 'lowResolution'>,
  hasTransparency: boolean, size: { w: number; h: number }, target: { w: number; h: number },
): BorderIssue[] {
  const out: BorderIssue[] = []
  const px = (s: { w: number; h: number }) => `${s.w}×${s.h} px`
  if (fit.wrongShape)
    out.push({ kind: 'shape', text: `This border is the wrong shape (${px(size)}). It should be ${px(target)}. It has not been stretched, so white space will show around it.` })
  if (fit.lowResolution)
    out.push({ kind: 'resolution', text: `This border is small (${px(size)}) and may print blurry. Best size: ${px(target)}.` })
  if (!hasTransparency)
    out.push({ kind: 'opaque', text: 'This border has no transparent areas. Use "Adjust photo areas" to mark where the photos go. Those areas will be cut out.' })
  else if (found !== needed)
    out.push({ kind: 'count', text: `This border has ${found} photo ${found === 1 ? 'opening' : 'openings'}, but this layout needs ${needed}. Use "Adjust photo areas" to fix it.` })
  return out
}
