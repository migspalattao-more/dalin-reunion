import { MIME } from '../lib/naming'
import { setDpi } from '../lib/dpi'
import { beginDesign, drawPhoto, finishDesign, type Drawable } from '../lib/render'
import type { Tasks } from '../lib/pool'

interface Opened extends Drawable {
  close: () => void
}

type Heif = typeof import('libheif-js/libheif-wasm/libheif-bundle.mjs')
let heifLib: Promise<ReturnType<Heif['default']>> | undefined

async function openHeif(file: File): Promise<Opened> {
  // Only downloaded into memory when a HEIF photo is actually used.
  heifLib ??= import('libheif-js/libheif-wasm/libheif-bundle.mjs').then((m) => m.default())
  const lib = await heifLib
  const decoder = new lib.HeifDecoder()
  const images = decoder.decode(new Uint8Array(await file.arrayBuffer()))
  if (!images?.length) throw new Error('This HEIF photo could not be read')
  const main = images.find((i) => i.is_primary?.()) ?? images[0]
  try {
    const pixels = new ImageData(main.get_width(), main.get_height())
    await new Promise<void>((ok, no) =>
      main.display(pixels, (done) => (done ? ok() : no(new Error('This HEIF photo could not be read')))),
    )
    const canvas = new OffscreenCanvas(pixels.width, pixels.height)
    canvas.getContext('2d', { willReadFrequently: true })!.putImageData(pixels, 0, 0)
    return { source: canvas, width: pixels.width, height: pixels.height, close: () => (canvas.width = canvas.height = 0) }
  } finally {
    for (const image of images) image.free()
  }
}

async function open(file: File): Promise<Opened> {
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  if (!head.length) throw new Error('This file is empty')
  if (String.fromCharCode(...head.subarray(4, 8)) === 'ftyp') return openHeif(file)
  try {
    // The browser turns the photo upright using its orientation tag.
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
    return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() }
  } catch {
    throw new Error('This photo is damaged or is not a real photo file')
  }
}

function shrink(photo: Drawable, max: number): OffscreenCanvas {
  const scale = Math.min(1, max / Math.max(photo.width, photo.height))
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(photo.width * scale)), Math.max(1, Math.round(photo.height * scale)))
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(photo.source, 0, 0, canvas.width, canvas.height)
  return canvas
}

let border: { key: string; bitmap: ImageBitmap } | undefined

const tasks: { [N in keyof Tasks]: (p: Tasks[N]['in']) => Promise<Tasks[N]['out']> } = {
  async thumb({ file }) {
    const photo = await open(file)
    try {
      const canvas = shrink(photo, 400)
      const ctx = canvas.getContext('2d')!
      ctx.globalCompositeOperation = 'destination-over'
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      return { thumb: await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.8 }), width: photo.width, height: photo.height }
    } finally {
      photo.close()
    }
  },

  async proxy({ file, max }) {
    const photo = await open(file)
    try {
      return { bitmap: shrink(photo, max).transferToImageBitmap(), width: photo.width, height: photo.height }
    } finally {
      photo.close()
    }
  },

  async render({ job, files, borderKey, border: borderBlob, type }) {
    if (border?.key !== borderKey) {
      border?.bitmap.close()
      border = { key: borderKey, bitmap: await createImageBitmap(borderBlob) }
    }
    const canvas = new OffscreenCanvas(job.w, job.h)
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    beginDesign(ctx, job)
    // One full-size photo open at a time, closed before the next.
    for (let i = 0; i < job.slots.length; i++) {
      let photo: Opened
      try {
        photo = await open(files[i])
      } catch (e) {
        throw new Error(`${files[i].name}: ${(e as Error).message}`)
      }
      try {
        drawPhoto(ctx, job, i, photo)
      } finally {
        photo.close()
      }
    }
    finishDesign(ctx, job, border.bitmap)
    const raw = await canvas.convertToBlob({ type: MIME[type], quality: 0.95 })
    const blob = new Blob([setDpi(new Uint8Array(await raw.arrayBuffer()), type)], { type: MIME[type] })
    const small = shrink({ source: canvas, width: job.w, height: job.h }, 560)
    return { blob, preview: await small.convertToBlob({ type: 'image/jpeg', quality: 0.85 }) }
  },
}

self.onmessage = async ({ data }: MessageEvent<{ name: keyof Tasks; payload: never }>) => {
  try {
    const result = await tasks[data.name](data.payload)
    const transfer = 'bitmap' in result ? [result.bitmap] : []
    self.postMessage({ result }, { transfer })
  } catch (e) {
    self.postMessage({ error: (e as Error).message || 'This photo could not be processed' })
  }
}
