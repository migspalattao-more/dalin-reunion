import { makeZip } from 'client-zip'
import { adjustBorder, assetByKey, dbAll, dbDelete, getAsset, importBorder } from './lib/borderStore'
import { BUILTINS } from './lib/builtinBorders'
import { CENTER } from './lib/cover'
import { createDriveApi, SignInNeeded, type DriveFolder } from './lib/driveApi'
import { event, eventKey } from './lib/event'
import { readCaptureTime } from './lib/exif'
import { FORMATS } from './lib/formats'
import { forgetToken, getToken, hasToken, signIn } from './lib/googleAuth'
import { byCaptureTime, classify, fingerprint } from './lib/intake'
import { isoDay, pictureName, resolveType, zipName } from './lib/naming'
import { POOL_SIZE, runTask } from './lib/pool'
import { runUploads } from './lib/uploadQueue'
import type { BorderRef, Crop, Design, FormatId, Leftover, LayoutId, Look, OutputType, Photo, Rect, RenderJob, Rotation, TripleFormatId } from './lib/types'
import { currentPlan, downloadable, get, neededFormats, set, signature, unsaved, type State } from './store'

const uid = () => crypto.randomUUID()

export function goTo(step: number) {
  set({ active: step })
  requestAnimationFrame(() => {
    const el = document.getElementById(`step-${step}`)
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    el?.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true })
  })
}

/* ---------- photos ---------- */

const patchPhoto = (id: string, patch: Partial<Photo>) =>
  set((s) => (s.photos[id] ? { photos: { ...s.photos, [id]: { ...s.photos[id], ...patch } } } : {}))

const HEAD = 512 * 1024

export async function addPhotos(files: File[]) {
  const skipped: State['skipped'] = []
  const added: Photo[] = []
  for (const file of files) {
    const c = classify(file.name)
    if ('reason' in c) {
      skipped.push({ name: file.name, reason: c.reason })
      continue
    }
    try {
      const head = new Uint8Array(await file.slice(0, HEAD).arrayBuffer())
      const tail = new Uint8Array(await file.slice(Math.max(0, file.size - 65536)).arrayBuffer())
      const exifTime = readCaptureTime(head)
      added.push({
        id: uid(), file, name: file.name, kind: c.kind, exifTime, takenAt: exifTime ?? file.lastModified,
        fingerprint: fingerprint(file.size, head.subarray(0, 65536), tail),
        status: 'loading', width: 0, height: 0, rotation: 0,
      })
    } catch {
      skipped.push({ name: file.name, reason: 'Could not be read from the laptop' })
    }
  }
  added.sort(byCaptureTime)
  set((s) => {
    const photos = { ...s.photos }
    for (const p of added) photos[p.id] = p
    let order = [...s.order, ...added.map((p) => p.id)]
    if (!s.manualOrder) order = sorted(order, photos)
    return { photos, order, skipped: [...s.skipped, ...skipped], leftover: added.length ? null : s.leftover }
  })
  await Promise.all(
    added.map(async (p) => {
      try {
        const r = await runTask('thumb', { file: p.file })
        patchPhoto(p.id, { status: 'ready', width: r.width, height: r.height, thumbUrl: URL.createObjectURL(r.thumb) })
      } catch (e) {
        patchPhoto(p.id, { status: 'error', error: (e as Error).message })
      }
    }),
  )
}

const sorted = (order: string[], photos: Record<string, Photo>) => [...order].sort((a, b) => byCaptureTime(photos[a], photos[b]))

export const sortPhotos = () => set((s) => ({ order: sorted(s.order, s.photos), manualOrder: false }))
export const reorder = (order: string[]) => set({ order, manualOrder: true })
/** Removed photos stay in memory while a finished design may still need them. */
export const removePhotos = (ids: string[]) =>
  set((s) => ({ order: s.order.filter((i) => !ids.includes(i)), picked: s.picked.filter((i) => !ids.includes(i)), leftover: null }))
export const rotatePhotos = (ids: string[]) =>
  set((s) => {
    const photos = { ...s.photos }
    for (const id of ids) photos[id] = { ...photos[id], rotation: ((photos[id].rotation + 90) % 360) as Rotation }
    return { photos }
  })
export const togglePicked = (id: string) =>
  set((s) => ({ picked: s.picked.includes(id) ? s.picked.filter((i) => i !== id) : [...s.picked, id] }))

/* ---------- layout and borders ---------- */

