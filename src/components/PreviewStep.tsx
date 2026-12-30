import { memo, useState } from 'react'
import { Download, Eye, EyeOff } from 'lucide-react'
import { downloadMany, downloadOne, goTo, setLook, toggleChosen, toggleExcluded } from '../actions'
import { checkPhotos } from '../lib/accounting'
import { FORMATS } from '../lib/formats'
import { LOOKS } from '../lib/render'
import type { Design, Look } from '../lib/types'
import { downloadable, isBusy, set, stepsFor, usePlan, useStore } from '../store'
import { MakingProgress, UnfinishedDesigns } from './GenerateStep'
import { Lightbox } from './Lightbox'
import { ZipStatus } from './ShareStep'
import { Button, IconButton, Note, plural } from './ui'

export function PreviewStep() {
  const s = useStore()
  const plan = usePlan()
  const steps = stepsFor(s, plan)
  const [open, setOpen] = useState<string | null>(null)
  const ready = downloadable(s)
  const busy = isBusy(s)
  const picked = ready.filter((d) => s.chosen.includes(d.id))

  return (
    <div className="space-y-5">
      {steps.outdated && (
        <Note tone="warn" action={<Button size="sm" variant="primary" onClick={() => goTo(4)}>Generate Again</Button>}>
          <strong>Out of date.</strong> You changed the photos, layout or border after making these.
        </Note>
      )}
      <MakingProgress />
      <UnfinishedDesigns />
      <PhotoCheckLine />

      <div className="flex flex-wrap items-end justify-between gap-4">
        <fieldset disabled={busy}>
          <legend className="mb-2 font-semibold">Look for the whole batch</legend>
          <div className="flex flex-wrap gap-2">
            {(Object.keys(LOOKS) as Look[]).map((l) => (
              <button key={l} type="button" aria-pressed={s.look === l} onClick={() => void setLook(l)}
                className={`min-h-11 rounded-lg border-2 px-4 font-semibold disabled:cursor-not-allowed ${s.look === l ? 'border-blue bg-blue text-white' : 'border-line bg-white hover:border-[#8f8675]'}`}>
                {LOOKS[l].label}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm" onClick={() => set({ chosen: picked.length === ready.length ? [] : ready.map((d) => d.id) })} disabled={!ready.length}>
            {picked.length === ready.length && ready.length ? 'Clear selection' : 'Select all'}
          </Button>
          <Button icon={<Download size={18} />} disabled={!picked.length || busy} onClick={() => void downloadMany(picked)}>Download Selected ({picked.length})</Button>
        </div>
      </div>
      <ZipStatus />

      <ul className="grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-4">
        {s.designs.map((d) => <DesignCard key={d.id} design={d} chosen={s.chosen.includes(d.id)} onOpen={setOpen} />)}
      </ul>
      <div className="sticky bottom-0 z-20 -mx-6 -mb-5 flex justify-end rounded-b-2xl border-t border-line bg-white px-6 py-3">
        <Button variant="primary" size="lg" disabled={!ready.length} onClick={() => goTo(6)}>Continue to Download / Share</Button>
      </div>
      {open && <Lightbox id={open} onMove={setOpen} onClose={() => setOpen(null)} />}
    </div>
  )
}

const DesignCard = memo(function DesignCard({ design: d, chosen, onOpen }: { design: Design; chosen: boolean; onOpen: (id: string) => void }) {
  const f = FORMATS[d.formatId]
  const usable = d.status === 'done' && !d.excluded
  return (
    <li className={`relative flex flex-col rounded-lg border-2 bg-paper p-3 [contain-intrinsic-size:auto_330px] [content-visibility:auto] ${chosen ? 'border-blue' : 'border-line'}`}>
      <button type="button" onClick={() => onOpen(d.id)} aria-label={`Enlarge design ${d.number}`} className="grid h-60 place-items-center">
        {d.previewUrl ? (
          <img src={d.previewUrl} alt={`Design ${d.number}`} className={`max-h-60 max-w-full object-contain shadow-md ${d.excluded ? 'opacity-30 grayscale' : d.status !== 'done' ? 'opacity-50' : ''}`} style={{ aspectRatio: `${f.w} / ${f.h}` }} />
        ) : (
          <span className="text-muted">{d.status === 'failed' ? 'Failed' : d.status === 'working' ? 'Making…' : 'Waiting'}</span>
        )}
      </button>
      {usable && (
        <label className="absolute top-2 left-2 grid size-9 cursor-pointer place-items-center rounded-md bg-white shadow">
          <input type="checkbox" className="size-5 accent-blue" checked={chosen} onChange={() => toggleChosen(d.id)} aria-label={`Select design ${d.number}`} />
        </label>
      )}
      <div className="mt-3 flex items-center gap-2">
        <strong className="font-display text-xl">{String(d.number).padStart(3, '0')}</strong>
        {d.excluded && <span className="text-sm font-semibold text-red">Excluded</span>}
        {d.savedRev === d.rev && !d.excluded && <span className="text-sm font-semibold text-green">Saved</span>}
        <span className="ml-auto flex gap-1">
          <IconButton label={d.excluded ? `Include design ${d.number}` : `Exclude design ${d.number}`} onClick={() => toggleExcluded(d.id)}>{d.excluded ? <Eye size={18} /> : <EyeOff size={18} />}</IconButton>
          <Button size="sm" icon={<Download size={16} />} disabled={!usable} aria-label={`Download design ${d.number}`} onClick={() => void downloadOne(d)}>Download</Button>
        </span>
      </div>
    </li>
  )
})

function PhotoCheckLine() {
  const { order, photos, designs, skipped } = useStore()
  const c = checkPhotos(order, photos, designs)
  const names = (ids: string[]) => ids.map((i) => photos[i].name).join(', ')
  const rows: [string, string[]][] = [
    ['excluded', c.excluded], ['in a failed design', c.failed], ['waiting', c.waiting], ['could not be opened', c.unreadable], ['not in any design', c.notInDesign],
  ]
  const problems = rows.filter(([, ids]) => ids.length)
  if (!problems.length && !skipped.length) return <p className="text-muted">All {plural(order.length, 'photo')} used.</p>
  return (
    <details className="rounded-lg bg-sand px-4 py-3">
      <summary className="cursor-pointer font-semibold">
        {[`${c.used.length} of ${plural(order.length, 'photo')} used`, ...problems.map(([t, ids]) => `${ids.length} ${t}`), ...(skipped.length ? [`${plural(skipped.length, 'file')} skipped`] : [])].join(', ')}
      </summary>
      <ul className="mt-2 max-h-52 overflow-auto">
        {problems.map(([t, ids]) => <li key={t}><strong className="first-letter:uppercase">{t}:</strong> {names(ids)}</li>)}
        {skipped.length > 0 && <li><strong>Skipped files:</strong> {skipped.map((f) => f.name).join(', ')}</li>}
      </ul>
    </details>
  )
}
