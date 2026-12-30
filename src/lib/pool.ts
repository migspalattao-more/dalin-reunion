import type { OutputType, RenderJob } from './types'

export interface Tasks {
  thumb: { in: { file: File }; out: { thumb: Blob; width: number; height: number } }
  proxy: { in: { file: File; max: number }; out: { bitmap: ImageBitmap; width: number; height: number } }
  render: {
    in: { job: RenderJob; files: File[]; borderKey: string; border: Blob; type: OutputType }
    out: { blob: Blob; preview: Blob }
  }
}
type Name = keyof Tasks

interface Task {
  name: Name
  payload: unknown
  resolve: (v: never) => void
  reject: (e: Error) => void
}
interface Slot {
  worker: Worker
  task: Task | null
  timer?: ReturnType<typeof setTimeout>
}

const TASK_TIMEOUT = 120_000
const IDLE_SHUTDOWN = 20_000

/** Photos processed at the same time. Kept low because each open 26 MP photo needs about 100 MB. */
export const POOL_SIZE = (() => {
  const nav = globalThis.navigator as (Navigator & { deviceMemory?: number }) | undefined
  const byMemory = (nav?.deviceMemory ?? 8) >= 8 ? 4 : 2
  return Math.max(1, Math.min(byMemory, Math.floor((nav?.hardwareConcurrency ?? 4) / 2)))
})()

const slots: Slot[] = []
const queue: Task[] = []
let idle: ReturnType<typeof setTimeout> | undefined

export function runTask<N extends Name>(name: N, payload: Tasks[N]['in'], urgent = false): Promise<Tasks[N]['out']> {
  return new Promise((resolve, reject) => {
    const task: Task = { name, payload, resolve, reject }
    if (urgent) queue.unshift(task)
    else queue.push(task)
    pump()
  })
}

function pump() {
  clearTimeout(idle)
  while (queue.length) {
    let slot = slots.find((s) => !s.task)
    if (!slot) {
      if (slots.length >= POOL_SIZE) return
      slot = spawn()
    }
    const task = queue.shift()!
    const current = slot
    current.task = task
    current.timer = setTimeout(() => crash(current, 'This photo took too long to open'), TASK_TIMEOUT)
    current.worker.postMessage({ name: task.name, payload: task.payload })
  }
  // Closing idle workers hands their memory back between steps.
  if (slots.every((s) => !s.task)) {
    idle = setTimeout(() => {
      for (const s of slots.splice(0)) s.worker.terminate()
    }, IDLE_SHUTDOWN)
  }
}

function spawn(): Slot {
  const worker = new Worker(new URL('../worker/photo.worker.ts', import.meta.url), { type: 'module' })
  const slot: Slot = { worker, task: null }
  worker.onmessage = ({ data }) => {
    const task = slot.task
    clearTimeout(slot.timer)
    slot.task = null
    if (data.error !== undefined) task?.reject(new Error(data.error))
    else task?.resolve(data.result as never)
    pump()
  }
  worker.onerror = (e) => {
    e.preventDefault()
    crash(slot, 'This photo could not be processed')
  }
  slots.push(slot)
  return slot
}

/** Replaces a stuck or crashed worker so the rest of the batch carries on. */
function crash(slot: Slot, reason: string) {
  clearTimeout(slot.timer)
  slot.worker.terminate()
  slots.splice(slots.indexOf(slot), 1)
  slot.task?.reject(new Error(reason))
  slot.task = null
  pump()
}