export const setLayout = (layout: LayoutId) => set({ layout })
export const setTripleFormat = (tripleFormat: TripleFormatId) => set({ tripleFormat })
export const setLeftover = (leftover: Leftover) => set({ leftover })

export const setBorder = (formatId: FormatId, ref: BorderRef) => set((s) => ({ borders: { ...s.borders, [formatId]: ref } }))

export async function uploadBorder(formatId: FormatId, file: File) {
  const border = await importBorder(file, formatId)
  const old = Object.values(get().customs).filter((c) => c.formatId === formatId)
  for (const c of old) await dbDelete(c.id)
  set((s) => ({ customs: { ...withoutCustoms(s.customs, formatId), [border.id]: border } }))
  setBorder(formatId, { type: 'custom', id: border.id })
}

const withoutCustoms = (customs: State['customs'], formatId: FormatId) =>
  Object.fromEntries(Object.entries(customs).filter(([, c]) => c.formatId !== formatId))

export async function saveOpenings(borderId: string, openings: Rect[]) {
  const border = await adjustBorder(get().customs[borderId], openings)
  set((s) => ({ customs: { ...withoutCustoms(s.customs, border.formatId), [border.id]: border } }))
  setBorder(border.formatId, { type: 'custom', id: border.id })
}

export async function restoreBorders() {
  const customs = Object.fromEntries((await dbAll()).map((b) => [b.id, b]))
  set((s) => ({
    customs,
    borders: Object.fromEntries(Object.entries(s.borders).filter(([, r]) => r.type === 'builtin' ? BUILTINS.some((b) => b.id === r.design) : customs[r.id])),
  }))
}

/* ---------- making designs ---------- */

export async function jobFor(d: Pick<Design, 'formatId' | 'borderKey' | 'rotations' | 'crops' | 'look'>): Promise<RenderJob> {
  const { openings } = await assetByKey(d.borderKey)
  const f = FORMATS[d.formatId]
  return {
    w: f.w, h: f.h, look: d.look,
    slots: d.crops.map((crop, i) => ({ opening: openings[i], rotation: d.rotations[i], crop })),
  }
}

export const typeFor = (d: Pick<Design, 'photoIds'>, s: Pick<State, 'photos' | 'fileChoice'>): OutputType =>
  resolveType(d.photoIds.map((id) => s.photos[id].kind), s.fileChoice)

async function render(d: Design, type: OutputType, urgent = false) {
  const { photos } = get()
  const asset = await assetByKey(d.borderKey)
  return runTask('render', { job: await jobFor(d), files: d.photoIds.map((id) => photos[id].file), borderKey: d.borderKey, border: asset.blob, type }, urgent)
}

export const patchDesign = (id: string, patch: Partial<Design>) =>
  set((s) => ({ designs: s.designs.map((d) => (d.id === id ? { ...d, ...patch } : d)) }))

async function makeOne(id: string, urgent = false) {
  const d = get().designs.find((x) => x.id === id)
  if (!d) return
  patchDesign(id, { status: 'working', error: undefined })
  const current = () => get().designs.find((x) => x.id === id)?.rev === d.rev
  const type = typeFor(d, get())
  try {
    const r = await render(d, type, urgent)
    if (!current()) return
    if (d.previewUrl) URL.revokeObjectURL(d.previewUrl)
    patchDesign(id, { status: 'done', blob: r.blob, blobType: type, previewUrl: URL.createObjectURL(r.preview) })
  } catch (e) {
    if (current()) patchDesign(id, { status: 'failed', error: (e as Error).message, blob: undefined })
  }
}

let stopMaking = false

/** Makes every waiting design, a few at a time. One bad photo only fails its own design. */
export async function makeWaiting() {
  if (get().making) return
  const queue = get().designs.filter((d) => d.status === 'pending' || d.status === 'failed').map((d) => d.id)
  if (!queue.length) return
  stopMaking = false
  const started = performance.now()
  set({ making: { done: 0, total: queue.length } })
  const lane = async () => {
    while (queue.length && !stopMaking) {
      await makeOne(queue.shift()!)
      set((s) => ({ making: s.making && { ...s.making, done: s.making.done + 1 } }))
    }
  }
  await Promise.all(Array.from({ length: POOL_SIZE }, lane))
  set({ making: null, makeSeconds: stopMaking ? null : (performance.now() - started) / 1000 })
}

export function cancelMaking() {
  stopMaking = true
  set((s) => ({ making: s.making && { ...s.making, stopping: true } }))
}

