/**
 * Reads the capture time from JPG, PNG or HEIF bytes. Only the start of the file is needed.
 * Orientation is not read here because the browser and the HEIF decoder already apply it.
 */
export function readCaptureTime(bytes: Uint8Array): number | null {
  for (let at = find(bytes, 'Exif\0\0', 0); at >= 0; at = find(bytes, 'Exif\0\0', at + 6)) {
    const time = parseTiff(bytes, at + 6)
    if (time !== null) return time
  }
  const png = find(bytes, 'eXIf', 0)
  return png >= 0 ? parseTiff(bytes, png + 4) : null
}

function find(bytes: Uint8Array, text: string, from: number): number {
  const codes = [...text].map((c) => c.charCodeAt(0))
  let at = bytes.indexOf(codes[0], from)
  while (at >= 0) {
    if (codes.every((c, i) => bytes[at + i] === c)) return at
    at = bytes.indexOf(codes[0], at + 1)
  }
  return -1
}

function parseTiff(bytes: Uint8Array, base: number): number | null {
  try {
    const view = new DataView(bytes.buffer, bytes.byteOffset + base, bytes.byteLength - base)
    const order = view.getUint16(0)
    if (order !== 0x4949 && order !== 0x4d4d) return null
    const le = order === 0x4949
    const tags = (offset: number) => {
      const map = new Map<number, number>()
      const count = view.getUint16(offset, le)
      for (let i = 0; i < count; i++) map.set(view.getUint16(offset + 2 + i * 12, le), offset + 2 + i * 12)
      return map
    }
    const text = (entry: number | undefined) => {
      if (entry === undefined) return ''
      const length = view.getUint32(entry + 4, le)
      const start = length <= 4 ? entry + 8 : view.getUint32(entry + 8, le)
      let out = ''
      for (let i = 0; i < Math.min(length, 32); i++) out += String.fromCharCode(view.getUint8(start + i))
      return out.replace(/\0.*$/s, '')
    }
    const ifd0 = tags(view.getUint32(4, le))
    const exifEntry = ifd0.get(0x8769)
    const exif = exifEntry === undefined ? new Map<number, number>() : tags(view.getUint32(exifEntry + 8, le))
    const stamp = text(exif.get(0x9003)) || text(exif.get(0x9004)) || text(ifd0.get(0x0132))
    const m = /^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/.exec(stamp)
    if (!m || +m[1] === 0) return null
    const ms = Number(`0.${/^\d+/.exec(text(exif.get(0x9291)))?.[0] ?? '0'}`) * 1000
    return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6], Math.round(ms)).getTime()
  } catch {
    return null
  }
}
