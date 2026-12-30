import type { FormatId, LayoutId, Leftover, Photo, TripleFormatId } from './types'

type Sized = Pick<Photo, 'width' | 'height' | 'rotation'>

export function isLandscape(p: Sized): boolean {
  const turned = p.rotation === 90 || p.rotation === 270
  return turned ? p.height > p.width : p.width > p.height
}

export const singleFormat = (p: Sized): FormatId => (isLandscape(p) ? 'single-l' : 'single-p')

export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

export interface PlannedDesign {
  key: string
  formatId: FormatId
  photoIds: string[]
}

export interface Plan {
  designs: PlannedDesign[]
  /** Photos in the final group of 1 or 2, or empty when everything divides by 3. */
  leftovers: string[]
  /** Photos the operator chose to leave out. */
  leftOut: string[]
  /** True while the leftover question is unanswered. */
  needsChoice: boolean
}

/**
 * Fills a short group back up to three. Uses the photos just before it, so nobody is shown
 * twice in one design unless the batch has fewer than three photos.
 */
export function fillGroup(leftovers: string[], earlier: string[]): string[] {
  const out = [...leftovers]
  for (let i = earlier.length - 1; i >= 0 && out.length < 3; i--) out.push(earlier[i])
  for (let i = 0; out.length < 3; i++) out.push(leftovers[i % leftovers.length])
  return out
}

export function planDesigns(
  photos: ({ id: string } & Sized)[],
  layout: LayoutId | null,
  tripleFormat: TripleFormatId,
  leftover: Leftover | null,
): Plan {
  const plan: Plan = { designs: [], leftovers: [], leftOut: [], needsChoice: false }
  const add = (formatId: FormatId, photoIds: string[]) =>
    plan.designs.push({ key: `${formatId}:${photoIds.join(',')}`, formatId, photoIds })

  if (!layout) return plan
  if (layout === 'single') {
    for (const p of photos) add(singleFormat(p), [p.id])
    return plan
  }

  const full = photos.length - (photos.length % 3)
  for (const group of chunk(photos.slice(0, full), 3)) add(tripleFormat, group.map((p) => p.id))
  const rest = photos.slice(full)
  if (!rest.length) return plan

  plan.leftovers = rest.map((p) => p.id)
  if (leftover === 'single') for (const p of rest) add(singleFormat(p), [p.id])
  else if (leftover === 'repeat') add(tripleFormat, fillGroup(plan.leftovers, photos.slice(0, full).map((p) => p.id)))
  else if (leftover === 'skip') plan.leftOut = plan.leftovers
  else plan.needsChoice = true
  return plan
}

export function swapItems<T>(items: T[], a: number, b: number): T[] {
  const out = [...items]
  ;[out[a], out[b]] = [out[b], out[a]]
  return out
}

export function moveItem<T>(items: T[], from: number, to: number): T[] {
  const out = [...items]
  const [item] = out.splice(from, 1)
  out.splice(to, 0, item)
  return out
}
