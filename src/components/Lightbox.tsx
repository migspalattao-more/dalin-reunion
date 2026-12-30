import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { ArrowLeftRight, ChevronLeft, ChevronRight, Crop as CropIcon, Download, Eye, EyeOff, RotateCcw } from 'lucide-react'
import { applyEdit, downloadOne, getProxy, jobFor, toggleExcluded, type Proxy } from '../actions'
import { assetByKey, type BorderAsset } from '../lib/borderStore'
import { CENTER, dragCrop, MAX_ZOOM, turnedSize } from '../lib/cover'
import { FORMATS } from '../lib/formats'
import { renderNow } from '../lib/render'
import type { Design, RenderJob } from '../lib/types'
import { isBusy, useStore } from '../store'
import { Thumb } from './UploadStep'
import { Button, Modal } from './ui'

export function Lightbox({ id, onMove, onClose }: { id: string; onMove: (id: string) => void; onClose: () => void }) {
  const s = useStore()
  const [editing, setEditing] = useState(false)
  const at = s.designs.findIndex((d) => d.id === id)
  const d = s.designs[at]
  const [url, setUrl] = useState<string>()
  const blob = d?.blob

  useEffect(() => {
    if (!blob) return setUrl(undefined)
    const u = URL.createObjectURL(blob)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [blob])

  if (!d) return null
  const step = (by: number) => {
    const next = s.designs[at + by]
    if (next) onMove(next.id)
  }
  const f = FORMATS[d.formatId]
  return (
    <Modal title={`Design ${d.number} of ${s.designs.length}${d.excluded ? ' (excluded)' : ''}`} onClose={onClose} wide>
      {editing ? (
        <Adjust key={d.id} design={d} onDone={() => setEditing(false)} />
      ) : (
        <div onKeyDown={(e) => { if (e.key === 'ArrowLeft') step(-1); if (e.key === 'ArrowRight') step(1) }}>
          <div className="flex items-center justify-between gap-4">
            <Button className="size-14! p-0!" aria-label="Previous design" disabled={at === 0} onClick={() => step(-1)}><ChevronLeft size={30} /></Button>
            <div className="grid h-[70vh] min-w-0 flex-1 place-items-center">
              {url ?? d.previewUrl ? (
                <img src={url ?? d.previewUrl} alt={`Design ${d.number}`} className={`max-h-[70vh] max-w-full object-contain shadow-xl ${d.excluded ? 'opacity-40' : ''}`} style={{ aspectRatio: `${f.w} / ${f.h}` }} />
              ) : (
                <p>{d.status === 'failed' ? `This design failed. ${d.error}` : 'Making this design…'}</p>
              )}
            </div>
            <Button autoFocus className="size-14! p-0!" aria-label="Next design" disabled={at === s.designs.length - 1} onClick={() => step(1)}><ChevronRight size={30} /></Button>
          </div>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <Button icon={<CropIcon size={18} />} disabled={isBusy(s)} onClick={() => setEditing(true)}>Move, zoom or swap photos</Button>
            <Button icon={d.excluded ? <Eye size={18} /> : <EyeOff size={18} />} onClick={() => toggleExcluded(d.id)}>{d.excluded ? 'Include this design' : 'Exclude this design'}</Button>
            <Button variant="primary" icon={<Download size={18} />} disabled={d.status !== 'done' || d.excluded} onClick={() => void downloadOne(d)}>Download</Button>
          </div>
        </div>
      )}
    </Modal>
  )
}

type Exchange = { designId: string; slot: number; photoId: string }

function Adjust({ design, onDone }: { design: Design; onDone: () => void }) {
  const { photos, designs, order } = useStore()
  const f = FORMATS[design.formatId]
  const canvas = useRef<HTMLCanvasElement>(null)
  const [photoIds, setPhotoIds] = useState(design.photoIds)
  const [crops, setCrops] = useState(design.crops)
  const [exchanges, setExchanges] = useState<Exchange[]>([])
  const [slot, setSlot] = useState(0)
  const [swapping, setSwapping] = useState(false)
  const [loaded, setLoaded] = useState<Record<string, Proxy>>({})
  const [asset, setAsset] = useState<BorderAsset | null>(null)
  const [base, setBase] = useState<RenderJob | null>(null)
  const rotations = photoIds.map((p, i) => (p === design.photoIds[i] ? design.rotations[i] : photos[p].rotation))

  useEffect(() => {
    void assetByKey(design.borderKey).then(setAsset)
    void jobFor(design).then(setBase)
  }, [design])
  useEffect(() => {
    let live = true
    for (const id of photoIds) getProxy(id).then((p) => live && setLoaded((l) => ({ ...l, [id]: p })), () => undefined)
    return () => {
      live = false
    }
  }, [photoIds])

  // The same drawing code and pixel size as the exported file.
  useEffect(() => {
    const c = canvas.current?.getContext('2d', { willReadFrequently: true })
    if (!c || !base || !asset) return
    const frame = requestAnimationFrame(() =>
      renderNow(c, { ...base, slots: base.slots.map((x, i) => ({ opening: x.opening, crop: crops[i], rotation: rotations[i] })) }, photoIds.map((id) => loaded[id]), asset.bitmap))
    return () => cancelAnimationFrame(frame)
  })

  const setCrop = (i: number, crop: typeof CENTER) => setCrops((c) => c.map((x, k) => (k === i ? crop : x)))
  const shift = (i: number, dx: number, dy: number, from = crops[i]) => {
    const p = loaded[photoIds[i]]
    if (!p || !base) return
    const size = turnedSize(p.width, p.height, rotations[i])
    setCrop(i, dragCrop(size.w, size.h, base.slots[i].opening, from, dx, dy))
  }
  const down = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!base) return
    const rect = e.currentTarget.getBoundingClientRect()
    const k = f.w / rect.width
    const x = (e.clientX - rect.left) * k
    const y = (e.clientY - rect.top) * k
    const hit = base.slots.findIndex(({ opening: o }) => x >= o.x && x <= o.x + o.w && y >= o.y && y <= o.y + o.h)
    if (hit < 0) return
    setSlot(hit)
    const from = crops[hit]
    const move = (m: globalThis.PointerEvent) => shift(hit, (m.clientX - e.clientX) * k, (m.clientY - e.clientY) * k, from)
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  const keys = (e: KeyboardEvent) => {
    const d = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] }[e.key]
    if (!d) return
    e.preventDefault()
    shift(slot, d[0], d[1])
  }

  const swapWith = (photoId: string) => {
    const old = photoIds[slot]
    setSwapping(false)
    if (photoId === old) return
    const here = photoIds.indexOf(photoId)
    if (here >= 0) {
      setPhotoIds(photoIds.map((p, i) => (i === slot ? photoId : i === here ? old : p)))
    } else {
      setPhotoIds(photoIds.map((p, i) => (i === slot ? photoId : p)))
      // Give the old photo to the design this one came from, so no photo disappears.
      const pending = exchanges.find((x) => x.photoId === photoId)
      if (pending) setExchanges(exchanges.map((x) => (x === pending ? { ...x, photoId: old } : x)))
      else {
        const taken = (id: string, n: number) => exchanges.some((x) => x.designId === id && x.slot === n)
        const from = designs.find((d) => d.id !== design.id && d.photoIds.some((p, n) => p === photoId && !taken(d.id, n)))
        const stillHere = photoIds.filter((p) => p === old).length > 1
        if (from && !stillHere) setExchanges([...exchanges, { designId: from.id, slot: from.photoIds.findIndex((p, n) => p === photoId && !taken(from.id, n)), photoId: old }])
      }
    }
    setCrops(crops.map((c, i) => (i === slot || i === here ? CENTER : c)))
  }

  const others = [...new Set(exchanges.map((x) => designs.find((d) => d.id === x.designId)!.number))]
  const o = base?.slots[slot]?.opening
  return (
    <div className="flex flex-wrap items-start gap-8">
      <div className="relative shrink-0" style={{ height: '70vh', aspectRatio: `${f.w} / ${f.h}`, maxWidth: '100%' }}>
        <canvas ref={canvas} width={f.w} height={f.h} tabIndex={0} role="application" onPointerDown={down} onKeyDown={keys}
          aria-label={`Photo ${slot + 1}. Use the arrow keys to move it.`} className="size-full cursor-grab touch-none shadow-xl active:cursor-grabbing" />
        {o && photoIds.length > 1 && (
          <span aria-hidden className="pointer-events-none absolute border-4 border-blue"
            style={{ left: `${(o.x / f.w) * 100}%`, top: `${(o.y / f.h) * 100}%`, width: `${(o.w / f.w) * 100}%`, height: `${(o.h / f.h) * 100}%` }} />
        )}
      </div>
      <div className="min-w-72 flex-1 space-y-5">
        {photoIds.length > 1 && (
          <div className="flex gap-2">
            {photoIds.map((id, i) => (
              <button key={i} type="button" aria-pressed={slot === i} aria-label={`Adjust photo ${i + 1}`} onClick={() => setSlot(i)}
                className={`size-20 overflow-hidden rounded-lg border-3 bg-sand ${slot === i ? 'border-blue' : 'border-line'}`}><Thumb photo={photos[id]} /></button>
            ))}
          </div>
        )}
        {swapping ? (
          <div>
            <p className="mb-2 font-semibold">Choose the photo to put here</p>
            <ul className="grid max-h-[46vh] grid-cols-[repeat(auto-fill,minmax(92px,1fr))] gap-2 overflow-auto p-1">
              {order.filter((id) => photos[id].status === 'ready').map((id) => (
                <li key={id}>
                  <button type="button" onClick={() => swapWith(id)} title={photos[id].name}
                    className={`aspect-square w-full overflow-hidden rounded border-2 bg-sand hover:border-blue ${photoIds.includes(id) ? 'border-blue' : 'border-line'}`}><Thumb photo={photos[id]} /></button>
                </li>
              ))}
            </ul>
            <Button size="sm" className="mt-3" onClick={() => setSwapping(false)}>Back</Button>
          </div>
        ) : (
          <>
            <p>Drag the photo to move it.</p>
            <label className="block font-semibold">
              Zoom
              <input type="range" min={1} max={MAX_ZOOM} step={0.02} value={crops[slot].zoom} onChange={(e) => setCrop(slot, { ...crops[slot], zoom: +e.target.value })} className="mt-1 block h-8 w-full accent-blue" />
            </label>
            <div className="flex flex-wrap gap-3">
              <Button icon={<RotateCcw size={18} />} onClick={() => setCrop(slot, CENTER)}>Reset</Button>
              <Button icon={<ArrowLeftRight size={18} />} onClick={() => setSwapping(true)}>Swap photo</Button>
            </div>
          </>
        )}
        {others.length > 0 && <p className="rounded-lg bg-blue-soft px-4 py-3">Design {others.join(' and ')} will get the photo you replaced, and will be remade too.</p>}
        <div className="flex flex-wrap gap-3 border-t border-line pt-5">
          <Button variant="primary" size="lg" onClick={() => { void applyEdit(design.id, { photoIds, crops }, exchanges); onDone() }}>Save changes</Button>
          <Button size="lg" onClick={onDone}>Cancel</Button>
        </div>
      </div>
    </div>
  )
}
