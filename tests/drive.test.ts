import { describe, expect, it } from 'vitest'
import { createDriveApi, SignInNeeded } from '../src/lib/driveApi'
import { runUploads, type UploadItem } from '../src/lib/uploadQueue'
import type { DriveRecord } from '../src/lib/types'

/** Pretend Google Drive. `trouble` can break a request before or after the server has acted on it. */
function fakeDrive() {
  const files = new Map<string, { name: string; parent?: string; size: number; folder?: boolean; key?: string }>()
  const sessions = new Map<string, { id: string; name: string; parent?: string }>()
  const state = { files, trouble: (_step: string, _name: string): 'before' | 'after' | number | undefined => undefined, nextId: 1 }
  const reply = (data: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(data), { status, headers })
  const fetcher = async (url: string, init: RequestInit = {}) => {
    const u = new URL(url)
    const method = init.method ?? 'GET'
    const data = typeof init.body === 'string' ? JSON.parse(init.body) : null
    const act = (): Response => {
      if (u.pathname.endsWith('/generateIds')) return reply({ ids: Array.from({ length: +u.searchParams.get('count')! }, () => `id${state.nextId++}`) })
      if (u.pathname === '/session') {
        const s = sessions.get(u.searchParams.get('s')!)!
        files.set(s.id, { name: s.name, parent: s.parent ?? files.get(s.id)?.parent, size: (init.body as Blob).size })
        return reply({ id: s.id })
      }
      if (u.pathname.startsWith('/upload')) {
        const id = method === 'PATCH' ? u.pathname.split('/').pop()! : data.id
        if (method === 'POST' && files.has(id)) return reply({ error: { message: 'exists' } }, 409)
        const s = `s${state.nextId++}`
        sessions.set(s, { id, name: data.name, parent: data.parents?.[0] })
        return reply({}, 200, { Location: `https://x.test/session?s=${s}` })
      }
      if (method === 'POST') {
        const id = `folder${state.nextId++}`
        files.set(id, { name: data.name, size: 0, folder: true, key: data.appProperties.photoboothEvent })
        return reply({ id })
      }
      const q = u.searchParams.get('q')
      if (q?.includes('in parents')) return reply({ files: [...files.values()].filter((f) => q.includes(`'${f.parent}'`)).map((f) => ({ name: f.name })) })
      if (q) return reply({ files: [...files].filter(([, f]) => f.folder && q.includes(`value='${f.key}'`)).map(([id]) => ({ id })) })
      const id = u.pathname.split('/').pop()!
      return files.has(id) ? reply({ id, trashed: false }) : reply({ error: { message: 'gone' } }, 404)
    }
    const step = u.pathname === '/session' ? 'content' : u.pathname.startsWith('/upload') ? 'start' : 'other'
    const problem = state.trouble(step, step === 'content' ? sessions.get(u.searchParams.get('s')!)!.name : data?.name)
    if (problem === 'before') throw new TypeError('network')
    if (typeof problem === 'number') return reply({ error: { message: 'busy' } }, problem)
    const res = act()
    if (problem === 'after') throw new TypeError('network')
    return res
  }
  return { ...state, state, api: createDriveApi(() => 't', fetcher, 1) }
}

function batch(n: number) {
  const items: UploadItem[] = Array.from({ length: n }, (_, i) => ({ id: `d${i}`, rev: 1, type: 'jpg', getBlob: async () => new Blob(['x'.repeat(i + 1)]) }))
  const log: Record<string, string> = {}
  const events = {
    record: (id: string, r: DriveRecord) => { items.find((i) => i.id === id)!.record = { ...r } },
    item: (id: string, s: string) => { log[id] = s },
    offline: () => undefined,
    online: async () => undefined,
  }
  return { items, log, events }
}
const go = () => new AbortController().signal

