import { DriveError, Offline, SignInNeeded, type DriveApi } from './driveApi'
import { highestNumber, pictureName } from './naming'
import type { DriveRecord, OutputType } from './types'

export interface UploadItem {
  id: string
  rev: number
  type: OutputType
  record?: DriveRecord
  getBlob: () => Promise<Blob>
}

export interface UploadEvents {
  record: (id: string, record: DriveRecord) => void
  item: (id: string, state: 'uploading' | 'done' | 'failed' | 'waiting', error?: string) => void
  offline: (waiting: boolean) => void
  online: (signal: AbortSignal) => Promise<void>
}

/**
 * Gives every new picture its name and Drive ID before anything is sent. Pictures that already
 * have one keep it, so a retry always points at the same Drive file.
 */
export async function assignRecords(
  api: DriveApi, folderId: string, prefix: string, items: UploadItem[], signal: AbortSignal,
): Promise<Map<string, DriveRecord>> {
  const records = new Map<string, DriveRecord>()
  const fresh = items.filter((i) => !i.record)
  for (const i of items) if (i.record) records.set(i.id, { ...i.record, name: i.record.name.replace(/\.\w+$/, `.${i.type}`) })
  if (fresh.length) {
    const taken = [...(await api.listNames(folderId, signal)), ...[...records.values()].map((r) => r.name)]
    const ids = await api.reserveIds(fresh.length, signal)
    let n = highestNumber(taken, prefix)
    fresh.forEach((i, k) => records.set(i.id, { fileId: ids[k], name: pictureName(prefix, ++n, i.type), uploadedRev: null }))
  }
  return records
}

/** Uploads a few at a time. Throws SignInNeeded or AbortError; other problems mark one item as failed. */
export async function runUploads(
  api: DriveApi, folderId: string, prefix: string, items: UploadItem[], on: UploadEvents, signal: AbortSignal, parallel = 3,
): Promise<void> {
  const records = await assignRecords(api, folderId, prefix, items, signal)
  for (const [id, r] of records) on.record(id, r)
  const queue = items.filter((i) => records.get(i.id)!.uploadedRev !== i.rev)
  let fatal: unknown

  const worker = async () => {
    while (queue.length && !fatal && !signal.aborted) {
      const item = queue.shift()!
      const record = records.get(item.id)!
      on.item(item.id, 'uploading')
      let drops = 0
      for (;;) {
        try {
          const blob = await item.getBlob()
          await api.upload({ id: record.fileId, name: record.name, folderId, blob, exists: record.uploadedRev !== null }, signal)
          record.uploadedRev = item.rev
          on.record(item.id, { ...record })
          on.item(item.id, 'done')
          break
        } catch (e) {
          if (e instanceof Offline && ++drops <= 5) {
            on.item(item.id, 'waiting')
            on.offline(true)
            try {
              await on.online(signal)
            } catch {
              return
            }
            on.offline(false)
            on.item(item.id, 'uploading')
            continue
          }
          if (e instanceof SignInNeeded || (e as Error).name === 'AbortError') {
            fatal ??= e
            on.item(item.id, 'waiting')
          } else if (e instanceof DriveError && e.status === 404 && record.uploadedRev !== null) {
            on.item(item.id, 'failed', 'This picture was deleted from Google Drive')
          } else on.item(item.id, 'failed', (e as Error).message)
          break
        }
      }
    }
  }
  await Promise.all(Array.from({ length: parallel }, worker))
  if (fatal) throw fatal
  if (signal.aborted) throw new DOMException('Cancelled', 'AbortError')
}
