import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { View } from '../api'
import { useLanguage } from '../i18n'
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
  { name: 'right', sign: '→' }, { name: 'space', sign: '␣' },
] as const

/** What the stage shows before the first run. */
const EMPTY: RunResult = {
  output: '', error: null, variables: [], live: false,
  frames: [{ bursts: [], things: [], camera: { x: 6, y: 6, z: 10, target: [0, 0, 0] }, background: 'day', seconds: 0, line: null }],
}

type Props = {
  view: View
  /** What to show before the first run, for lessons with a scene of their own. */
  opening: RunResult | null
  /** Show the grid and the axes at first. */
  grid: boolean
  result: RunResult | null
  /** False freezes the picture, for example while the learner is writing. */
  playing: boolean
  onPlay: () => void
  canPlay: boolean
  engine: PythonEngine
  /** The line of code behind the picture on stage, or null. */
  onLine: (line: number | null) => void
  onTick: (tick: TickResult) => void
  onTickFailed: (error: Error) => void
  /** The last picture of a program that ends has been shown. */
  onEnd: () => void
}

export function Stage({ view, opening, grid, result, playing, onPlay, canPlay, engine, onLine, onTick, onTickFailed, onEnd }: Props) {
  const { t } = useLanguage()
  const canvas = useRef<HTMLCanvasElement>(null)
  const overlay = useRef<HTMLCanvasElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const renderer = useRef<Renderer | null>(null)
  const keys = useRef(new Set<string>())
  const [rendererReady, setRendererReady] = useState(false)
  const [no3d, setNo3d] = useState(false)
  const [showGrid, setShowGrid] = useState(grid)
  const [slow, setSlow] = useState(false)
  const [focused, setFocused] = useState(false)
  const [summary, setSummary] = useState(t.scene.empty)

  // The animation loop reads these without having to start again.
  const options = useRef({ showGrid, slow, playing })
  // A picture that stands still is drawn only now and then, which saves a lot of power in 3D.
  const awakeUntil = useRef(0)
  const wake = () => { awakeUntil.current = performance.now() + 1000 }
  const handlers = useRef({ onLine, onTick, onTickFailed, onEnd })
  useLayoutEffect(() => {
    options.current = { showGrid, slow, playing }
    handlers.current = { onLine, onTick, onTickFailed, onEnd }
  })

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
      () => setNo3d(true),
    )
    return () => {
      cancelled = true
      renderer.current?.dispose()
      renderer.current = null
      setRendererReady(false)
    }
  }, [view])

  // A layout effect, so that the old program stops before the new one is on the page.
  // With a moment in between, the end of the old film would stop the new one.
  useLayoutEffect(() => {
    if (!rendererReady) return
    const shown = result ?? opening ?? EMPTY
    const frames = shown.frames
    if (frames.length === 0) return
    renderer.current?.restart?.()
    let animation = 0
    let stopped = false
    let described = -1

    const announce = (frame: Frame) => {
      setSummary(describe(frame, view, t.scene))
      handlers.current.onLine(frame.line)
    }

    // --- a program that ends: play its frames like a film ---
    let index = result ? 0 : frames.length - 1
    let startedAt = performance.now()
    let ended = !result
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
      if (!ended && index === frames.length - 1) {
        ended = true
        handlers.current.onEnd()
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

    let frozen: Frame | null = null
    let drawnAt = -Infinity
    const loop = (now: number) => {
      animation = requestAnimationFrame(loop)
      if (options.current.playing) awakeUntil.current = now + 1000
      if (now > awakeUntil.current && now - drawnAt < 500) return
      drawnAt = now
      if (options.current.playing || ended) {
        if (shown.live) game(now)
        else film(now)
      } else {
        // Stopped: keep the picture, but still allow looking around it.
        frozen ??= shown.live ? current : frames[index]
        renderer.current?.draw(frozen, options.current.showGrid)
      }
    }
    animation = requestAnimationFrame(loop)
    return () => {
      stopped = true
      cancelAnimationFrame(animation)
    }
  }, [result, opening, rendererReady, engine, view, t])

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

  const live = playing && (result?.live ?? false)

  // On a phone the stage is below the code, so bring it into view, with the keys of a game.
  const panel = useRef<HTMLElement>(null)
  useEffect(() => {
    if (playing && matchMedia('(max-width: 760px)').matches) panel.current?.scrollIntoView({ block: 'nearest' })
  }, [playing, live])

  return (
    <section ref={panel} className="stage-panel" aria-label={t.stage} onPointerDown={wake} onPointerMove={wake} onWheel={wake} onChange={wake}>
      <div
        ref={box} className={`stage ${view === '3d' ? 'stage-3d' : ''}`} tabIndex={0} role="group"
        aria-label={live ? t.gameStage : t.stage}
        onKeyDown={onKey} onKeyUp={onKey}
        onFocus={() => setFocused(true)}
        onBlur={() => { setFocused(false); keys.current.clear() }}
      >
        <canvas ref={canvas} role="img" aria-label={summary} data-testid="stage" />
        {view === '3d' && <canvas ref={overlay} aria-hidden="true" />}
        {!result && canPlay && (
          <button type="button" className={opening ? 'stage-play stage-play-low' : 'stage-play'} onClick={() => { box.current?.focus(); onPlay() }} aria-label={t.playOnStage}><span aria-hidden="true">▶</span></button>
        )}
        {live && !focused && <p className="stage-tip">{t.clickForKeys}</p>}
        {no3d && <p className="stage-problem" role="alert">{t.no3d}</p>}
      </div>
      <div className="stage-tools">
        <label className="tool"><input type="checkbox" checked={slow} onChange={(e) => setSlow(e.target.checked)} /> {t.slowMotion}</label>
        <label className="tool"><input type="checkbox" checked={showGrid} onChange={(e) => setShowGrid(e.target.checked)} /> {t.grid}</label>
        {view === '3d' && <span className="stage-axes">{showGrid && <><b className="x">x</b> <b className="y">y</b> <b className="z">z</b></>} {t.dragToLook}</span>}
      </div>
      {live && (
        <div className="game-keys" role="group" aria-label={t.gameKeys}>
          {BUTTONS.map(({ name, sign }) => (
            <button
              key={name} type="button" aria-label={t.keys[name]} className={`game-key game-key-${name}`}
              onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); press(name, true) }}
              onPointerUp={() => press(name, false)} onPointerCancel={() => press(name, false)}
              onContextMenu={(e) => e.preventDefault()}
            >{name === 'space' ? t.keys.space : sign}</button>
          ))}
        </div>
      )}
    </section>
  )
}
