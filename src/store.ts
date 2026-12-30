import { useMemo } from 'react'
import { create } from 'zustand'
import { issuesFor, type CustomBorder } from './lib/borderStore'
import type { DriveFolder } from './lib/driveApi'
import { FORMATS } from './lib/formats'
import { planDesigns, type Plan } from './lib/grouping'
import type { BorderRef, Design, FileChoice, FormatId, LayoutId, Leftover, Look, Photo, TripleFormatId } from './lib/types'

export interface Progress {
  done: number
  total: number
  stopping?: boolean
}

export interface DriveState {
  phase: 'idle' | 'signing-in' | 'preparing' | 'uploading' | 'offline' | 'needs-sign-in' | 'cancelled' | 'finished' | 'error'
  message?: string
  items: Record<string, { state: 'waiting' | 'uploading' | 'done' | 'failed'; error?: string }>
  folder: DriveFolder | null
}

export interface State {
  photos: Record<string, Photo>
  order: string[]
  manualOrder: boolean
  picked: string[]
  skipped: { name: string; reason: string }[]
  layout: LayoutId | null
  tripleFormat: TripleFormatId
  leftover: Leftover | null
  borders: Partial<Record<FormatId, BorderRef>>
  customs: Record<string, CustomBorder>
  designs: Design[]
  madeFrom: string | null
  look: Look
  making: Progress | null
  makeSeconds: number | null
  chosen: string[]
  fileChoice: FileChoice
  zip: (Progress & { failed: string[]; finished?: boolean; cancelled?: boolean }) | null
  drive: DriveState
  batch: number
  active: number
  notice: string | null
}

const SETTINGS = 'photobooth-settings'
type Settings = Pick<State, 'layout' | 'tripleFormat' | 'borders' | 'fileChoice'>

function loadSettings(): Partial<Settings> {
  try {
    return JSON.parse(localStorage.getItem(SETTINGS) ?? '{}')
  } catch {
    return {}
  }
}

export const useStore = create<State>(() => ({
  photos: {},
  order: [],
  manualOrder: false,
  picked: [],
  skipped: [],
  layout: null,
  tripleFormat: 'strip',
  leftover: null,
  borders: {},
  customs: {},
  designs: [],
  madeFrom: null,
  look: 'original',
  making: null,
  makeSeconds: null,
  chosen: [],
  fileChoice: 'jpg',
  zip: null,
  drive: { phase: 'idle', items: {}, folder: null },
  batch: 1,
  active: 1,
  notice: null,
  ...loadSettings(),
}))

export const get = useStore.getState
export const set = useStore.setState

useStore.subscribe((s, old) => {
  if (s.layout !== old.layout || s.tripleFormat !== old.tripleFormat || s.borders !== old.borders || s.fileChoice !== old.fileChoice) {
    const saved: Settings = { layout: s.layout, tripleFormat: s.tripleFormat, borders: s.borders, fileChoice: s.fileChoice }
    try {
      localStorage.setItem(SETTINGS, JSON.stringify(saved))
    } catch {
      /* Private window: settings simply are not remembered. */
    }
  }
})

/* ---------- things worked out from the state ---------- */

export const readyPhotos = (s: State) => s.order.map((id) => s.photos[id]).filter((p) => p.status === 'ready')

export const currentPlan = (s: State): Plan => planDesigns(readyPhotos(s), s.layout, s.tripleFormat, s.leftover)

export function usePlan(): Plan {
  const photos = useStore((s) => s.photos)
  const order = useStore((s) => s.order)
  const layout = useStore((s) => s.layout)
  const triple = useStore((s) => s.tripleFormat)
  const leftover = useStore((s) => s.leftover)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => currentPlan({ photos, order, layout, tripleFormat: triple, leftover } as State), [photos, order, layout, triple, leftover])
}

export const neededFormats = (plan: Plan): FormatId[] => [...new Set(plan.designs.map((d) => d.formatId))]

export function borderReady(s: Pick<State, 'borders' | 'customs'>, id: FormatId): boolean {
  const ref = s.borders[id]
  if (!ref) return false
  if (ref.type === 'builtin') return true
  const custom = s.customs[ref.id]
  return !!custom && !issuesFor(custom).some((i) => i.kind === 'opaque' || i.kind === 'count')
}

/** Changes whenever the photos, layout or borders would give a different batch. */
export function signature(s: State, plan: Plan): string {
  return JSON.stringify([
    plan.designs.map((d) => [d.key, d.photoIds.map((id) => s.photos[id].rotation)]),
    neededFormats(plan).map((f) => [f, s.borders[f]]),
  ])
}

export interface Steps {
  /** What is still needed before Generate can run. */
  missing: string[]
  outdated: boolean
  hasResults: boolean
  available: boolean[]
  done: boolean[]
}

export function stepsFor(s: State, plan: Plan): Steps {
  const loading = s.order.filter((id) => s.photos[id].status === 'loading').length
  const ready = readyPhotos(s).length
  const photosOk = ready > 0 && !loading
  const layoutOk = photosOk && !!s.layout && !plan.needsChoice && plan.designs.length > 0
  const formats = neededFormats(plan)
  const noBorder = formats.filter((f) => !borderReady(s, f))
  const bordersOk = layoutOk && !noBorder.length

  const missing: string[] = []
  if (loading) missing.push(`Wait for ${loading} ${loading === 1 ? 'photo' : 'photos'} to finish loading`)
  else if (!ready) missing.push('Add photos in step 1')
  if (!s.layout) missing.push('Choose a layout in step 2')
  else if (plan.needsChoice) missing.push(`Decide what to do with ${plan.leftovers.length} leftover ${plan.leftovers.length === 1 ? 'photo' : 'photos'} in step 2`)
  else if (photosOk && !plan.designs.length) missing.push('Add more photos, or choose another option for the leftover photos in step 2')
  if (plan.designs.length) for (const f of noBorder) missing.push(`Choose a ${FORMATS[f].short} border in step 3`)
  else if (!plan.needsChoice) missing.push('Choose a border in step 3')

  const hasResults = s.designs.length > 0
  const outdated = hasResults && s.madeFrom !== signature(s, plan)
  const finished = hasResults && s.designs.some((d) => d.status === 'done')
  const saved = s.designs.some((d) => d.savedRev !== null)
  return {
    missing: missing.length === 1 && bordersOk ? [] : missing.filter(() => !bordersOk),
    outdated,
    hasResults,
    available: [true, photosOk, layoutOk, bordersOk, hasResults, finished],
    done: [photosOk, layoutOk, bordersOk, hasResults && !outdated && !s.making, finished && (s.active === 6 || saved), saved && !unsaved(s).length],
  }
}

export const unsaved = (s: Pick<State, 'designs'>) =>
  s.designs.filter((d) => d.status === 'done' && !d.excluded && d.savedRev !== d.rev)

export const downloadable = (s: Pick<State, 'designs'>) => s.designs.filter((d) => d.status === 'done' && !d.excluded)

export const isBusy = (s: State) =>
  !!s.making || (!!s.zip && !s.zip.finished) || ['signing-in', 'preparing', 'uploading', 'offline'].includes(s.drive.phase)
