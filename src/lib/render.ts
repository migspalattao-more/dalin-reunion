import { coverPlacement, turnedSize } from './cover'
import type { Look, RenderJob } from './types'

/**
 * The one place designs are drawn. The live sample, the adjust screen and the exported file all
 * use these functions at the same pixel size, which is what keeps preview and export identical.
 */
export type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
export interface Drawable {
  source: CanvasImageSource
  width: number
  height: number
}

export const LOOKS: Record<Look, { label: string; filter: string }> = {
  original: { label: 'Original', filter: 'none' },
  bright: { label: 'Bright', filter: 'brightness(1.1) contrast(1.04) saturate(1.06)' },
  warm: { label: 'Warm', filter: 'sepia(0.22) saturate(1.2) brightness(1.03)' },
  bw: { label: 'Black & White', filter: 'grayscale(1) contrast(1.08)' },
}

export function beginDesign(ctx: Ctx, job: RenderJob) {
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.filter = 'none'
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, job.w, job.h)
}

export function drawPhoto(ctx: Ctx, job: RenderJob, index: number, photo: Drawable) {
  const { opening, rotation, crop } = job.slots[index]
  const size = turnedSize(photo.width, photo.height, rotation)
  const place = coverPlacement(size.w, size.h, opening, crop)
  ctx.save()
  ctx.beginPath()
  ctx.rect(opening.x, opening.y, opening.w, opening.h)
  ctx.clip()
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.filter = LOOKS[job.look].filter
  ctx.translate(place.x + place.w / 2, place.y + place.h / 2)
  ctx.rotate((rotation * Math.PI) / 180)
  const w = photo.width * place.scale
  const h = photo.height * place.scale
  ctx.drawImage(photo.source, -w / 2, -h / 2, w, h)
  ctx.restore()
}

export function finishDesign(ctx: Ctx, job: RenderJob, border: CanvasImageSource | null) {
  if (border) ctx.drawImage(border, 0, 0, job.w, job.h)
}

/** Draws everything at once from images that are already loaded. */
export function renderNow(ctx: Ctx, job: RenderJob, photos: (Drawable | undefined)[], border: CanvasImageSource | null) {
  beginDesign(ctx, job)
  job.slots.forEach((_, i) => {
    const photo = photos[i]
    if (photo) drawPhoto(ctx, job, i, photo)
  })
  finishDesign(ctx, job, border)
}
