import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { CloudUpload, Copy, Download, ExternalLink, Printer, RefreshCw } from 'lucide-react'
import QRCode from 'qrcode'
import { cancelUpload, cancelZip, downloadMany, estimateBytes, shareFolder, startNewBatch, typeFor, uploadToDrive } from '../actions'
import { event } from '../lib/event'
import { CLIENT_ID } from '../lib/googleAuth'
import { formatBytes } from '../lib/naming'
import type { FileChoice } from '../lib/types'
import { downloadable, isBusy, set, stepsFor, unsaved, usePlan, useStore } from '../store'
import { Button, Choice, Confirm, Modal, Note, plural, ProgressLine } from './ui'

export function ZipStatus() {
  const zip = useStore((s) => s.zip)
  if (!zip) return null
  if (!zip.finished)
    return (
      <div className="space-y-3">
        <ProgressLine done={zip.done} total={zip.total} label={`Saving ZIP, ${zip.done} of ${zip.total}`} />
        <Button onClick={cancelZip}>Cancel</Button>
      </div>
    )
  if (zip.cancelled) return <Note>Download cancelled. Your pictures are still here.</Note>
  if (zip.failed.length)
    return (
      <Note tone="bad">
        <strong>ZIP saved with {plural(zip.total - zip.failed.length, 'picture')}. {plural(zip.failed.length, 'picture')} failed:</strong>
        <ul>{zip.failed.map((f) => <li key={f}>{f}</li>)}</ul>
      </Note>
    )
  return zip.done === zip.total ? <Note tone="good">ZIP saved with {plural(zip.total, 'picture')}.</Note> : null
}

export function ShareStep() {
  const s = useStore()
  const plan = usePlan()
  const steps = stepsFor(s, plan)
  const [asking, setAsking] = useState(false)
  const ready = downloadable(s)
  const picked = ready.filter((d) => s.chosen.includes(d.id))
  const busy = isBusy(s)
  const left = unsaved(s).length
  const anySaved = s.designs.some((d) => d.savedRev !== null)
  const types = ready.map((d) => typeFor(d, s))
  const heif = ready.some((d) => d.photoIds.some((id) => s.photos[id].kind === 'heif'))
  const mixed = ready.some((d) => new Set(d.photoIds.map((id) => s.photos[id].kind)).size > 1)

  return (
    <div className="space-y-7">
      {steps.outdated && <Note tone="warn"><strong>Out of date.</strong> These pictures were made before your latest changes. Use Generate Again in step 4 to update them.</Note>}
      <fieldset disabled={busy}>
        <legend className="mb-3 text-xl font-semibold">File format</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {([['jpg', 'High-quality JPG', 'Best for printing and sharing. Quality 95%.'], ['same', 'Same as original', 'JPG photos save as JPG. PNG photos save as PNG.']] as [FileChoice, string, string][]).map(([v, name, text]) => (
            <Choice key={v} name="format" value={v} current={s.fileChoice} onChange={(fileChoice) => set({ fileChoice })} disabled={busy} className="p-4 pr-10">
              <span className="block text-lg font-semibold">{name}</span>
              <span className="text-muted">{text}</span>
            </Choice>
          ))}
        </div>
        {s.fileChoice === 'same' && (
          <p className="mt-3 text-muted">
            {plural(types.filter((t) => t === 'jpg').length, 'JPG')}, {plural(types.filter((t) => t === 'png').length, 'PNG')}.
            {heif && ' Designs with HEIF photos are saved as high-quality JPG, because browsers cannot reliably save HEIF.'}
            {mixed && ' Designs that mix photo types are saved as JPG.'}
          </p>
        )}
      </fieldset>

      <div className="space-y-4">
        <Button variant="primary" className="min-h-18! w-full text-2xl!" icon={<Download size={28} />} disabled={busy || !ready.length} onClick={() => void downloadMany(ready)}>
          Download All ({plural(ready.length, 'picture')}, about {formatBytes(estimateBytes(ready, s))})
        </Button>
        <div className="flex flex-wrap items-center gap-3">
          <Button icon={<Download size={18} />} disabled={busy || !picked.length} onClick={() => void downloadMany(picked)}>Download Selected ({picked.length})</Button>
          {!picked.length && <span className="text-muted">Tick pictures in Preview Results to download only those.</span>}
        </div>
        <ZipStatus />
      </div>

      {CLIENT_ID && <DrivePanel />}

      {anySaved && (
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line pt-6">
          <p className="text-lg">{left ? `${plural(left, 'picture')} not saved yet.` : 'All pictures are saved.'}</p>
          <Button size="lg" variant={left ? 'secondary' : 'primary'} icon={<RefreshCw />} disabled={busy} onClick={() => (left ? setAsking(true) : startNewBatch())}>Start New Batch</Button>
        </div>
      )}
      {asking && (
        <Confirm danger title="Start a new batch?" confirm="Discard and start new" onClose={() => setAsking(false)} onConfirm={startNewBatch}>
          <p><strong>{plural(left, 'picture')} {left === 1 ? 'has' : 'have'} not been saved</strong> and will be lost. Your original photos are safe.</p>
        </Confirm>
      )}
    </div>
  )
}

const ITEM_TEXT = { waiting: 'Waiting', uploading: 'Uploading…', done: 'Uploaded', failed: 'Failed' }

