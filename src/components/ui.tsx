import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react'

const VARIANT = {
  primary: 'bg-blue text-white hover:bg-blue-deep disabled:bg-[#dcd6ca] disabled:text-[#5c5a55]',
  secondary: 'bg-white text-ink border border-[#8f8675] hover:border-blue hover:text-blue disabled:text-[#6f6b63] disabled:border-line',
  quiet: 'text-blue hover:bg-blue-soft disabled:text-[#6f6b63]',
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof VARIANT
  size?: 'md' | 'lg' | 'sm'
  icon?: ReactNode
}

export const buttonClass = (variant: keyof typeof VARIANT = 'secondary', size: 'md' | 'lg' | 'sm' = 'md') =>
  `inline-flex items-center justify-center gap-2 rounded-lg font-semibold transition-colors disabled:cursor-not-allowed ${VARIANT[variant]} ${
    size === 'lg' ? 'min-h-14 px-7 text-xl' : size === 'sm' ? 'min-h-9 px-3 text-base' : 'min-h-11 px-4 text-base'
  }`

export function Button({ variant = 'secondary', size = 'md', icon, children, className = '', ...rest }: ButtonProps) {
  return (
    <button type="button" {...rest} className={`${buttonClass(variant, size)} ${className}`}>
      {icon}
      {children}
    </button>
  )
}

export function IconButton({ label, children, className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button type="button" aria-label={label} title={label} {...rest}
      className={`grid size-9 place-items-center rounded-md bg-white text-ink hover:bg-blue-soft hover:text-blue disabled:opacity-40 ${className}`}>
      {children}
    </button>
  )
}

const TONE = {
  info: ['bg-blue-soft', <Info key="i" className="text-blue" />],
  warn: ['bg-gold-soft', <AlertTriangle key="w" className="text-[#8a5a00]" />],
  bad: ['bg-red-soft', <AlertTriangle key="b" className="text-red" />],
  good: ['bg-green-soft', <CheckCircle2 key="g" className="text-green" />],
} as const

export function Note({ tone = 'info', children, action }: { tone?: keyof typeof TONE; children: ReactNode; action?: ReactNode }) {
  const [bg, icon] = TONE[tone]
  return (
    <div className={`flex items-start gap-3 rounded-lg px-4 py-3 ${bg}`}>
      <span className="mt-0.5 shrink-0">{icon}</span>
      <div className="min-w-0 flex-1">{children}</div>
      {action}
    </div>
  )
}

export function ProgressLine({ done, total, label }: { done: number; total: number; label: string }) {
  const pct = total ? Math.round((done / total) * 100) : 0
  return (
    <div>
      <div className="mb-2 flex justify-between font-semibold">
        <span role="status">{label}</span>
        <span>{pct}%</span>
      </div>
      <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} className="h-4 overflow-hidden rounded-full bg-sand">
        <div className="h-full rounded-full bg-blue transition-[width]" style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}

export function Modal({ title, onClose, children, wide = false }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    if (!el.open) el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog ref={ref} aria-label={title}
      onCancel={(e) => {
        if (e.target !== ref.current) return
        e.preventDefault()
        onClose()
      }}
      className={`m-auto max-h-[96vh] rounded-2xl bg-paper p-0 text-ink ${wide ? 'w-[min(96vw,1400px)]' : 'w-[min(94vw,560px)]'}`}>
      <div className="flex items-center justify-between gap-4 border-b border-line px-6 py-3">
        <h3 className="font-display text-2xl font-semibold">{title}</h3>
        <IconButton label="Close" onClick={onClose} className="bg-transparent"><X /></IconButton>
      </div>
      <div className="p-6">{children}</div>
    </dialog>
  )
}

export function Confirm({ title, children, confirm, onConfirm, onClose, danger = false }: {
  title: string; children: ReactNode; confirm: string; onConfirm: () => void; onClose: () => void; danger?: boolean
}) {
  return (
    <Modal title={title} onClose={onClose}>
      <div className="space-y-3">{children}</div>
      <div className="mt-6 flex flex-wrap justify-end gap-3">
        <Button onClick={onClose} autoFocus>Cancel</Button>
        <Button variant="primary" className={danger ? 'bg-red! hover:bg-[#8d1a23]!' : ''} onClick={() => { onClose(); onConfirm() }}>{confirm}</Button>
      </div>
    </Modal>
  )
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`

/** Radio cards that work with the arrow keys, because they are real radio inputs. */
export function Choice<T extends string>({ name, value, current, onChange, children, className = '', disabled }: {
  name: string; value: T; current: T | null; onChange: (v: T) => void; children: ReactNode; className?: string; disabled?: boolean
}) {
  return (
    <label className={`relative block cursor-pointer rounded-xl border-2 transition-colors has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-blue ${
      current === value ? 'border-blue bg-blue-soft' : 'border-line bg-white hover:border-[#8f8675]'} ${disabled ? 'pointer-events-none opacity-60' : ''} ${className}`}>
      <input type="radio" name={name} value={value} className="sr-only" disabled={disabled} checked={current === value} onChange={() => onChange(value)} />
      {current === value && <CheckCircle2 aria-hidden className="absolute top-2 right-2 z-10 rounded-full bg-white text-blue" />}
      {children}
    </label>
  )
}