export async function generateAll() {
  const s = get()
  const plan = currentPlan(s)
  const keys = new Map<FormatId, string>()
  try {
    for (const f of neededFormats(plan)) keys.set(f, (await getAsset(s.borders[f]!, f, s.customs)).key)
  } catch (e) {
    set({ notice: (e as Error).message })
    return
  }
  const before = new Map(s.designs.map((d) => [d.planKey, d]))
  const designs = plan.designs.map((p, i): Design => {
    const old = before.get(p.key)
    const same = old && old.photoIds.join() === p.photoIds.join()
    return {
      id: uid(), number: i + 1, planKey: p.key, formatId: p.formatId, photoIds: p.photoIds,
      rotations: p.photoIds.map((id) => s.photos[id].rotation),
      // Adjustments made earlier are kept when the design still has the same photos.
      crops: same ? old.crops : p.photoIds.map(() => CENTER),
      borderKey: keys.get(p.formatId)!, look: s.look, status: 'pending',
      excluded: same ? old.excluded : false, rev: (old?.rev ?? 0) + 1, savedRev: null, drive: old?.drive,
    }
  })
  for (const d of s.designs) if (d.previewUrl) URL.revokeObjectURL(d.previewUrl)
  set({ designs, madeFrom: signature(s, plan), chosen: [], zip: null, makeSeconds: null, drive: { ...s.drive, phase: 'idle', message: undefined, items: {} } })
  await makeWaiting()
  if (!stopMaking && get().designs.some((d) => d.status === 'done')) goTo(5)
}

export async function setLook(look: Look) {
  if (get().look === look || get().making) return
  set((s) => ({
    look,
    designs: s.designs.map((d) => ({ ...d, look, status: 'pending' as const, rev: d.rev + 1, blob: undefined })),
  }))
  await makeWaiting()
}

/** Saves an adjusted design. If a photo was exchanged with another design, that one is remade too. */
export async function applyEdit(id: string, edit: { photoIds: string[]; crops: Crop[] }, exchanges: { designId: string; slot: number; photoId: string }[]) {
  const { photos } = get()
  const touched = new Set([id, ...exchanges.map((x) => x.designId)])
  set((s) => ({
    designs: s.designs.map((d) => {
      if (!touched.has(d.id)) return d
      let photoIds = d.photoIds
      let crops = d.crops
      if (d.id === id) ({ photoIds, crops } = edit)
      for (const x of exchanges) {
        if (x.designId !== d.id) continue
        photoIds = photoIds.map((p, i) => (i === x.slot ? x.photoId : p))
        crops = crops.map((c, i) => (i === x.slot ? CENTER : c))
      }
      const rotations = photoIds.map((p, i) => (p === d.photoIds[i] ? d.rotations[i] : photos[p].rotation))
      return { ...d, photoIds, crops, rotations, rev: d.rev + 1, status: 'pending' as const, blob: undefined }
    }),
  }))
  await Promise.all([...touched].map((t) => makeOne(t, true)))
}

export const toggleExcluded = (id: string) =>
  set((s) => ({
    designs: s.designs.map((d) => (d.id === id ? { ...d, excluded: !d.excluded } : d)),
    chosen: s.chosen.filter((c) => c !== id),
  }))
export const toggleChosen = (id: string) =>
  set((s) => ({ chosen: s.chosen.includes(id) ? s.chosen.filter((i) => i !== id) : [...s.chosen, id] }))

/* ---------- downloads ---------- */

export const nameFor = (d: Design, type: OutputType) => pictureName(event.prefix, d.number, type)

/** Returns the finished file, remade from the original photos if the file format has changed. */
async function fileFor(d: Design): Promise<{ blob: Blob; type: OutputType }> {
  const type = typeFor(d, get())
  if (d.blob && d.blobType === type) return { blob: d.blob, type }
  const { blob } = await render(d, type)
  if (get().designs.find((x) => x.id === d.id)?.rev === d.rev) patchDesign(d.id, { blob, blobType: type })
  return { blob, type }
}

export function estimateBytes(designs: Design[], s: Pick<State, 'photos' | 'fileChoice'>): number {
  return designs.reduce((sum, d) => {
    const type = typeFor(d, s)
    if (d.blob && d.blobType === type) return sum + d.blob.size
    const f = FORMATS[d.formatId]
    return sum + f.w * f.h * (type === 'png' ? 1.8 : 0.6)
  }, 0)
}

export function saveBlob(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000)
}

const markSaved = (done: Map<string, number>) =>
  set((s) => ({ designs: s.designs.map((d) => (done.has(d.id) ? { ...d, savedRev: done.get(d.id)! } : d)) }))

