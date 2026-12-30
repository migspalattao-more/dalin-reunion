import { useEffect, type ReactNode } from 'react'
import { Check, Lock, Pencil } from 'lucide-react'
import { goTo } from './actions'
import { BorderStep } from './components/BorderStep'
import { GenerateStep } from './components/GenerateStep'
import { LayoutStep } from './components/LayoutStep'
import { PreviewStep } from './components/PreviewStep'
import { ShareStep } from './components/ShareStep'
import { UploadStep } from './components/UploadStep'
import { Button, Note, plural } from './components/ui'
import { event, eventLine } from './lib/event'
import { FORMATS } from './lib/formats'
import { BUILTINS } from './lib/builtinBorders'
import { downloadable, neededFormats, set, stepsFor, usePlan, useStore, type State } from './store'
import type { Plan } from './lib/grouping'

const TITLES = ['Upload Photos', 'Select Layout', 'Upload Border', 'Generate Photos', 'Preview Results', 'Download / Share']
const BODY = [UploadStep, LayoutStep, BorderStep, GenerateStep, PreviewStep, ShareStep]

function summary(n: number, s: State, plan: Plan): string {
  switch (n) {
    case 1:
      return `${plural(s.order.length, 'photo')} added${s.skipped.length ? `, ${plural(s.skipped.length, 'file')} skipped` : ''}`
    case 2:
      return s.layout === 'single' ? 'Single Photo' : `3-Photo Layout, ${FORMATS[s.tripleFormat].short}`
    case 3:
      return neededFormats(plan).map((f) => {
        const ref = s.borders[f]
        const name = ref?.type === 'builtin' ? BUILTINS.find((b) => b.id === ref.design)?.name : ref && s.customs[ref.id]?.name
        return `${FORMATS[f].short}: ${name ?? 'not chosen'}`
      }).join(', ')
    case 4: {
      const failed = s.designs.filter((d) => d.status === 'failed').length
      return `${plural(s.designs.filter((d) => d.status === 'done').length, 'design')} made${failed ? `, ${failed} failed` : ''}`
    }
    case 5: {
      const out = s.designs.filter((d) => d.excluded).length
      return `${plural(downloadable(s).length, 'picture')} ready${out ? `, ${out} excluded` : ''}`
    }
    default:
      return s.designs.some((d) => d.savedRev !== null) ? 'Pictures saved' : 'Ready to save'
  }
}

function lockReason(n: number, missing: string[]): string {
  if (n === 5 || n === 6) return 'Generate your designs first.'
  if (n === 2) return 'Add photos first.'
  if (n === 3) return missing.find((m) => !m.includes('step 3')) ?? 'Choose a layout first.'
  return ''
}

