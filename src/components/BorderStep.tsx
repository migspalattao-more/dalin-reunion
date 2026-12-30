import { useEffect, useRef, useState } from 'react'
import { Download, Move, Upload } from 'lucide-react'
import { getProxy, goTo, saveBlob, setBorder, uploadBorder, type Proxy } from '../actions'
import { getAsset, issuesFor, toPng, type BorderAsset } from '../lib/borderStore'
import { BUILTINS, drawTemplate } from '../lib/builtinBorders'
import { CENTER } from '../lib/cover'
import { event } from '../lib/event'
import { FORMATS } from '../lib/formats'
import { renderNow } from '../lib/render'
import type { BorderRef, FormatId } from '../lib/types'
import type { PlannedDesign } from '../lib/grouping'
import { borderReady, neededFormats, usePlan, useStore } from '../store'
import { BorderEditor } from './BorderEditor'
import { Button, Choice, Note, plural } from './ui'

export function useAsset(ref: BorderRef | undefined, formatId: FormatId): BorderAsset | null {
  const customs = useStore((s) => s.customs)
  const [asset, setAsset] = useState<BorderAsset | null>(null)
  useEffect(() => {
    let live = true
    setAsset(null)
    if (ref && (ref.type === 'builtin' || customs[ref.id]))
      getAsset(ref, formatId, customs).then((a) => live && setAsset(a), () => undefined)
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(ref), formatId, customs])
  return asset
}

function BorderThumb({ asset, formatId }: { asset: BorderAsset | null; formatId: FormatId }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const f = FORMATS[formatId]
  const scale = 420 / Math.max(f.w, f.h)
  useEffect(() => {
    const c = ref.current?.getContext('2d')
    if (!c || !asset) return
    c.fillStyle = '#cfd6de'
    c.fillRect(0, 0, f.w, f.h)
    c.imageSmoothingQuality = 'high'
    c.drawImage(asset.bitmap, 0, 0, f.w * scale, f.h * scale)
  }, [asset, f, scale])
  return <canvas ref={ref} width={Math.round(f.w * scale)} height={Math.round(f.h * scale)} className="max-h-44 max-w-full shadow-md" aria-hidden />
}

function BuiltinCard({ design, formatId, current }: { design: (typeof BUILTINS)[number]; formatId: FormatId; current: string | null }) {
  const asset = useAsset({ type: 'builtin', design: design.id }, formatId)
  return (
    <Choice name={`border-${formatId}`} value={design.id} current={current} onChange={(v) => setBorder(formatId, { type: 'builtin', design: v })} className="p-3">
      <span className="flex h-46 items-center justify-center"><BorderThumb asset={asset} formatId={formatId} /></span>
      <span className="mt-2 block text-center font-semibold">{design.name}</span>
    </Choice>
  )
}

export function BorderStep() {
  const s = useStore()
  const plan = usePlan()
  const formats = neededFormats(plan)
  const ready = formats.every((f) => borderReady(s, f))
  return (
    <div className="space-y-8">
      {formats.length > 1 && <Note>This batch needs {formats.length} borders, one for each print shape.</Note>}
      {formats.map((f) => (
        <FormatBorders key={f} formatId={f} designs={plan.designs.filter((d) => d.formatId === f)} others={formats.filter((o) => o !== f)} />
      ))}
      <div className="flex justify-end">
        <Button variant="primary" size="lg" disabled={!ready} onClick={() => goTo(4)}>Continue to Generate Photos</Button>
      </div>
    </div>
  )
}

