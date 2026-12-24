import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { View } from '../api'
import type { PythonEngine } from '../python/engine'
import type { Frame, RunResult, TickResult } from '../python/types'
import { Renderer2D, type Renderer } from './draw2d'
import { between, describe } from './frames'

const TICK = 1000 / 30
const KEY_NAMES: Record<string, string> = {
  ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', ' ': 'space',
}
const BUTTONS = [
  { name: 'left', sign: '←' }, { name: 'up', sign: '↑' }, { name: 'down', sign: '↓' },
  { name: 'right', sign: '→' }, { name: 'space', sign: 'space' },
]

type Props = {
  view: View
  result: RunResult | null
  engine: PythonEngine
  /** The line of code behind the picture on stage, or null. */
  onLine: (line: number | null) => void
  onTick: (tick: TickResult) => void
  onTickFailed: (error: Error) => void
}

export function Stage({ view, result, engine, onLine, onTick, onTickFailed }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const overlay = useRef<HTMLCanvasElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const renderer = useRef<Renderer | null>(null)
  const keys = useRef(new Set<string>())
  const [rendererReady, setRendererReady] = useState(false)
  const [problem, setProblem] = useState('')
  const [showGrid, setShowGrid] = useState(true)
  const [slow, setSlow] = useState(false)
  const [focused, setFocused] = useState(false)
  const [round, setRound] = useState(0)
  const [summary, setSummary] = useState('The stage is empty.')

  // The animation loop reads these without having to start again.
  const options = useRef({ showGrid, slow })
  options.current = { showGrid, slow }
  const handlers = useRef({ onLine, onTick, onTickFailed })
  handlers.current = { onLine, onTick, onTickFailed }

  useEffect(() => {
    let cancelled = false
    async function create() {
      if (view === '2d') return new Renderer2D(canvas.current!)
      const { Renderer3D } = await import('./draw3d')
      return cancelled ? null : new Renderer3D(canvas.current!, overlay.current!)
    }
    create().then(
      (created) => {
        if (cancelled) return created?.dispose()
        renderer.current = created
        setRendererReady(true)
      },
      () => setProblem('This browser cannot show 3D. Try a newer one, or turn on hardware acceleration.'),
    )
    return () => {
      cancelled = true
      renderer.current?.dispose()
      renderer.current = null
      setRendererReady(false)
    }
  }, [view])

  useEffect(() => {
    if (!result || !rendererReady || result.frames.length === 0) return
    const frames = result.frames
    let animation = 0
    let stopped = false
    let described = -1

    const announce = (frame: Frame) => {
      setSummary(describe(frame, view))
      handlers.current.onLine(frame.line)
    }

    // --- a program that ends: play its frames like a film ---
    let index = 0
    let startedAt = performance.now()
    const film = (now: number) => {
      const pace = options.current.slow ? 3 : 1
      let duration = frames[index].seconds * 1000 * pace
      while (index < frames.length - 1 && now - startedAt >= duration) {
        startedAt += duration
        index++
        duration = frames[index].seconds * 1000 * pace
      }
      // Glide during the first part of a frame, then hold still.
      const glide = Math.min(duration, 300 * pace)
      const t = glide > 0 ? (now - startedAt) / glide : 1
      const previous = frames[Math.max(0, index - 1)]
      renderer.current?.draw(between(previous, frames[index], t), options.current.showGrid)
      if (described !== index) {
        described = index
        announce(frames[index])
      }
    }

    // --- a game: ask Python for one tick at a time ---
    let previous = frames[frames.length - 1]
    let current = previous
    let currentAt = performance.now()
    let nextTickAt = currentAt
    let describedAt = 0
    let busy = false
    const game = (now: number) => {
      const step = TICK * (options.current.slow ? 3 : 1)
      if (!busy && now >= nextTickAt) {
        busy = true
        // Never try to catch up after a pause, such as a hidden browser tab.
        nextTickAt = Math.max(nextTickAt + step, now)
        engine.tick([...keys.current]).then(
          (tick) => {
            if (stopped) return
            handlers.current.onTick(tick)
            if (tick.frame) {
              previous = current
              current = tick.frame
              currentAt = performance.now()
            }
            if (tick.error) stopped = true
            busy = false
          },
          (error: Error) => {
            if (stopped) return
            stopped = true
            handlers.current.onTickFailed(error)
          },
        )
      }
      const longestJump = view === '3d' ? 3 : 60
      renderer.current?.draw(between(previous, current, (now - currentAt) / step, longestJump), options.current.showGrid)
      if (now - describedAt > 250) {
        describedAt = now
        announce({ ...current, line: null })
      }
    }

    const loop = (now: number) => {
      if (result.live) game(now)
      else film(now)
      animation = requestAnimationFrame(loop)
    }
    animation = requestAnimationFrame(loop)
    return () => {
      stopped = true
      cancelAnimationFrame(animation)
    }
  }, [result, rendererReady, engine, view, round])

  const press = useCallback((name: string, down: boolean) => {
    if (down) keys.current.add(name)
    else keys.current.delete(name)
  }, [])

  const onKey = (event: KeyboardEvent) => {
    const name = KEY_NAMES[event.key]
    if (!name || !live || event.target !== box.current) return
    event.preventDefault() // arrows and space would scroll the page
    press(name, event.type === 'keydown')
  }

  const live = result?.live ?? false

  return (
    <section className="stage-panel" aria-label="Stage">
      <div
        ref={box} className={`stage ${view === '3d' ? 'stage-3d' : ''}`} tabIndex={0} role="group"
        aria-label={live ? 'Game stage. Use the arrow keys and space.' : 'Stage'}
        onKeyDown={onKey} onKeyUp={onKey}
        onFocus={() => setFocused(true)}
        onBlur={() => { setFocused(false); keys.current.clear() }}
      >
        <canvas ref={canvas} role="img" aria-label={summary} data-testid="stage" />
        {view === '3d' && <canvas ref={overlay} aria-hidden="true" />}
        {live && !focused && <p className="stage-tip">Click here to play</p>}
        {problem && <p className="stage-problem" role="alert">{problem}</p>}
      </div>
      <div className="stage-tools">
        <button type="button" className="tool" onClick={() => setRound((n) => n + 1)} disabled={live || !result}>↻ Replay</button>
        <label className="tool"><input type="checkbox" checked={slow} onChange={(e) => setSlow(e.target.checked)} /> Slow motion</label>
        <label className="tool"><input type="checkbox" checked={showGrid} onChange={(e) => setShowGrid(e.target.checked)} /> Grid</label>
        {view === '3d' && <span className="stage-axes"><b className="x">x</b> <b className="y">y</b> <b className="z">z</b> drag to look around</span>}
      </div>
      {live && (
        <div className="game-keys" role="group" aria-label="Game keys">
          {BUTTONS.map(({ name, sign }) => (
            <button
              key={name} type="button" aria-label={name === 'space' ? undefined : `${name} key`} className={`game-key game-key-${name}`}
              onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); press(name, true) }}
              onPointerUp={() => press(name, false)} onPointerCancel={() => press(name, false)}
              onContextMenu={(e) => e.preventDefault()}
            >{sign}</button>
          ))}
        </div>
      )}
    </section>
  )
}
