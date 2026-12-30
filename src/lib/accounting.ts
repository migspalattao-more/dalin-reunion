import type { Design, Photo } from './types'

export interface PhotoCheck {
  used: string[]
  excluded: string[]
  failed: string[]
  waiting: string[]
  unreadable: string[]
  notInDesign: string[]
}

/** Puts every photo in exactly one list, so none can go missing without being shown. */
export function checkPhotos(order: string[], photos: Record<string, Pick<Photo, 'status'>>, designs: Pick<Design, 'photoIds' | 'status' | 'excluded'>[]): PhotoCheck {
  const out: PhotoCheck = { used: [], excluded: [], failed: [], waiting: [], unreadable: [], notInDesign: [] }
  const best = new Map<string, keyof PhotoCheck>()
  const rank: (keyof PhotoCheck)[] = ['used', 'waiting', 'failed', 'excluded']
  for (const d of designs) {
    const state = d.excluded ? 'excluded' : d.status === 'done' ? 'used' : d.status === 'failed' ? 'failed' : 'waiting'
    for (const id of d.photoIds) {
      const now = best.get(id)
      if (!now || rank.indexOf(state) < rank.indexOf(now)) best.set(id, state)
    }
  }
  for (const id of order) out[photos[id].status === 'error' ? 'unreadable' : (best.get(id) ?? 'notInDesign')].push(id)
  return out
}
