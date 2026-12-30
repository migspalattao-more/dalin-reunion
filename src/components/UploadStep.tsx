import { memo, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, FolderOpen, ImagePlus, RotateCw, Trash2 } from 'lucide-react'
import { addPhotos, goTo, removePhotos, reorder, rotatePhotos, sortPhotos, togglePicked } from '../actions'
import { filesFromDrop, findDuplicates } from '../lib/intake'
import { moveItem } from '../lib/grouping'
import type { Photo } from '../lib/types'
import { get, set, useStore } from '../store'
import { Button, IconButton, Note, plural, ProgressLine } from './ui'

const ACCEPT = '.jpg,.jpeg,.png,.heic,.heif,.hif'

export function UploadStep() {
  const { photos, order, picked, skipped, manualOrder } = useStore()
  const [over, setOver] = useState(false)
  const [reading, setReading] = useState(false)
  const files = useRef<HTMLInputElement>(null)
  const folder = useRef<HTMLInputElement>(null)
  const list = order.map((id) => photos[id])
  const loading = list.filter((p) => p.status === 'loading').length
  const broken = list.filter((p) => p.status === 'error')
  const duplicates = useMemo(() => findDuplicates(order.map((id) => photos[id])), [order, photos])

  const add = async (source: Promise<File[]> | File[]) => {
    setReading(true)
    try {
      const found = await source
      const work = addPhotos(found)
      setReading(false)
      await work
    } finally {
      setReading(false)
    }
  }

  return (
    <div className="space-y-5">
      <div
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes('Files')) return
          e.preventDefault()
          setOver(true)
        }}
        onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(false)}
        onDrop={(e) => {
          if (!e.dataTransfer.types.includes('Files')) return
          e.preventDefault()
          setOver(false)
          void add(filesFromDrop(e.dataTransfer))
        }}
        className={`flex flex-col items-center gap-4 rounded-xl border-2 border-dashed px-6 text-center transition-colors ${list.length ? 'py-6' : 'py-16'} ${over ? 'border-blue bg-blue-soft' : 'border-[#b9ac94] bg-paper'}`}>
        <p className="font-display text-3xl font-semibold">{over ? 'Drop to add them' : list.length ? 'Drag in more photos' : 'Drag your photos or a folder here'}</p>
        <div className="flex flex-wrap justify-center gap-3">
          <Button variant={list.length ? 'secondary' : 'primary'} size={list.length ? 'md' : 'lg'} icon={<ImagePlus />} onClick={() => files.current?.click()}>Choose Photos</Button>
          <Button size={list.length ? 'md' : 'lg'} icon={<FolderOpen />} onClick={() => folder.current?.click()}>Choose Folder</Button>
        </div>
        <p className="text-muted">JPG, PNG and HEIF photos. RAW files and videos are skipped.</p>
        <input ref={files} type="file" multiple accept={ACCEPT} className="sr-only" tabIndex={-1} aria-label="Choose photos"
          onChange={(e) => { void add([...(e.target.files ?? [])]); e.target.value = '' }} />
        <input ref={folder} type="file" multiple className="sr-only" tabIndex={-1} aria-label="Choose folder" {...{ webkitdirectory: '' }}
          onChange={(e) => { void add([...(e.target.files ?? [])]); e.target.value = '' }} />
      </div>

      {reading && <p role="status">Finding your photos…</p>}
      {loading > 0 && <ProgressLine done={list.length - loading} total={list.length} label={`Loading photos, ${list.length - loading} of ${list.length}`} />}

      {skipped.length > 0 && (
        <Note tone="info" action={<Button size="sm" onClick={() => set({ skipped: [] })}>Clear list</Button>}>
          <details>
            <summary className="cursor-pointer font-semibold">{plural(skipped.length, 'file')} skipped</summary>
            <ul className="mt-2 max-h-48 overflow-auto">{skipped.map((f, i) => <li key={i}>{f.name}: {f.reason}</li>)}</ul>
          </details>
        </Note>
      )}
      {broken.length > 0 && (
        <Note tone="bad" action={<Button size="sm" onClick={() => removePhotos(broken.map((p) => p.id))}>Remove</Button>}>
          <strong>{plural(broken.length, 'photo')} could not be opened and will not be used.</strong>
          <ul>{broken.map((p) => <li key={p.id}>{p.name}: {p.error}</li>)}</ul>
        </Note>
      )}
      {duplicates.size > 0 && (
        <Note tone="warn" action={<Button size="sm" onClick={() => removePhotos([...duplicates.keys()])}>Remove duplicates</Button>}>
          <strong>{plural(duplicates.size, 'likely duplicate')}.</strong> They are marked below and will be used unless you remove them.
        </Note>
      )}

      {list.length > 0 && (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <strong className="text-xl">{plural(list.length, 'photo')}</strong>
            <Button size="sm" onClick={() => set({ picked: picked.length === order.length ? [] : [...order] })}>
              {picked.length === order.length ? 'Clear selection' : 'Select all'}
            </Button>
            {picked.length > 0 && (
              <>
                <span>{picked.length} selected</span>
                <Button size="sm" icon={<RotateCw size={16} />} onClick={() => rotatePhotos(picked)}>Rotate</Button>
                <Button size="sm" icon={<Trash2 size={16} />} onClick={() => removePhotos(picked)}>Remove</Button>
              </>
            )}
            {manualOrder && <Button size="sm" variant="quiet" onClick={sortPhotos}>Sort by time taken</Button>}
            <span className="ml-auto text-muted">Drag photos to change the order</span>
          </div>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(168px,1fr))] gap-3">
            {list.map((p, i) => (
              <PhotoCard key={p.id} photo={p} index={i} last={i === list.length - 1} picked={picked.includes(p.id)} duplicateOf={duplicates.has(p.id) ? photos[duplicates.get(p.id)!]?.name : undefined} />
            ))}
          </ul>
          <div className="sticky bottom-0 z-20 -mx-6 -mb-5 flex justify-end rounded-b-2xl border-t border-line bg-white px-6 py-3">
            <Button variant="primary" size="lg" disabled={loading > 0 || broken.length === list.length} onClick={() => goTo(2)}>
              Continue to Select Layout
            </Button>
          </div>
        </>
      )}
    </div>
  )
}