function DrivePanel() {
  const s = useStore()
  const { phase, message, items, folder } = s.drive
  const [confirm, setConfirm] = useState(false)
  const [qrOpen, setQrOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const ready = downloadable(s)
  const list = Object.values(items)
  const done = list.filter((i) => i.state === 'done').length
  const failed = list.filter((i) => i.state === 'failed').length
  const running = ['signing-in', 'preparing', 'uploading', 'offline'].includes(phase)
  const left = ready.filter((d) => d.drive?.uploadedRev !== d.rev).length
  const started = phase !== 'idle'

  return (
    <div className="space-y-4 border-t border-line pt-6">
      <h3 className="text-xl font-semibold">Google Drive</h3>
      {!running && left > 0 && (
        <Button size="lg" icon={<CloudUpload />} disabled={isBusy(s)} onClick={() => void uploadToDrive()}>
          {phase === 'needs-sign-in' ? 'Sign in again and continue' : failed ? `Retry Failed (${left})` : phase === 'cancelled' || phase === 'error' ? `Continue upload (${left})` : `Upload All to Google Drive (${left})`}
        </Button>
      )}
      {phase === 'signing-in' && <Note>Finish signing in with Google in the window that opened.</Note>}
      {phase === 'preparing' && <p role="status">Opening the folder…</p>}
      {phase === 'needs-sign-in' && <Note tone="warn">Google sign-in ran out. Finished uploads are safe. Sign in again to continue with the rest.</Note>}
      {phase === 'offline' && <Note tone="warn">Waiting for the internet. The upload will carry on by itself. Keep this page open.</Note>}
      {phase === 'cancelled' && <Note>Upload cancelled. {plural(done, 'picture')} already in Google Drive.</Note>}
      {phase === 'error' && <Note tone="bad"><span role="alert">{message}</span></Note>}
      {phase === 'finished' && failed > 0 && <Note tone="bad">{message} You can retry without creating duplicates.</Note>}
      {phase === 'finished' && !failed && left === 0 && <Note tone="good">{plural(done, 'picture')} uploaded.</Note>}
      {(phase === 'uploading' || phase === 'offline') && <ProgressLine done={done} total={list.length} label={`Uploading, ${done} of ${list.length}`} />}
      {running && phase !== 'signing-in' && <Button onClick={cancelUpload}>Cancel</Button>}
      {started && list.length > 0 && (
        <details open={failed > 0}>
          <summary className="cursor-pointer font-semibold">Status of each picture</summary>
          <ul className="mt-2 max-h-64 overflow-auto rounded-lg border border-line">
            {s.designs.filter((d) => items[d.id]).map((d) => (
              <li key={d.id} className="flex justify-between gap-4 border-b border-line px-4 py-1.5 last:border-0">
                <span>{d.drive?.name ?? `Design ${d.number}`}</span>
                <span className={items[d.id].state === 'failed' ? 'text-red' : items[d.id].state === 'done' ? 'text-green' : 'text-muted'}>{ITEM_TEXT[items[d.id].state]}{items[d.id].error ? `: ${items[d.id].error}` : ''}</span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {folder && !running && (
        <div className="flex flex-wrap items-start gap-6 rounded-xl bg-paper p-5">
          <button type="button" onClick={() => setQrOpen(true)} aria-label="Enlarge QR code" className="rounded-lg border border-line bg-white p-2"><Qr link={folder.link} size={150} /></button>
          <div className="min-w-64 flex-1 space-y-4">
            {folder.shared
              ? <Note tone="good">Anyone with the link can view the pictures in this folder.</Note>
              : <Note tone="warn"><strong>This folder is private.</strong> Relatives can't open the link or QR code until you allow it.</Note>}
            <div className="flex flex-wrap gap-3">
              <a href={folder.link} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#8f8675] bg-white px-4 font-semibold hover:border-blue hover:text-blue"><ExternalLink size={18} />Open Folder</a>
              <Button icon={<Copy size={18} />} onClick={async () => { await navigator.clipboard.writeText(folder.link); setCopied(true); setTimeout(() => setCopied(false), 2500) }}>{copied ? 'Link copied' : 'Copy Link'}</Button>
              {!folder.shared && <Button onClick={() => setConfirm(true)}>Allow anyone with the link to view</Button>}
            </div>
          </div>
        </div>
      )}
      {confirm && (
        <Confirm title="Let anyone with the link view?" confirm="Allow viewing" onClose={() => setConfirm(false)} onConfirm={shareFolder}>
          <p>Anyone who has the link or scans the QR code will be able to see and download every picture in this folder, without signing in. This includes pictures you add later.</p>
          <p>They can't change or delete anything. You can turn this off in Google Drive at any time.</p>
        </Confirm>
      )}
      {qrOpen && folder && (
        <Modal title="Scan to see the photos" onClose={() => setQrOpen(false)}>
          <div className="flex flex-col items-center gap-5">
            <Qr link={folder.link} size={420} />
            {!folder.shared && <p className="text-center font-semibold text-red">This folder is still private, so relatives can't open it yet.</p>}
            <Button icon={<Printer size={18} />} onClick={() => window.print()}>Print</Button>
          </div>
        </Modal>
      )}
      {qrOpen && folder && createPortal(
        <div className="print-sheet hidden flex-col items-center gap-8 pt-24 text-center print:flex">
          <p className="font-display text-6xl font-bold">{event.title}</p>
          <Qr link={folder.link} size={460} />
          <p className="text-3xl">Scan to see the photos</p>
        </div>, document.body)}
    </div>
  )
}

function Qr({ link, size }: { link: string; size: number }) {
  const [src, setSrc] = useState('')
  useEffect(() => {
    void QRCode.toDataURL(link, { width: 900, margin: 2, errorCorrectionLevel: 'M' }).then(setSrc)
  }, [link])
  return src ? <img src={src} width={size} height={size} alt="QR code for the Google Drive folder" className="max-w-full" /> : null
}
