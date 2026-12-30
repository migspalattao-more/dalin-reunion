import { SignInNeeded } from './driveApi'

export const CLIENT_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '').trim()
const SCOPE = 'https://www.googleapis.com/auth/drive.file'

interface TokenResponse {
  access_token?: string
  expires_in?: number | string
  scope?: string
  error?: string
}
interface Gis {
  accounts: {
    oauth2: {
      initTokenClient(o: {
        client_id: string
        scope: string
        callback: (r: TokenResponse) => void
        error_callback: (e: { type?: string }) => void
      }): { requestAccessToken(o?: { prompt?: string }): void }
    }
  }
}
declare global {
  interface Window {
    google?: Gis
  }
}

let token = ''
let expires = 0
let script: Promise<void> | undefined

export const hasToken = () => !!token && Date.now() < expires - 60_000

export function getToken(): string {
  if (!token || Date.now() >= expires) throw new SignInNeeded('Please sign in again')
  return token
}

export const forgetToken = () => {
  token = ''
}

/** Google's sign-in script is the only outside code, and it loads only when the operator asks for Drive. */
function loadScript(): Promise<void> {
  script ??= new Promise<void>((ok, no) => {
    if (window.google?.accounts) return ok()
    const s = document.createElement('script')
    s.src = 'https://accounts.google.com/gsi/client'
    s.onload = () => ok()
    s.onerror = () => {
      s.remove()
      script = undefined
      no(new Error('Could not reach Google. Check the internet connection and try again.'))
    }
    document.head.append(s)
  })
  return script
}

export async function signIn(): Promise<void> {
  await loadScript()
  await new Promise<void>((ok, no) => {
    const client = window.google!.accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID,
      scope: SCOPE,
      callback: (r) => {
        if (r.error || !r.access_token) return no(new Error('Google sign-in did not finish. Please try again.'))
        if (r.scope !== undefined && !r.scope.includes(SCOPE))
          return no(new Error('Please tick the Google Drive box when signing in, so pictures can be uploaded.'))
        token = r.access_token
        expires = Date.now() + Number(r.expires_in ?? 3600) * 1000
        ok()
      },
      error_callback: (e) =>
        no(new Error(e.type === 'popup_failed_to_open'
          ? 'The browser blocked the Google sign-in window. Allow pop-ups for this page and try again.'
          : 'Google sign-in was closed before it finished.')),
    })
    client.requestAccessToken()
  })
}
