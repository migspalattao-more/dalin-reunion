import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { Plus, RotateCcw, Trash2 } from 'lucide-react'
import { saveOpenings } from '../actions'
import type { CustomBorder } from '../lib/borderStore'
import { readingOrder } from '../lib/borderDetect'
import { FORMATS } from '../lib/formats'
import type { Rect } from '../lib/types'
import { Button, Modal } from './ui'

const MIN = 60

export function BorderEditor({ border, onClose }: { border: CustomBorder; onClose: () => void }) {
  const f = FORMATS[border.formatId]
  const need = f.openings.length
  const [areas, setAreas] = useState<Rect[]>(border.openings)
  const [active, setActive] = useState(0)
  const [url, setUrl] = useState('')
  const [saving, setSaving] = useState(false)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const u = URL.createObjectURL(border.source)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [border])

  const fit = (r: Rect): Rect => {
    const w = Math.min(f.w, Math.max(MIN, Math.round(r.w)))
    const h = Math.min(f.h, Math.max(MIN, Math.round(r.h)))
    return { w, h, x: Math.round(Math.min(f.w - w, Math.max(0, r.x))), y: Math.round(Math.min(f.h - h, Math.max(0, r.y))) }
  }
  const change = (i: number, r: Rect) => setAreas((a) => a.map((o, k) => (k === i ? fit(r) : o)))

  const drag = (e: PointerEvent, i: number, resize: boolean) => {
    e.preventDefault()
    e.stopPropagation()
    setActive(i)
    const start = areas[i]
    const k = f.w / box.current!.clientWidth
    const move = (m: globalThis.PointerEvent) => {
      const dx = (m.clientX - e.clientX) * k
      const dy = (m.clientY - e.clientY) * k
      change(i, resize ? { ...start, w: Math.min(start.w + dx, f.w - start.x), h: Math.min(start.h + dy, f.h - start.y) } : { ...start, x: start.x + dx, y: start.y + dy })
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  const keys = (e: KeyboardEvent, i: number) => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
    if (!d) return
    e.preventDefault()
    const [dx, dy] = d.map((v) => v * 10)
    const r = areas[i]
    change(i, e.shiftKey ? { ...r, w: r.w + dx, h: r.h + dy } : { ...r, x: r.x + dx, y: r.y + dy })
  }

  return (
    <Modal title="Adjust photo areas" onClose={onClose} wide>
      <div className="flex flex-wrap items-start gap-8">
        <div ref={box} className="checker relative shrink-0 shadow-lg" style={{ height: 'min(68vh, 900px)', aspectRatio: `${f.w} / ${f.h}`, maxWidth: '100%' }}>
          {url && <img src={url} alt="" draggable={false} className="absolute inset-0 size-full" />}
          {areas.map((r, i) => (
            <div key={i} role="button" tabIndex={0} aria-label={`Photo area ${i + 1}. Arrow keys move it, Shift and arrow keys resize it.`}
              onFocus={() => setActive(i)} onPointerDown={(e) => { (e.currentTarget as HTMLElement).focus(); drag(e, i, false) }} onKeyDown={(e) => keys(e, i)}
              className={`absolute grid cursor-move touch-none place-items-center border-4 bg-blue/35 ${active === i ? 'border-blue' : 'border-white'}`}
              style={{ left: `${(r.x / f.w) * 100}%`, top: `${(r.y / f.h) * 100}%`, width: `${(r.w / f.w) * 100}%`, height: `${(r.h / f.h) * 100}%` }}>
              <span className="grid size-10 place-items-center rounded-full bg-blue text-xl font-bold text-white">{i + 1}</span>
              <span onPointerDown={(e) => drag(e, i, true)} className="absolute -right-2 -bottom-2 size-6 cursor-nwse-resize rounded-full border-3 border-blue bg-white" />
            </div>
          ))}
        </div>
        <div className="min-w-64 flex-1 space-y-4">
          <p>Place one box over each spot where a photo should show. Drag a box to move it. Drag its corner dot to resize it.</p>
          <p className="text-muted">With the keyboard, use the arrow keys to move the selected box and Shift with the arrow keys to resize it.</p>
          <p className={`text-xl font-semibold ${areas.length === need ? 'text-green' : 'text-red'}`} role="status">{areas.length} of {need} photo {need === 1 ? 'area' : 'areas'} placed</p>
          <div className="flex flex-wrap gap-3">
            <Button icon={<Plus size={18} />} disabled={areas.length >= need}
              onClick={() => { setAreas([...areas, f.openings[areas.length]]); setActive(areas.length) }}>Add area</Button>
            <Button icon={<Trash2 size={18} />} disabled={!areas.length} onClick={() => { setAreas(areas.filter((_, i) => i !== active)); setActive(0) }}>Remove area {active + 1}</Button>
            <Button icon={<RotateCcw size={18} />} onClick={() => { setAreas(f.openings); setActive(0) }}>Use standard areas</Button>
          </div>
          <Button variant="primary" size="lg" disabled={areas.length !== need || saving}
            onClick={async () => { setSaving(true); await saveOpenings(border.id, readingOrder(areas)); onClose() }}>
            Save photo areas
          </Button>
        </div>
      </div>
    </Modal>
  )
}
