import { borderIssues, detectOpenings, fitBorder, type BorderIssue } from './borderDetect'
import { builtinOpenings, cutOpenings, drawBuiltin } from './builtinBorders'
import { event, eventLine } from './event'
import { FORMATS } from './formats'
import type { BorderRef, FormatId, Rect } from './types'

/** An uploaded border, already fitted to its print size. */
export interface CustomBorder {
  id: string
  formatId: FormatId
  name: string
  /** Fitted PNG as uploaded, before any cut-outs. Kept so the areas can be adjusted again. */
  source: Blob
  /** The PNG that is actually drawn over the photos. */
  blob: Blob
  openings: Rect[]
  size: { w: number; h: number }
  fit: { wrongShape: boolean; lowResolution: boolean }
  hasTransparency: boolean
}

export interface BorderAsset {
  key: string
  blob: Blob
  bitmap: ImageBitmap
  openings: Rect[]
}

const assets = new Map<string, Promise<BorderAsset>>()

export const borderKey = (ref: BorderRef, formatId: FormatId) =>
  ref.type === 'custom' ? `custom:${ref.id}` : `builtin:${ref.design}:${formatId}:${event.title}|${eventLine}`

export function getAsset(ref: BorderRef, formatId: FormatId, customs: Record<string, CustomBorder>): Promise<BorderAsset> {
  const key = borderKey(ref, formatId)
  let asset = assets.get(key)
  if (!asset) {
    asset = (async () => {
      const custom = ref.type === 'custom' ? customs[ref.id] : undefined
      if (ref.type === 'custom' && !custom) throw new Error('This border is no longer saved on this laptop')
      const blob = custom ? custom.blob : await toPng(await drawBuiltin((ref as { design: string }).design, formatId))
      return { key, blob, bitmap: await createImageBitmap(blob), openings: custom ? custom.openings : builtinOpenings((ref as { design: string }).design, formatId) }
    })()
    asset.catch(() => assets.delete(key))
    assets.set(key, asset)
  }
  return asset
}

/** Finished designs keep their own border, even after another one is chosen. */
export function assetByKey(key: string): Promise<BorderAsset> {
  const asset = assets.get(key)
  return asset ?? Promise.reject(new Error('The border for this design is no longer available'))
}

export const toPng = (canvas: HTMLCanvasElement): Promise<Blob> =>
  new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('Could not make the PNG'))), 'image/png'))

function canvasFor(formatId: FormatId) {
  const f = FORMATS[formatId]
  const canvas = document.createElement('canvas')
  canvas.width = f.w
  canvas.height = f.h
  return { canvas, f, ctx: canvas.getContext('2d', { willReadFrequently: true })! }
}

export async function importBorder(file: File, formatId: FormatId): Promise<CustomBorder> {
  const head = new Uint8Array(await file.slice(0, 4).arrayBuffer())
  if (head[1] !== 0x50 || head[2] !== 0x4e || head[3] !== 0x47)
    throw new Error('Please choose a PNG file. Other file types cannot have see-through photo areas.')
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new Error('This PNG could not be opened. Please export it again and retry.')
  }
  const { canvas, f, ctx } = canvasFor(formatId)
  const fit = fitBorder(bitmap.width, bitmap.height, f.w, f.h)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, fit.x, fit.y, fit.w, fit.h)
  if (fit.wrongShape) {
    // Fill only the space outside the border.
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, f.w, Math.ceil(fit.y))
    ctx.fillRect(0, Math.floor(fit.y + fit.h), f.w, f.h)
    ctx.fillRect(0, 0, Math.ceil(fit.x), f.h)
    ctx.fillRect(Math.floor(fit.x + fit.w), 0, f.w, f.h)
  }
  const found = detectOpenings(ctx.getImageData(0, 0, f.w, f.h).data, f.w, f.h)
  const source = await toPng(canvas)
  const border: CustomBorder = {
    id: crypto.randomUUID(),
    formatId,
    name: file.name,
    source,
    blob: source,
    openings: found.openings,
    size: { w: bitmap.width, h: bitmap.height },
    fit: { wrongShape: fit.wrongShape, lowResolution: fit.lowResolution },
    hasTransparency: found.hasTransparency,
  }
  bitmap.close()
  await dbPut(border)
  return border
}

/** Saves hand-placed photo areas. Areas drawn over solid artwork are cut out of it. */
export async function adjustBorder(border: CustomBorder, openings: Rect[]): Promise<CustomBorder> {
  const { canvas, ctx } = canvasFor(border.formatId)
  const bitmap = await createImageBitmap(border.source)
  ctx.drawImage(bitmap, 0, 0)
  bitmap.close()
  const solid = openings.filter((o) => {
    const { data } = ctx.getImageData(o.x, o.y, o.w, o.h)
    let clear = 0
    for (let i = 3; i < data.length; i += 4) if (data[i] <= 40) clear++
    return clear < (data.length / 4) * 0.02
  })
  cutOpenings(ctx, solid)
  const next = { ...border, id: crypto.randomUUID(), openings, blob: solid.length ? await toPng(canvas) : border.source }
  await dbPut(next)
  await dbDelete(border.id)
  return next
}

export function issuesFor(b: CustomBorder): BorderIssue[] {
  const f = FORMATS[b.formatId]
  const fixedByHand = b.openings.length === f.openings.length
  return borderIssues(b.openings.length, f.openings.length, b.fit, b.hasTransparency || fixedByHand, b.size, f)
}

/* ---------- saved on this laptop (IndexedDB) ---------- */

function db(): Promise<IDBDatabase> {
  return new Promise((ok, no) => {
    const req = indexedDB.open('reunion-photobooth', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('borders', { keyPath: 'id' })
    req.onsuccess = () => ok(req.result)
    req.onerror = () => no(req.error)
  })
}

async function withStore<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const conn = await db()
  try {
    return await new Promise<T>((ok, no) => {
      const req = run(conn.transaction('borders', mode).objectStore('borders'))
      req.onsuccess = () => ok(req.result)
      req.onerror = () => no(req.error)
    })
  } finally {
    conn.close()
  }
}

const dbPut = (b: CustomBorder) => withStore('readwrite', (s) => s.put(b)).catch(() => undefined)
export const dbDelete = (id: string) => withStore('readwrite', (s) => s.delete(id)).catch(() => undefined)
export const dbAll = (): Promise<CustomBorder[]> => withStore('readonly', (s) => s.getAll()).catch(() => [])