export function Thumb({ photo, className = '' }: { photo: Photo; className?: string }) {
  return photo.thumbUrl ? (
    <img src={photo.thumbUrl} alt={photo.name} draggable={false} className={`size-full object-contain ${className}`} style={{ rotate: `${photo.rotation}deg` }} />
  ) : (
    <span className="grid size-full place-items-center text-sm text-muted">{photo.status === 'error' ? 'Could not open' : 'Loading…'}</span>
  )
}

const DRAG = 'application/x-photo'

const PhotoCard = memo(function PhotoCard({ photo, index, last, picked, duplicateOf }: { photo: Photo; index: number; last: boolean; picked: boolean; duplicateOf?: string }) {
  const [over, setOver] = useState(false)
  const move = (to: number) => reorder(moveItem(get().order, index, to))
  return (
    <li draggable
      onDragStart={(e) => { e.dataTransfer.setData(DRAG, photo.id); e.dataTransfer.effectAllowed = 'move' }}
      onDragOver={(e) => { if (e.dataTransfer.types.includes(DRAG)) { e.preventDefault(); setOver(true) } }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false)
        const from = get().order.indexOf(e.dataTransfer.getData(DRAG))
        if (from < 0) return
        e.preventDefault()
        reorder(moveItem(get().order, from, index))
      }}
      className={`group relative rounded-lg border-2 bg-white p-1.5 [contain-intrinsic-size:auto_210px] [content-visibility:auto] ${over ? 'border-blue bg-blue-soft' : picked ? 'border-blue' : photo.status === 'error' ? 'border-red' : 'border-line'}`}>
      <div className="aspect-square overflow-hidden rounded bg-sand"><Thumb photo={photo} /></div>
      <label className="absolute top-2.5 left-2.5 grid size-8 cursor-pointer place-items-center rounded-md bg-white">
        <input type="checkbox" className="size-5 accent-blue" checked={picked} onChange={() => togglePicked(photo.id)} aria-label={`Select ${photo.name}`} />
      </label>
      {duplicateOf && <span title={`Looks the same as ${duplicateOf}`} className="absolute top-3 right-3 rounded bg-gold px-1.5 text-sm font-semibold">Duplicate?</span>}
      <div className="absolute inset-x-1.5 bottom-9 flex justify-center gap-1 rounded-b bg-white/90 p-1 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100">
        <IconButton label={`Move ${photo.name} earlier`} disabled={index === 0} onClick={() => move(index - 1)}><ArrowLeft size={17} /></IconButton>
        <IconButton label={`Rotate ${photo.name}`} onClick={() => rotatePhotos([photo.id])}><RotateCw size={17} /></IconButton>
        <IconButton label={`Remove ${photo.name}`} onClick={() => removePhotos([photo.id])}><Trash2 size={17} /></IconButton>
        <IconButton label={`Move ${photo.name} later`} disabled={last} onClick={() => move(index + 1)}><ArrowRight size={17} /></IconButton>
      </div>
      <p className="truncate px-1 pt-1.5 text-sm" title={photo.name}>{index + 1}. {photo.name}</p>
    </li>
  )
})
