/** Small Google Drive client. Only ever sees files this app created (drive.file permission). */
const API = 'https://www.googleapis.com/drive/v3'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3'
const FOLDER = 'application/vnd.google-apps.folder'

export class SignInNeeded extends Error {}
export class Offline extends Error {}
export class DriveError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

export interface DriveFolder {
  id: string
  link: string
  shared: boolean
}

type Fetch = (url: string, init?: RequestInit) => Promise<Response>
const quote = (s: string) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")
const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((ok, no) => {
    const stop = () => {
      clearTimeout(t)
      no(new DOMException('Cancelled', 'AbortError'))
    }
    const t = setTimeout(() => {
      signal?.removeEventListener('abort', stop)
      ok()
    }, ms)
    signal?.addEventListener('abort', stop, { once: true })
  })

export function createDriveApi(getToken: () => string, doFetch: Fetch = (u, i) => fetch(u, i), waitMs = 1000) {
  /** Retries busy responses. Connection failures surface as Offline so the caller can wait. */
  async function call(url: string, init: RequestInit = {}, signal?: AbortSignal): Promise<Response> {
    for (let attempt = 0; ; attempt++) {
      let res: Response
      try {
        const headers = new Headers(init.headers)
        headers.set('Authorization', `Bearer ${getToken()}`)
        res = await doFetch(url, { ...init, headers, signal })
      } catch (e) {
        if (e instanceof SignInNeeded || (e as Error).name === 'AbortError') throw e
        throw new Offline('The internet connection dropped')
      }
      if (res.ok) return res
      if (res.status === 401) throw new SignInNeeded('Please sign in again')
      const detail = await res.json().catch(() => null)
      const reason: string = detail?.error?.errors?.[0]?.reason ?? ''
      const busy = res.status === 429 || res.status >= 500 || /rateLimitExceeded/i.test(reason)
      if (busy && attempt < 4) {
        await sleep(waitMs * 2 ** attempt * (0.75 + Math.random() / 2), signal)
        continue
      }
      const text = reason === 'storageQuotaExceeded' ? 'Google Drive is full' : detail?.error?.message
      throw new DriveError(res.status, text || `Google Drive returned error ${res.status}`)
    }
  }
  const json = async (url: string, init?: RequestInit, signal?: AbortSignal) => (await call(url, init, signal)).json()
  const body = (data: unknown): RequestInit => ({
    method: 'POST', body: JSON.stringify(data), headers: { 'Content-Type': 'application/json; charset=UTF-8' },
  })
  const fields = 'id,webViewLink,trashed,permissions(type)'
  const toFolder = (f: { id: string; webViewLink?: string; permissions?: { type: string }[] }): DriveFolder => ({
    id: f.id,
    link: f.webViewLink ?? `https://drive.google.com/drive/folders/${f.id}`,
    shared: !!f.permissions?.some((p) => p.type === 'anyone'),
  })

  return {
    /** Finds this event's folder, or makes a private one. */
    async openFolder(name: string, eventKey: string, knownId: string | null, signal?: AbortSignal): Promise<DriveFolder> {
      if (knownId) {
        try {
          const f = await json(`${API}/files/${knownId}?fields=${fields}`, {}, signal)
          if (!f.trashed) return toFolder(f)
        } catch (e) {
          if (!(e instanceof DriveError && e.status === 404)) throw e
        }
      }
      const q = `mimeType='${FOLDER}' and trashed=false and appProperties has { key='photoboothEvent' and value='${quote(eventKey)}' }`
      const list = await json(`${API}/files?q=${encodeURIComponent(q)}&orderBy=createdTime&fields=files(${fields})`, {}, signal)
      if (list.files?.length) return toFolder(list.files[0])
      return toFolder(
        await json(`${API}/files?fields=${fields}`, body({ name, mimeType: FOLDER, appProperties: { photoboothEvent: eventKey } }), signal),
      )
    },

    async listNames(folderId: string, signal?: AbortSignal): Promise<string[]> {
      const names: string[] = []
      let page = ''
      do {
        const q = encodeURIComponent(`'${quote(folderId)}' in parents and trashed=false`)
        const r = await json(`${API}/files?q=${q}&pageSize=1000&fields=nextPageToken,files(name)${page ? `&pageToken=${page}` : ''}`, {}, signal)
        for (const f of r.files) names.push(f.name)
        page = r.nextPageToken ? encodeURIComponent(r.nextPageToken) : ''
      } while (page)
      return names
    },

    /** Reserves file IDs up front. Reusing an ID on retry is what prevents duplicates. */
    async reserveIds(count: number, signal?: AbortSignal): Promise<string[]> {
      const ids: string[] = []
      while (ids.length < count) {
        const n = Math.min(1000, count - ids.length)
        ids.push(...(await json(`${API}/files/generateIds?count=${n}&space=drive&type=files`, {}, signal)).ids)
      }
      return ids
    },

    /** Creates the file, or replaces its contents if an earlier try already created it. */
    async upload(f: { id: string; name: string; folderId: string; blob: Blob; exists: boolean }, signal?: AbortSignal) {
      const start = (create: boolean) =>
        call(
          create ? `${UPLOAD}/files?uploadType=resumable&fields=id` : `${UPLOAD}/files/${f.id}?uploadType=resumable&fields=id`,
          {
            ...body(create ? { id: f.id, name: f.name, parents: [f.folderId], mimeType: f.blob.type } : { name: f.name, mimeType: f.blob.type }),
            method: create ? 'POST' : 'PATCH',
          },
          signal,
        )
      let session: Response
      try {
        session = await start(!f.exists)
      } catch (e) {
        if (f.exists || !(e instanceof DriveError && e.status === 409)) throw e
        session = await start(false)
      }
      const target = session.headers.get('Location')
      if (!target) throw new DriveError(0, 'Google Drive did not accept the upload')
      await call(target, { method: 'PUT', body: f.blob }, signal)
    },

    async shareWithLink(folderId: string) {
      await call(`${API}/files/${folderId}/permissions`, body({ type: 'anyone', role: 'reader' }))
    },
  }
}
export type DriveApi = ReturnType<typeof createDriveApi>
