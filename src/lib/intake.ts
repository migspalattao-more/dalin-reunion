import type { Photo, PhotoKind } from './types'

const KINDS: Record<string, PhotoKind> = {
  jpg: 'jpg', jpeg: 'jpg', png: 'png', heic: 'heif', heif: 'heif', hif: 'heif',
}
const RAW = new Set(['raf', 'dng', 'arw', 'cr2', 'cr3', 'nef', 'orf', 'rw2'])
const VIDEO = new Set(['mov', 'mp4', 'm4v', 'avi', 'mts', 'mkv', 'webm'])

export function classify(name: string): { kind: PhotoKind } | { reason: string } {
  const ext = /\.([^.]+)$/.exec(name)?.[1].toLowerCase() ?? ''
  if (KINDS[ext]) return { kind: KINDS[ext] }
  if (RAW.has(ext)) return { reason: 'RAW file' }
  if (VIDEO.has(ext)) return { reason: 'Video' }
  return { reason: 'Not a supported photo type' }
}

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })

/** Capture time first, then filename (DSCF9 before DSCF10). */
export function byCaptureTime(a: Pick<Photo, 'takenAt' | 'name'>, b: Pick<Photo, 'takenAt' | 'name'>) {
  return a.takenAt - b.takenAt || collator.compare(a.name, b.name)
}

const stem = (name: string) => name.replace(/\.[^.]+$/, '').toLowerCase()

/** Maps each likely duplicate to the earlier photo it matches. */
export function findDuplicates(
  photos: Pick<Photo, 'id' | 'name' | 'fingerprint' | 'exifTime'>[],
): Map<string, string> {
  const seen = new Map<string, string>()
  const out = new Map<string, string>()
  for (const p of photos) {
    const keys = [`f:${p.fingerprint}`]
    // The same shot saved twice, for example DSCF0001.JPG and DSCF0001.HIF.
    if (p.exifTime !== null) keys.push(`s:${stem(p.name)}:${p.exifTime}`)
    const match = keys.map((k) => seen.get(k)).find(Boolean)
    if (match) out.set(p.id, match)
    else for (const k of keys) seen.set(k, p.id)
  }
  return out
}

/** Quick fingerprint of a file from its size and its first and last bytes. */
export function fingerprint(size: number, ...parts: Uint8Array[]): string {
  let h1 = 0xdeadbeef ^ size
  let h2 = 0x41c6ce57 ^ size
  for (const part of parts) {
    for (let i = 0; i < part.length; i++) {
      h1 = Math.imul(h1 ^ part[i], 2654435761)
      h2 = Math.imul(h2 ^ part[i], 1597334677)
    }
  }
  return `${size}-${(h1 >>> 0).toString(16)}${(h2 >>> 0).toString(16)}`
}

/** Reads dropped files, including everything inside dropped folders. */
export async function filesFromDrop(data: DataTransfer): Promise<File[]> {
  const entries = [...data.items].map((i) => i.webkitGetAsEntry?.()).filter((e): e is FileSystemEntry => !!e)
  if (!entries.length) return [...data.files]
  const out: File[] = []
  const walk = async (entry: FileSystemEntry): Promise<void> => {
    if (entry.isFile) {
      out.push(await new Promise<File>((ok, no) => (entry as FileSystemFileEntry).file(ok, no)))
      return
    }
    const reader = (entry as FileSystemDirectoryEntry).createReader()
    for (;;) {
      const batch = await new Promise<FileSystemEntry[]>((ok, no) => reader.readEntries(ok, no))
      if (!batch.length) return
      for (const child of batch) await walk(child)
    }
  }
  for (const entry of entries) await walk(entry)
  return out
}