const BATCH = 'photobooth-batch'
const batchTag = () => `${eventKey}|${event.isoDate || isoDay(new Date())}`
function lastSavedBatch(): number {
  try {
    const b = JSON.parse(localStorage.getItem(BATCH) ?? '{}')
    return b.tag === batchTag() ? b.n : 0
  } catch {
    return 0
  }
}
set({ batch: lastSavedBatch() + 1 })
const rememberBatch = () => {
  try {
    localStorage.setItem(BATCH, JSON.stringify({ tag: batchTag(), n: get().batch }))
  } catch {
    /* not remembered */
  }
}

export async function downloadOne(d: Design) {
  try {
    const { blob, type } = await fileFor(d)
    saveBlob(blob, nameFor(d, type))
    markSaved(new Map([[d.id, d.rev]]))
    rememberBatch()
  } catch (e) {
    set({ notice: `Picture ${d.number} could not be saved. ${(e as Error).message}` })
  }
}

let zipStop: AbortController | null = null
export const cancelZip = () => zipStop?.abort()

export async function downloadMany(designs: Design[]) {
  if (designs.length === 1) return downloadOne(designs[0])
  if (!designs.length || (get().zip && !get().zip!.finished)) return
  const name = zipName(event.prefix, event.isoDate, get().batch, new Date())

  // Writing straight to disk avoids holding the whole ZIP in memory.
  let target: FileSystemWritableFileStream | null = null
  const picker = (window as { showSaveFilePicker?: (o: unknown) => Promise<FileSystemFileHandle> }).showSaveFilePicker
  if (picker) {
    try {
      const handle = await picker.call(window, { suggestedName: name, types: [{ description: 'ZIP file', accept: { 'application/zip': ['.zip'] } }] })
      target = await handle.createWritable()
    } catch (e) {
      if ((e as Error).name === 'AbortError') return
      target = null
    }
  }

  const stop = (zipStop = new AbortController())
  const saved = new Map<string, number>()
  const failed: string[] = []
  set({ zip: { done: 0, total: designs.length, failed } })
  async function* entries() {
    for (const d of designs) {
      if (stop.signal.aborted) return
      try {
        const { blob, type } = await fileFor(d)
        yield { name: nameFor(d, type), input: blob, lastModified: new Date(), size: blob.size }
        saved.set(d.id, d.rev)
      } catch (e) {
        failed.push(`${nameFor(d, typeFor(d, get()))}: ${(e as Error).message}`)
      }
      set((s) => ({ zip: s.zip && { ...s.zip, done: s.zip.done + 1 } }))
    }
  }
  try {
    const stream = makeZip(entries())
    if (target) await stream.pipeTo(target, { signal: stop.signal })
    else {
      const blob = await new Response(stream).blob()
      stop.signal.throwIfAborted()
      saveBlob(new Blob([blob], { type: 'application/zip' }), name)
    }
    markSaved(saved)
    rememberBatch()
    set((s) => ({ zip: s.zip && { ...s.zip, failed: [...failed], finished: true } }))
  } catch (e) {
    const cancelled = stop.signal.aborted
    set((s) => ({
      zip: s.zip && { ...s.zip, finished: true, cancelled },
      notice: cancelled ? null : `The ZIP could not be saved. ${(e as Error).message} Your pictures are still here, so you can try again.`,
    }))
  }
}

/* ---------- Google Drive ---------- */

const FOLDER_KEY = `photobooth-folder-${eventKey}`
const api = createDriveApi(getToken)
let driveStop: AbortController | null = null
const drive = (patch: Partial<State['drive']>) => set((s) => ({ drive: { ...s.drive, ...patch } }))
const driveItem = (id: string, item: State['drive']['items'][string]) =>
  set((s) => ({ drive: { ...s.drive, items: { ...s.drive.items, [id]: item } } }))

export function cancelUpload() {
  driveStop?.abort()
}

function backOnline(signal: AbortSignal): Promise<void> {
  return new Promise((ok, no) => {
    const finish = (fn: () => void) => () => {
      clearTimeout(timer)
      window.removeEventListener('online', up)
      signal.removeEventListener('abort', cancelled)
      fn()
    }
    const up = finish(ok)
    const cancelled = finish(() => no(new DOMException('Cancelled', 'AbortError')))
    const timer = navigator.onLine ? setTimeout(() => up(), 3000) : undefined
    window.addEventListener('online', up)
    signal.addEventListener('abort', cancelled)
  })
}