function FormatBorders({ formatId, designs, others }: { formatId: FormatId; designs: PlannedDesign[]; others: FormatId[] }) {
  const { borders, customs } = useStore()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const f = FORMATS[formatId]
  const ref = borders[formatId]
  const custom = Object.values(customs).find((c) => c.formatId === formatId)
  const customAsset = useAsset(custom && { type: 'custom', id: custom.id }, formatId)
  const using = ref?.type === 'custom' ? 'custom' : (ref?.design ?? null)
  const issues = using === 'custom' && custom ? issuesFor(custom) : []
  const matching = others.map((o) => borders[o]).find((r) => r?.type === 'builtin')

  const pick = async (file?: File) => {
    if (!file) return
    setError('')
    setBusy(true)
    try {
      await uploadBorder(formatId, file)
    } catch (e) {
      setError((e as Error).message)
    }
    setBusy(false)
  }

  return (
    <div className="grid gap-6 border-t border-line pt-6 first:border-0 first:pt-0 lg:grid-cols-[1fr_300px]"
      onDragOver={(e) => e.dataTransfer.types.includes('Files') && e.preventDefault()}
      onDrop={(e) => { if (e.dataTransfer.files.length) { e.preventDefault(); void pick(e.dataTransfer.files[0]) } }}>
      <div className="min-w-0 space-y-4">
        <h3 className="text-xl font-semibold">{f.label} <span className="font-normal text-muted">for {plural(designs.length, 'design')}</span></h3>
        {!ref && matching?.type === 'builtin' && (
          <Button variant="primary" onClick={() => setBorder(formatId, matching)}>
            Use the matching {BUILTINS.find((b) => b.id === matching.design)?.name} border
          </Button>
        )}
        <fieldset className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-3">
          <legend className="sr-only">Border for {f.label}</legend>
          {BUILTINS.map((b) => <BuiltinCard key={b.id} design={b} formatId={formatId} current={using} />)}
          {custom && (
            <Choice name={`border-${formatId}`} value="custom" current={using} onChange={() => setBorder(formatId, { type: 'custom', id: custom.id })} className="p-3">
              <span className="flex h-46 items-center justify-center"><BorderThumb asset={customAsset} formatId={formatId} /></span>
              <span className="mt-2 block truncate text-center font-semibold" title={custom.name}>{custom.name}</span>
            </Choice>
          )}
        </fieldset>
        <div className="flex flex-wrap gap-3">
          <Button icon={<Upload size={18} />} disabled={busy} onClick={() => input.current?.click()}>{custom ? 'Upload a different PNG' : 'Upload your own PNG'}</Button>
          {using === 'custom' && custom && <Button icon={<Move size={18} />} onClick={() => setEditing(true)}>Adjust photo areas</Button>}
          <Button variant="quiet" icon={<Download size={18} />}
            onClick={async () => saveBlob(await toPng(drawTemplate(formatId)), `${event.prefix}-blank-${formatId}-${f.w}x${f.h}.png`)}>
            Blank template ({f.w}×{f.h})
          </Button>
          <input ref={input} type="file" accept=".png,image/png" className="sr-only" tabIndex={-1} aria-label={`Upload a border for ${f.label}`}
            onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = '' }} />
        </div>
        {error && <Note tone="bad"><span role="alert">{error}</span></Note>}
        {issues.map((i) => <Note key={i.kind} tone={i.kind === 'opaque' || i.kind === 'count' ? 'bad' : 'warn'}>{i.text}</Note>)}
        {using === 'custom' && custom && borderReady({ borders, customs }, formatId) && (
          <Note tone="good">{plural(custom.openings.length, 'photo area')} found.</Note>
        )}
      </div>
      <LiveSample formatId={formatId} refTo={ref} design={designs[0]} />
      {editing && custom && <BorderEditor border={custom} onClose={() => setEditing(false)} />}
    </div>
  )
}

function LiveSample({ formatId, refTo, design }: { formatId: FormatId; refTo?: BorderRef; design: PlannedDesign }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const asset = useAsset(refTo, formatId)
  const photos = useStore((s) => s.photos)
  const [loaded, setLoaded] = useState<(Proxy | undefined)[]>([])
  const f = FORMATS[formatId]
  const ids = design.photoIds.join()

  useEffect(() => {
    let live = true
    setLoaded([])
    void Promise.all(ids.split(',').map((id) => getProxy(id).catch(() => undefined))).then((p) => live && setLoaded(p))
    return () => {
      live = false
    }
  }, [ids])

  useEffect(() => {
    const c = canvas.current?.getContext('2d', { willReadFrequently: true })
    if (!c || !asset) return
    const slots = asset.openings.slice(0, design.photoIds.length).map((opening, i) => ({ opening, rotation: photos[design.photoIds[i]].rotation, crop: CENTER }))
    renderNow(c, { w: f.w, h: f.h, look: 'original', slots }, loaded, asset.bitmap)
  }, [asset, loaded, photos, design, f])

  return (
    <figure className="flex flex-col items-center">
      {asset ? (
        <canvas ref={canvas} width={f.w} height={f.h} role="img" aria-label="Live sample with your first photos" className="max-h-105 max-w-full bg-sand shadow-lg" />
      ) : (
        <div className="grid h-60 w-full place-items-center rounded-lg bg-sand px-6 text-center text-muted">{refTo ? 'Loading sample…' : 'Choose a border to see a sample'}</div>
      )}
      <figcaption className="mt-3 text-muted">{asset && !loaded.length ? 'Adding your photos…' : 'Sample with your first photos'}</figcaption>
    </figure>
  )
}
