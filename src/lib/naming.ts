import type { FileChoice, OutputType, PhotoKind } from './types'

export const slug = (text: string) =>
  text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/['’]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'Photobooth'

export const pictureName = (prefix: string, n: number, type: OutputType) =>
  `${prefix}-${String(n).padStart(3, '0')}.${type}`

/** Local calendar date as year-month-day. */
export const isoDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** Uses today's date when no event date has been set. */
export const zipName = (prefix: string, eventDate: string, batch: number, today: Date) =>
  `${prefix}-${eventDate || isoDay(today)}${batch > 1 ? `-batch-${batch}` : ''}.zip`

/** Highest picture number already used in a list of file names. */
export function highestNumber(names: string[], prefix: string): number {
  let max = 0
  for (const name of names) {
    if (!name.startsWith(`${prefix}-`)) continue
    const m = /^(\d+)\.(jpg|png)$/i.exec(name.slice(prefix.length + 1))
    if (m) max = Math.max(max, +m[1])
  }
  return max
}

/** "Same as original" gives PNG only when every photo in the design is a PNG. */
export const resolveType = (kinds: PhotoKind[], choice: FileChoice): OutputType =>
  choice === 'same' && kinds.length > 0 && kinds.every((k) => k === 'png') ? 'png' : 'jpg'

export const MIME: Record<OutputType, string> = { jpg: 'image/jpeg', png: 'image/png' }

export function formatBytes(n: number): string {
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(n < 10 * 1024 ** 2 ? 1 : 0)} MB`
  return `${(n / 1024 ** 3).toFixed(1)} GB`
}