const setFolder = (folder: DriveFolder) => {
  const before = localStorage.getItem(FOLDER_KEY)
  // Records only make sense for the folder they were uploaded to.
  if (before && before !== folder.id) set((s) => ({ designs: s.designs.map((d) => ({ ...d, drive: undefined })) }))
  localStorage.setItem(FOLDER_KEY, folder.id)
  drive({ folder })
}

/** Uploads everything not yet in Drive. Also used by Retry Failed, Resume and after signing in again. */
export async function uploadToDrive() {
  if (['signing-in', 'preparing', 'uploading', 'offline'].includes(get().drive.phase)) return
  const stop = (driveStop = new AbortController())
  try {
    if (!hasToken()) {
      drive({ phase: 'signing-in', message: undefined })
      await signIn()
    }
    drive({ phase: 'preparing', message: undefined })
    setFolder(await api.openFolder(event.title, eventKey, localStorage.getItem(FOLDER_KEY), stop.signal))
    const list = downloadable(get())
    drive({
      phase: 'uploading',
      items: Object.fromEntries(list.map((d) => [d.id, { state: d.drive?.uploadedRev === d.rev ? 'done' : 'waiting' }])),
    })
    await runUploads(
      api, get().drive.folder!.id, event.prefix,
      list.map((d) => ({ id: d.id, rev: d.rev, type: typeFor(d, get()), record: d.drive, getBlob: async () => (await fileFor(d)).blob })),
      {
        record: (id, record) => {
          patchDesign(id, { drive: record })
          if (record.uploadedRev !== null) {
            markSaved(new Map([[id, record.uploadedRev]]))
          }
        },
        item: (id, state, error) => driveItem(id, { state, error }),
        offline: (waiting) => drive({ phase: waiting ? 'offline' : 'uploading' }),
        online: backOnline,
      },
      stop.signal,
    )
    const failed = Object.values(get().drive.items).filter((i) => i.state === 'failed').length
    drive({ phase: 'finished', message: failed ? `${failed} could not be uploaded.` : undefined })
  } catch (e) {
    if (e instanceof SignInNeeded) {
      forgetToken()
      drive({ phase: 'needs-sign-in' })
    } else if ((e as Error).name === 'AbortError') {
      set((s) => ({
        drive: {
          ...s.drive, phase: 'cancelled',
          items: Object.fromEntries(Object.entries(s.drive.items).map(([k, v]) => [k, v.state === 'uploading' ? { state: 'waiting' as const } : v])),
        },
      }))
    } else drive({ phase: 'error', message: (e as Error).message })
  }
}

export async function shareFolder() {
  const { folder } = get().drive
  if (!folder) return
  try {
    if (!hasToken()) await signIn()
    await api.shareWithLink(folder.id)
    drive({ folder: { ...folder, shared: true } })
  } catch (e) {
    set({ notice: `Sharing could not be turned on. ${(e as Error).message}` })
  }
}

/* ---------- next batch ---------- */

export function startNewBatch() {
  const s = get()
  for (const p of Object.values(s.photos)) if (p.thumbUrl) URL.revokeObjectURL(p.thumbUrl)
  for (const d of s.designs) if (d.previewUrl) URL.revokeObjectURL(d.previewUrl)
  clearProxies()
  set({
    photos: {}, order: [], manualOrder: false, picked: [], skipped: [], leftover: null, designs: [], madeFrom: null, chosen: [],
    zip: null, making: null, makeSeconds: null, look: 'original', batch: lastSavedBatch() + 1,
    drive: { phase: 'idle', items: {}, folder: s.drive.folder },
  })
  goTo(1)
}

/* ---------- medium-size photos for the live sample and adjust screen ---------- */

export interface Proxy {
  source: ImageBitmap
  width: number
  height: number
}
const proxies = new Map<string, Promise<Proxy>>()

export function getProxy(id: string): Promise<Proxy> {
  const hit = proxies.get(id)
  if (hit) {
    proxies.delete(id)
    proxies.set(id, hit)
    return hit
  }
  const made = runTask('proxy', { file: get().photos[id].file, max: 1800 }, true).then((r) => ({
    source: r.bitmap, width: r.bitmap.width, height: r.bitmap.height,
  }))
  made.catch(() => proxies.delete(id))
  proxies.set(id, made)
  // Only a handful are kept. The browser frees older ones once nothing is drawing them.
  while (proxies.size > 8) proxies.delete(proxies.keys().next().value!)
  return made
}
const clearProxies = () => proxies.clear()

window.addEventListener('beforeunload', (e) => {
  if (unsaved(get()).length || get().making) e.preventDefault()
})
