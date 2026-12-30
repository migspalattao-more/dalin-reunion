import { useState } from 'react'
import { goTo, reorder, setLayout, setLeftover, setTripleFormat } from '../actions'
import { FORMATS } from '../lib/formats'
import { chunk, fillGroup, isLandscape, swapItems } from '../lib/grouping'
import type { FormatId, Leftover, TripleFormatId } from '../lib/types'
import { get, readyPhotos, usePlan, useStore } from '../store'
import { Thumb } from './UploadStep'
import { Button, Choice, plural } from './ui'

/** Small drawing of a print, using the same openings as the real one. */
export function FormatIcon({ id, height = 130 }: { id: FormatId; height?: number }) {
  const f = FORMATS[id]
  return (
    <svg viewBox={`-10 -10 ${f.w + 20} ${f.h + 20}`} style={{ height: (height * f.h) / 1800 }} aria-hidden>
      <rect width={f.w} height={f.h} rx="24" fill="#fff" stroke="#8f8675" strokeWidth="14" />
      {f.openings.map((o, i) => <rect key={i} x={o.x} y={o.y} width={o.w} height={o.h} rx="14" fill={['#0b5cad', '#f6b52c', '#128048'][i]} />)}
    </svg>
  )
}

export function LayoutStep() {
  const s = useStore()
  const plan = usePlan()
  const ready = readyPhotos(s)
  const wide = ready.filter(isLandscape).length
  const ok = !!s.layout && !plan.needsChoice && plan.designs.length > 0

  return (
    <div className="space-y-7">
      <fieldset className="grid gap-4 md:grid-cols-2">
        <legend className="sr-only">Layout</legend>
        <Choice name="layout" value="single" current={s.layout} onChange={setLayout} className="p-6">
          <div className="mb-4 flex h-36 items-center justify-center gap-5"><FormatIcon id="single-p" /><FormatIcon id="single-l" /></div>
          <span className="font-display text-3xl font-semibold">Single Photo</span>
          <span className="mt-1 block text-muted">One photo on a 4×6 in print. Portrait or landscape is matched to each photo.</span>
          <span className="mt-2 block font-semibold">{ready.length - wide} portrait, {wide} landscape</span>
        </Choice>
        <Choice name="layout" value="triple" current={s.layout} onChange={setLayout} className="p-6">
          <div className="mb-4 flex h-36 items-center justify-center gap-5"><FormatIcon id="strip" /><FormatIcon id="triple-p" /><FormatIcon id="triple-l" /></div>
          <span className="font-display text-3xl font-semibold">3-Photo Layout</span>
          <span className="mt-1 block text-muted">Three photos together, as a photo strip or a 4×6 in print.</span>
          <span className="mt-2 block font-semibold">
            {plural(Math.floor(ready.length / 3), 'full group')}{ready.length % 3 ? `, ${ready.length % 3} left over` : ''}
          </span>
        </Choice>
      </fieldset>

      {s.layout === 'triple' && (
        <>
          <fieldset>
            <legend className="mb-3 text-xl font-semibold">Print size</legend>
            <div className="grid gap-3 sm:grid-cols-3">
              {([['strip', 'Strip', '2×6 in'], ['triple-p', 'Portrait', '4×6 in'], ['triple-l', 'Landscape', '6×4 in']] as [TripleFormatId, string, string][]).map(([id, name, size]) => (
                <Choice key={id} name="triple" value={id} current={s.tripleFormat} onChange={setTripleFormat} className="p-4">
                  <span className="flex items-center gap-4">
                    <span className="grid h-20 w-20 place-items-center"><FormatIcon id={id} height={78} /></span>
                    <span><span className="block text-lg font-semibold">{name}</span><span className="text-muted">{size}</span></span>
                  </span>
                </Choice>
              ))}
            </div>
          </fieldset>
          {plan.leftovers.length > 0 && <LeftoverQuestion count={plan.leftovers.length} full={ready.length >= 3} />}
          <Groups />
        </>
      )}

      <div className="flex justify-end">
        <Button variant="primary" size="lg" disabled={!ok} onClick={() => goTo(3)}>Continue to Upload Border</Button>
      </div>
    </div>
  )
}

