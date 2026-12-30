import type { Crop, Rect, Rotation } from './types'

export const CENTER: Crop = { zoom: 1, panX: 0, panY: 0 }
export const MAX_ZOOM = 4

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

export const clampCrop = (c: Crop): Crop => ({
  zoom: clamp(c.zoom, 1, MAX_ZOOM),
  panX: clamp(c.panX, -1, 1),
  panY: clamp(c.panY, -1, 1),
})

/** Size of a photo after the operator's rotation. */
export const turnedSize = (w: number, h: number, rotation: Rotation) =>
  rotation === 90 || rotation === 270 ? { w: h, h: w } : { w, h }

/**
 * Where the whole (rotated) photo goes so it covers the opening. One scale is used for both
 * directions, so a photo is cropped but never stretched.
 */
export function coverPlacement(w: number, h: number, opening: Rect, crop: Crop): Rect & { scale: number } {
  const c = clampCrop(crop)
  const scale = Math.max(opening.w / w, opening.h / h) * c.zoom
  const pw = w * scale
  const ph = h * scale
  return {
    scale,
    w: pw,
    h: ph,
    x: opening.x - ((pw - opening.w) / 2) * (1 - c.panX),
    y: opening.y - ((ph - opening.h) / 2) * (1 - c.panY),
  }
}

/** New crop after dragging the photo by dx, dy output pixels. */
export function dragCrop(w: number, h: number, opening: Rect, crop: Crop, dx: number, dy: number): Crop {
  const p = coverPlacement(w, h, opening, crop)
  const spareX = (p.w - opening.w) / 2
  const spareY = (p.h - opening.h) / 2
  return clampCrop({
    zoom: crop.zoom,
    panX: spareX > 0.5 ? crop.panX + dx / spareX : 0,
    panY: spareY > 0.5 ? crop.panY + dy / spareY : 0,
  })
}
