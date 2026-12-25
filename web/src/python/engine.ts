import type { Reply, Request, RunResult, TickResult, Verdict } from './types'

/** Thrown when a program does not finish in time. */
export class TooSlowError extends Error {}
/** Thrown to callers whose work was dropped because Python had to restart. */
export class RestartedError extends Error {}

type Waiting = { resolve: (json: string) => void; reject: (error: Error) => void; timer?: number }
type WithoutId<T> = T extends { id: number } ? Omit<T, 'id'> : never

const LIMIT = 4000
/** Which Python this browser can run. Found out once for each visit. */
let needsOld = false
/** The Python of the lesson before. Starting one can take a phone half a minute, so it is used again. */
let spare: Worker | undefined

/** Talks to Python in a worker, and replaces the worker when a program never ends. */
export class PythonEngine {
  private worker!: Worker
  private ready!: Promise<void>
  private waiting = new Map<number, Waiting>()
  private nextId = 1
  private closed = false
  private started = false

  /** onRetry hears why the new Python could not start, while the old one is tried. */
  constructor(private readonly language: string, private readonly onRetry: (reason: Error) => void = () => {}) {
    this.boot()
  }

  /** Resolves when Python can run programs. */
  whenReady() {
    return this.ready
  }

  run = (code: string, scene = '') => this.ask<RunResult>({ kind: 'run', code, scene, language: this.language })
  tick = (keys: string[]) => this.ask<TickResult>({ kind: 'tick', keys })
  check = (code: string, check: string) => this.ask<Verdict>({ kind: 'check', code, check, language: this.language })

  close() {
    this.closed = true
    if (this.started) this.keep()
    else this.worker.terminate()
    this.dropAll(new RestartedError())
  }

  /** Leaves Python to the next lesson, once it has finished what it is doing. */
  private keep() {
    const worker = this.worker
    let busy = this.waiting.size
    const giveUp = setTimeout(() => worker.terminate(), LIMIT)
    const finished = () => {
      clearTimeout(giveUp)
      spare?.terminate()
      spare = worker
    }
    worker.onmessage = () => { if (--busy === 0) finished() }
    if (busy === 0) finished()
  }

  private boot() {
    this.started = false
    this.ready = this.start(needsOld).catch(async (reason: Error) => {
      if (needsOld || this.closed) throw reason
      this.worker.terminate()
      this.onRetry(reason)
      await this.start(true).catch((second: Error) => { throw new Error(`${reason.message}; ${second.message}`) })
      needsOld = true
    }).then(() => { this.started = true })
    this.ready.catch(() => {}) // reported to whoever calls run()
  }

  private start(old: boolean) {
    const kept = spare
    spare = undefined
    const worker = kept ?? new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    this.worker = worker
    return new Promise<void>((resolve, reject) => {
      worker.onerror = (event) => reject(new Error(event.message || 'The worker could not start.'))
      worker.onmessage = ({ data }: MessageEvent<Reply>) => {
        if ('ready' in data) resolve()
        else if ('failed' in data) reject(new Error(data.failed))
        else {
          const waiting = this.waiting.get(data.id)
          this.waiting.delete(data.id)
          clearTimeout(waiting?.timer)
          waiting?.resolve(data.result)
        }
      }
      if (kept) resolve()
      else worker.postMessage({ kind: 'start', old } satisfies Request)
    })
  }

  private async ask<T>(request: WithoutId<Request>): Promise<T> {
    await this.ready
    if (this.closed) throw new RestartedError()
    const id = this.nextId++
    const json = await new Promise<string>((resolve, reject) => {
      const timer = window.setTimeout(() => this.restart(id), LIMIT)
      this.waiting.set(id, { resolve, reject, timer })
      this.worker.postMessage({ ...request, id })
    })
    return JSON.parse(json) as T
  }

  private restart(culprit: number) {
    this.worker.terminate()
    const slow = this.waiting.get(culprit)
    this.waiting.delete(culprit)
    slow?.reject(new TooSlowError())
    this.dropAll(new RestartedError())
    this.boot()
  }

  private dropAll(error: Error) {
    for (const { reject, timer } of this.waiting.values()) {
      clearTimeout(timer)
      reject(error)
    }
    this.waiting.clear()
  }
}
