import { useState } from 'react'
import { Sparkles } from 'lucide-react'
import { Missing } from '../App'
import { cancelMaking, generateAll, goTo, makeWaiting } from '../actions'
import { BUILTINS } from '../lib/builtinBorders'
import { FORMATS } from '../lib/formats'
import { isBusy, neededFormats, readyPhotos, stepsFor, usePlan, useStore } from '../store'
import { Button, Confirm, Note, plural, ProgressLine } from './ui'

export function MakingProgress() {
  const making = useStore((s) => s.making)
  if (!making) return null
  return (
    <div className="space-y-4">
      <ProgressLine done={making.done} total={making.total} label={making.stopping ? 'Stopping…' : `Making designs, ${making.done} of ${making.total}`} />
      <Button onClick={cancelMaking} disabled={making.stopping}>Cancel</Button>
    </div>
  )
}

/** Shown after a cancel or failure, so nothing is left half finished without a clear next step. */
export function UnfinishedDesigns() {
  const { designs, making, photos } = useStore()
  if (making) return null
  const waiting = designs.filter((d) => d.status === 'pending').length
  const failed = designs.filter((d) => d.status === 'failed')
  return (
    <>
      {waiting > 0 && (
        <Note tone="warn" action={<Button size="sm" onClick={makeWaiting}>Continue</Button>}>
          <strong>{plural(waiting, 'design')} not made yet.</strong> You stopped before {waiting === 1 ? 'it was' : 'they were'} finished.
        </Note>
      )}
      {failed.length > 0 && (
        <Note tone="bad" action={<Button size="sm" onClick={makeWaiting}>Try again</Button>}>
          <strong>{plural(failed.length, 'design')} failed.</strong> The rest of the batch is fine.
          <ul>{failed.map((d) => <li key={d.id}>Design {d.number}: {d.error || d.photoIds.map((i) => photos[i].name).join(', ')}</li>)}</ul>
        </Note>
      )}
    </>
  )
}

export function GenerateStep() {
  const s = useStore()
  const plan = usePlan()
  const steps = stepsFor(s, plan)
  const [asking, setAsking] = useState(false)
  if (!steps.available[3] && !s.making) return <Missing list={steps.missing} />

  const unreadable = s.order.length - readyPhotos(s).length
  const hasSwaps = s.designs.some((d) => d.planKey !== `${d.formatId}:${d.photoIds.join()}`)
  const start = () => (steps.hasResults && hasSwaps ? setAsking(true) : void generateAll())
  return (
    <div className="space-y-6">
      <dl className="grid gap-x-8 gap-y-3 text-lg sm:grid-cols-[auto_1fr]">
        <dt className="text-muted">Photos</dt>
        <dd className="font-semibold">
          {plural(readyPhotos(s).length, 'photo')}
          {plan.leftOut.length > 0 && `, ${plan.leftOut.length} left out (${plan.leftOut.map((i) => s.photos[i].name).join(', ')})`}
          {unreadable > 0 && `, ${unreadable} could not be opened`}
        </dd>
        <dt className="text-muted">Layout</dt>
        <dd className="font-semibold">{s.layout === 'single' ? 'Single Photo' : '3-Photo Layout'}</dd>
        <dt className="text-muted">Border</dt>
        <dd className="font-semibold">
          {neededFormats(plan).map((f) => {
            const ref = s.borders[f]
            const name = ref?.type === 'builtin' ? BUILTINS.find((b) => b.id === ref.design)?.name : ref && s.customs[ref.id]?.name
            return <span key={f} className="block">{plural(plan.designs.filter((d) => d.formatId === f).length, 'design')} in {FORMATS[f].short} with {name}</span>
          })}
        </dd>
      </dl>

      {s.making ? <MakingProgress /> : (
        <>
          {steps.outdated && <Note tone="warn"><strong>Your finished designs are out of date.</strong> You changed the photos, layout or border. The old designs are kept until you generate again.</Note>}
          <UnfinishedDesigns />
          {steps.hasResults && !steps.outdated ? (
            <div className="flex flex-wrap items-center gap-4">
              <Button variant="primary" size="lg" disabled={!steps.available[5]} onClick={() => goTo(5)}>See Preview Results</Button>
              <Button size="lg" disabled={isBusy(s)} onClick={start}>Generate Again ({plan.designs.length})</Button>
              {s.makeSeconds !== null && <span className="text-muted">Finished in {s.makeSeconds < 10 ? s.makeSeconds.toFixed(1) : Math.round(s.makeSeconds)} seconds</span>}
            </div>
          ) : (
            <Button variant="primary" className="min-h-20! w-full text-3xl!" icon={<Sparkles size={30} />} disabled={isBusy(s)} onClick={start}>
              {steps.outdated ? 'Generate Again' : 'Generate All'} ({plan.designs.length})
            </Button>
          )}
        </>
      )}
      {asking && (
        <Confirm title="Generate again?" confirm="Generate Again" onClose={() => setAsking(false)} onConfirm={generateAll}>
          <p>Photos you swapped in Preview Results will go back to their groups from step 2.</p>
        </Confirm>
      )}
    </div>
  )
}