export function App() {
  const s = useStore()
  const plan = usePlan()
  const steps = stepsFor(s, plan)

  useEffect(() => {
    document.title = `${event.title} Photobooth`
    // A dropped file outside the drop area must not replace the page.
    const block = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) e.preventDefault()
    }
    window.addEventListener('dragover', block)
    window.addEventListener('drop', block)
    return () => {
      window.removeEventListener('dragover', block)
      window.removeEventListener('drop', block)
    }
  }, [])

  return (
    <>
      <header className="mx-auto flex max-w-6xl flex-wrap items-end justify-between gap-x-8 gap-y-2 px-6 pt-8 pb-5">
        <div>
          <h1 className="font-display text-5xl font-bold tracking-tight">{event.title}</h1>
          <p className="mt-1 text-muted">{['Photobooth', eventLine].filter(Boolean).join('  ·  ')}</p>
        </div>
        <div aria-hidden className="flex h-9 -skew-x-12 gap-1.5">
          {[event.colors.blue, event.colors.yellow, event.colors.black, event.colors.green, event.colors.red].map((c) => (
            <span key={c} className="w-3" style={{ background: c }} />
          ))}
        </div>
      </header>

      <nav aria-label="Progress" className="sticky top-0 z-30 border-y border-line bg-paper/95 backdrop-blur">
        <ol className="mx-auto grid max-w-6xl grid-cols-6 px-4">
          {TITLES.map((title, i) => {
            const n = i + 1
            const state = s.active === n ? 'Current' : steps.done[i] ? 'Done' : steps.available[i] ? 'Ready' : 'Not ready'
            const open = steps.available[i] || n === 4
            return (
              <li key={title}>
                <button type="button" disabled={!open} aria-current={s.active === n ? 'step' : undefined} onClick={() => goTo(n)}
                  className={`flex w-full items-center gap-2.5 border-b-4 px-2 py-3 text-left leading-tight ${
                    state === 'Current' ? 'border-blue' : state === 'Done' ? 'border-green' : 'border-transparent'} ${open ? 'hover:bg-sand' : 'cursor-not-allowed'}`}>
                  <span className={`grid size-8 shrink-0 place-items-center rounded-full font-display text-lg font-bold ${
                    state === 'Current' ? 'bg-blue text-white' : state === 'Done' ? 'bg-green text-white' : 'bg-sand text-muted'}`}>
                    {state === 'Done' ? <Check size={18} strokeWidth={3} /> : n}
                  </span>
                  <span className="min-w-0">
                    <span className={`block text-[15px] font-semibold ${state === 'Not ready' ? 'text-muted' : ''}`}>{title}</span>
                    <span className="block text-sm text-muted">{state}</span>
                  </span>
                </button>
              </li>
            )
          })}
        </ol>
      </nav>

      <main className="mx-auto max-w-6xl space-y-5 px-6 py-8">
        {s.notice && (
          <Note tone="bad" action={<Button size="sm" onClick={() => set({ notice: null })}>Dismiss</Button>}>
            <span role="alert">{s.notice}</span>
          </Note>
        )}
        {TITLES.map((title, i) => {
          const n = i + 1
          const Body = BODY[i]
          const open = s.active === n
          const available = steps.available[i]
          return (
            <Section key={title} n={n} title={title} open={open}
              badge={(n === 4 || n === 5) && steps.outdated ? 'Out of date' : undefined}
              side={!open && (available || (n === 4 && steps.hasResults) ? (
                <>
                  {(n < 4 ? steps.done[i] : steps.hasResults) && <span className="min-w-0 text-lg">{summary(n, s, plan)}</span>}
                  <Button size="sm" className="ml-auto" icon={<Pencil size={16} />} onClick={() => goTo(n)} aria-label={`${steps.done[i] ? 'Edit' : 'Open'} ${title}`}>
                    {steps.done[i] ? 'Edit' : 'Open'}
                  </Button>
                </>
              ) : !open && n !== 4 && (
                <span className="flex items-center gap-2 text-muted"><Lock size={16} aria-hidden />{lockReason(n, steps.missing)}</span>
              ))}>
              {/* Generate always shows what is missing, even while locked. */}
              {open && (available || n === 4) ? <Body /> : open ? <p className="text-muted">{lockReason(n, steps.missing)}</p> : n === 4 && !available && !steps.hasResults ? <Missing list={steps.missing} /> : null}
            </Section>
          )
        })}
      </main>
      <footer className="mx-auto max-w-6xl px-6 pb-10 text-muted">
        Photos stay on this laptop unless you choose Upload to Google Drive. Your originals are never changed.
      </footer>
    </>
  )
}

export function Missing({ list }: { list: string[] }) {
  return (
    <div className="flex items-start gap-2 text-muted">
      <Lock size={16} aria-hidden className="mt-1.5 shrink-0" />
      <div>
        <p>Before you can generate:</p>
        <ul className="list-disc pl-5">{list.map((m) => <li key={m}>{m}</li>)}</ul>
      </div>
    </div>
  )
}

function Section({ n, title, open, side, badge, children }: { n: number; title: string; open: boolean; side: ReactNode; badge?: string; children: ReactNode }) {
  return (
    <section id={`step-${n}`} aria-labelledby={`title-${n}`} className={`rounded-2xl border px-6 py-5 ${open ? 'border-line bg-white shadow-[0_2px_24px_rgb(90_70_30/0.07)]' : 'border-line bg-transparent'}`}>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <h2 id={`title-${n}`} tabIndex={-1} className={`font-display font-bold ${open ? 'text-4xl' : 'text-2xl'}`}>
          {n}. {title}
        </h2>
        {badge && <span className="rounded-md bg-gold px-2.5 py-0.5 font-semibold text-ink">{badge}</span>}
        {side}
      </div>
      {children && <div className={open ? 'mt-5' : 'mt-3'}>{children}</div>}
    </section>
  )
}
