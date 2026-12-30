/** Canvas files carry no print size. These add 300 DPI so prints come out at 4x6 or 2x6 inches. */
export function setDpi(bytes: Uint8Array<ArrayBuffer>, type: 'jpg' | 'png', dpi = 300): Uint8Array<ArrayBuffer> {
  return type === 'jpg' ? jpegDpi(bytes, dpi) : pngDpi(bytes, dpi)
}

function jpegDpi(b: Uint8Array<ArrayBuffer>, dpi: number) {
  const hasJfif = b[2] === 0xff && b[3] === 0xe0 && b[6] === 0x4a && b[7] === 0x46 && b[8] === 0x49 && b[9] === 0x46
  if (hasJfif) {
    const out = b.slice()
    out.set([1, dpi >> 8, dpi & 255, dpi >> 8, dpi & 255], 13)
    return out
  }
  const app0 = [0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 1, dpi >> 8, dpi & 255, dpi >> 8, dpi & 255, 0, 0]
  return join(b.subarray(0, 2), new Uint8Array(app0), b.subarray(2))
}

function pngDpi(b: Uint8Array<ArrayBuffer>, dpi: number) {
  const perMeter = Math.round(dpi / 0.0254)
  const chunk = new Uint8Array(21)
  const view = new DataView(chunk.buffer)
  view.setUint32(0, 9)
  chunk.set([0x70, 0x48, 0x59, 0x73], 4) // pHYs
  view.setUint32(8, perMeter)
  view.setUint32(12, perMeter)
  chunk[16] = 1
  view.setUint32(17, crc32(chunk.subarray(4, 17)))
  const afterHeader = 33 // signature (8) + IHDR (25)
  return join(b.subarray(0, afterHeader), chunk, b.subarray(afterHeader))
}

function join(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}

function crc32(bytes: Uint8Array): number {
  let c = ~0
  for (const b of bytes) {
    c ^= b
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1
  }
  return ~c >>> 0
}