describe('Google Drive upload', () => {
  it('uploads separate, numbered files into one folder', async () => {
    const d = fakeDrive()
    const f = await d.api.openFolder('Dalin', 'key', null)
    const b = batch(5)
    await runUploads(d.api, f.id, 'R', b.items, b.events, go())
    expect([...d.files.values()].filter((x) => !x.folder).map((x) => x.name).sort()).toEqual(['R-001.jpg', 'R-002.jpg', 'R-003.jpg', 'R-004.jpg', 'R-005.jpg'])
    expect(f.shared).toBe(false)
  })

  it('retries failures without duplicates, even when the first try did reach Google', async () => {
    const d = fakeDrive()
    const f = await d.api.openFolder('Dalin', 'key', null)
    const b = batch(6)
    d.state.trouble = (step, name) => (step === 'content' && name === 'R-002.jpg' ? 400 : undefined)
    let dropped = 0
    const old = d.state.trouble
    // R-004 is saved by Google but the reply is lost.
    d.state.trouble = (step, name) => (step === 'content' && name === 'R-004.jpg' && !dropped++ ? 'after' : old(step, name))
    await runUploads(d.api, f.id, 'R', b.items, b.events, go())
    expect(b.log).toMatchObject({ d0: 'done', d1: 'failed', d3: 'done' })
    d.state.trouble = () => undefined
    await runUploads(d.api, f.id, 'R', b.items, b.events, go())
    const names = [...d.files.values()].filter((x) => !x.folder).map((x) => x.name).sort()
    expect(names).toEqual([1, 2, 3, 4, 5, 6].map((n) => `R-00${n}.jpg`))
    expect(Object.values(b.log).every((s) => s === 'done')).toBe(true)
  })

  it('reuses the folder and continues the numbering for the next batch', async () => {
    const d = fakeDrive()
    const f = await d.api.openFolder('Dalin', 'key', null)
    const one = batch(3)
    await runUploads(d.api, f.id, 'R', one.items, one.events, go())
    const again = await d.api.openFolder('Dalin', 'key', null)
    expect(again.id).toBe(f.id)
    const two = batch(2)
    await runUploads(d.api, again.id, 'R', two.items, two.events, go())
    expect(two.items.map((i) => i.record!.name)).toEqual(['R-004.jpg', 'R-005.jpg'])
  })

  it('replaces a changed picture instead of adding a second one', async () => {
    const d = fakeDrive()
    const f = await d.api.openFolder('Dalin', 'key', null)
    const b = batch(2)
    await runUploads(d.api, f.id, 'R', b.items, b.events, go())
    b.items[0].rev = 2
    b.items[0].getBlob = async () => new Blob(['new picture'])
    await runUploads(d.api, f.id, 'R', b.items, b.events, go())
    const saved = [...d.files.values()].filter((x) => !x.folder)
    expect(saved).toHaveLength(2)
    expect(saved.find((x) => x.name === 'R-001.jpg')!.size).toBe(11)
  })

  it('waits and carries on after the internet drops, and retries when Google is busy', async () => {
    const d = fakeDrive()
    const f = await d.api.openFolder('Dalin', 'key', null)
    const b = batch(4)
    let n = 0
    d.state.trouble = (step) => (step === 'other' ? undefined : [undefined, 'before', 503, 'before', 429, undefined][n++] as 'before')
    await runUploads(d.api, f.id, 'R', b.items, b.events, go())
    expect([...d.files.values()].filter((x) => !x.folder)).toHaveLength(4)
  })

  it('stops for sign-in and keeps finished uploads', async () => {
    const d = fakeDrive()
    const f = await d.api.openFolder('Dalin', 'key', null)
    const b = batch(6)
    let n = 0
    d.state.trouble = (step) => (step === 'content' && ++n > 2 ? 401 : undefined)
    await expect(runUploads(d.api, f.id, 'R', b.items, b.events, go(), 1)).rejects.toBeInstanceOf(SignInNeeded)
    d.state.trouble = () => undefined
    await runUploads(d.api, f.id, 'R', b.items, b.events, go(), 1)
    expect([...d.files.values()].filter((x) => !x.folder)).toHaveLength(6)
  })

  it('can be cancelled and continued', async () => {
    const d = fakeDrive()
    const f = await d.api.openFolder('Dalin', 'key', null)
    const b = batch(6)
    const stop = new AbortController()
    const events = { ...b.events, item: (id: string, s: string) => { b.log[id] = s; if (s === 'done') stop.abort() } }
    await expect(runUploads(d.api, f.id, 'R', b.items, events, stop.signal, 1)).rejects.toThrow('Cancelled')
    await runUploads(d.api, f.id, 'R', b.items, b.events, go())
    expect([...d.files.values()].filter((x) => !x.folder)).toHaveLength(6)
  })
})