function LeftoverQuestion({ count, full }: { count: number; full: boolean }) {
  const leftover = useStore((s) => s.leftover)
  const it = count === 1 ? 'it' : 'them'
  const options: [Leftover, string, string][] = [
    ['repeat', 'Repeat a photo', `Fill the last group with ${full ? 'the photos just before it' : 'the same photos again'}.`],
    ['single', 'Make Single Photo designs', `Print ${it} as ${count === 1 ? 'a 4×6 design' : 'separate 4×6 designs'}.`],
    ['skip', `Leave ${it} out`, `${count === 1 ? 'It' : 'They'} will be listed as left out.`],
  ]
  return (
    <fieldset className="rounded-xl bg-gold-soft p-5">
      <legend className="float-left mb-3 w-full text-xl font-semibold">
        {count === 1 ? '1 photo is' : `${count} photos are`} left over. What should happen to {it}?
      </legend>
      <div className="clear-both grid gap-3 md:grid-cols-3">
        {options.map(([id, name, text]) => (
          <Choice key={id} name="leftover" value={id} current={leftover} onChange={setLeftover} className="p-4 pr-9">
            <span className="block text-lg font-semibold">{name}</span>
            <span className="text-muted">{text}</span>
          </Choice>
        ))}
      </div>
    </fieldset>
  )
}

const DRAG = 'application/x-group-photo'

function Groups() {
  const s = useStore()
  const plan = usePlan()
  const [held, setHeld] = useState<string | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const ids = readyPhotos(s).map((p) => p.id)
  const groups = chunk(ids, 3)
  const swap = (a: string, b: string) => {
    if (a !== b) {
      const { order } = get()
      reorder(swapItems(order, order.indexOf(a), order.indexOf(b)))
    }
    setHeld(null)
    setOver(null)
  }
  return (
    <div>
      <h3 className="text-xl font-semibold">Groups</h3>
      <p className="mb-3 text-muted" role="status">
        {held ? `Now choose the photo to swap with ${s.photos[held].name}.` : 'Drag a photo onto another to swap them, or click one and then the other.'}
      </p>
      <ol className="grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-3">
        {groups.map((group, g) => {
          const short = group.length < 3
          const added = short && s.leftover === 'repeat' ? fillGroup(group, ids.slice(0, g * 3)).slice(group.length) : []
          return (
            <li key={g} className={`rounded-lg border p-3 [contain-intrinsic-size:auto_140px] [content-visibility:auto] ${short ? 'border-gold bg-gold-soft' : 'border-line bg-paper'}`}>
              <p className="mb-2 font-semibold">
                {short ? `Left over${plan.needsChoice ? '' : s.leftover === 'skip' ? ': left out' : s.leftover === 'single' ? ': Single Photo' : ': repeated to fill'}` : `Group ${g + 1}`}
              </p>
              <div className="grid grid-cols-3 gap-2">
                {group.map((id) => (
                  <button key={id} type="button" draggable aria-pressed={held === id}
                    onClick={() => (held ? swap(held, id) : setHeld(id))}
                    onDragStart={(e) => e.dataTransfer.setData(DRAG, id)}
                    onDragOver={(e) => { if (e.dataTransfer.types.includes(DRAG)) { e.preventDefault(); setOver(id) } }}
                    onDragLeave={() => setOver(null)}
                    onDrop={(e) => { e.preventDefault(); const from = e.dataTransfer.getData(DRAG); if (from) swap(from, id) }}
                    className={`aspect-square overflow-hidden rounded border-2 bg-sand ${held === id || over === id ? 'border-blue ring-2 ring-blue' : 'border-transparent hover:border-[#8f8675]'}`}>
                    <Thumb photo={s.photos[id]} />
                  </button>
                ))}
                {added.map((id, i) => (
                  <span key={i} className="relative aspect-square overflow-hidden rounded bg-sand opacity-70">
                    <Thumb photo={s.photos[id]} />
                    <span className="absolute inset-x-0 bottom-0 bg-ink text-center text-sm text-white">Repeat</span>
                  </span>
                ))}
              </div>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
