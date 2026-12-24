import DOMPurify from 'dompurify'
import { marked } from 'marked'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { api, ApiError, type Completion, type Exercise } from '../api'
import { celebrate } from '../components/confetti'
import { Editor } from '../components/Editor'
import { Mascot, type Mood } from '../components/Mascot'
import { Stars } from '../components/Stars'
import { PythonEngine, RestartedError, TooSlowError } from '../python/engine'
import type { PythonError, RunResult, TickResult, Variable } from '../python/types'
import { useSession } from '../session'
import { Stage } from '../stage/Stage'

const ENDLESS: PythonError = {
  type: 'Endless loop',
  message: 'Your program never stops, so I stopped it for you.',
  hint: 'Look at your while loop. Does something change inside it?',
  line: null,
}
const SAVE_DELAY = 1200
const TRIES_BEFORE_SOLUTION = 2

type Advice = { mood: Mood; text: string }

export default function ExercisePage({ id }: { id: string }) {
  const [exercise, setExercise] = useState<Exercise | null>(null)
  const [problem, setProblem] = useState('')

  useEffect(() => {
    let cancelled = false
    api.exercise(id).then(
      (loaded) => { if (!cancelled) setExercise(loaded) },
      (error: ApiError) => { if (!cancelled) setProblem(error.message) },
    )
    return () => { cancelled = true }
  }, [id])

  useEffect(() => {
    if (exercise) document.title = `${exercise.title} · CodeLearning`
    return () => { document.title = 'CodeLearning' }
  }, [exercise])

  if (problem) {
    return (
      <main className="message">
        <Mascot chapters={1} mood="oops" size={140} />
        <p role="alert">{problem}</p>
        <Link className="button" to="/">Back to the map</Link>
      </main>
    )
  }
  if (!exercise) return <main className="message"><p role="status">Opening the exercise…</p></main>
  return <Workshop exercise={exercise} />
}

function Workshop({ exercise }: { exercise: Exercise }) {
  const { learner, refresh } = useSession()
  const [engine, setEngine] = useState<PythonEngine | null>(null)
  const [code, setCode] = useState(exercise.code ?? exercise.starter)
  const [result, setResult] = useState<RunResult | null>(null)
  const [output, setOutput] = useState('')
  const [error, setError] = useState<PythonError | null>(null)
  const [variables, setVariables] = useState<Variable[]>([])
  const [line, setLine] = useState<number | null>(null)
  const [status, setStatus] = useState('Python is waking up…')
  const [playing, setPlaying] = useState(false)
  const [busy, setBusy] = useState(false)
  const lastRun = useRef(0)
  const [advice, setAdvice] = useState<Advice>({ mood: 'happy', text: 'Press Play to see what your code does.' })
  const [tries, setTries] = useState(0)
  const [checking, setChecking] = useState(false)
  const [hint, setHint] = useState(exercise.hint)
  const [won, setWon] = useState<Completion | null>(null)
  const latest = useRef(code)
  latest.current = code
  const saved = useRef(code)

  const chapter = learner!.chapters.find((c) => c.number === exercise.chapter)!
  const finished = learner!.chapters.filter((c) => c.complete).length
  const text = useMemo(() => ({ __html: DOMPurify.sanitize(marked.parse(exercise.text, { async: false })) }), [exercise.text])

  useEffect(() => {
    const created = new PythonEngine()
    setEngine(created)
    created.whenReady().then(() => setStatus(''), () => setStatus('Python could not start. Try to reload the page.'))
    return () => created.close()
  }, [])

  /** Run the program from its first line. Only the learner starts this. */
  const play = useCallback(async () => {
    if (!engine) return
    const run = ++lastRun.current
    setBusy(true)
    try {
      const next = await engine.run(latest.current)
      if (run !== lastRun.current) return
      setResult(next)
      setOutput(next.output)
      setError(next.error)
      setVariables(next.variables)
      setPlaying(next.frames.length > 0)
    } catch (reason) {
      if (run !== lastRun.current) return
      if (reason instanceof TooSlowError) {
        setPlaying(false)
        setError(ENDLESS)
      }
    } finally {
      if (run === lastRun.current) setBusy(false)
    }
  }, [engine])

  const stop = useCallback(() => {
    lastRun.current++ // forget a run that is still on its way
    setBusy(false)
    setPlaying(false)
    setLine(null)
  }, [])

  // Nothing runs while the learner is writing.
  const write = useCallback((text: string) => {
    setCode(text)
    stop()
  }, [stop])

  // Save the code a moment later, and also when leaving the page.
  const save = useCallback(() => {
    if (latest.current === saved.current) return
    const text = latest.current
    saved.current = text
    api.save(exercise.id, text).catch(() => { saved.current = '' })
  }, [exercise.id])
  useEffect(() => {
    const timer = setTimeout(save, SAVE_DELAY)
    return () => clearTimeout(timer)
  }, [code, save])
  useEffect(() => save, [save])

  const onTick = useCallback((tick: TickResult) => {
    if (tick.output) setOutput((before) => (before + tick.output).slice(-4000))
    if (tick.error) {
      setError(tick.error)
      setPlaying(false)
    }
    setVariables((before) => (JSON.stringify(before) === JSON.stringify(tick.variables) ? before : tick.variables))
  }, [])
  const onTickFailed = useCallback((reason: Error) => {
    setPlaying(false)
    if (reason instanceof TooSlowError) setError(ENDLESS)
  }, [])
  const onEnd = useCallback(() => setPlaying(false), [])

  async function check() {
    if (!engine || checking) return
    stop()
    setChecking(true)
    const answer = code
    let endless = false
    try {
      const verdict = await engine.check(answer, exercise.check)
      if (verdict.passed) {
        const completion = await api.complete(exercise.id, answer)
        saved.current = answer
        setAdvice({ mood: 'party', text: 'You did it!' })
        setWon(completion)
        celebrate(completion.chapter_completed)
        await refresh()
      } else {
        setTries((n) => n + 1)
        setAdvice({ mood: 'oops', text: verdict.message })
      }
    } catch (reason) {
      endless = reason instanceof TooSlowError
      if (endless) setError(ENDLESS)
      const text = endless ? `${ENDLESS.message} ${ENDLESS.hint}`
        : reason instanceof RestartedError ? 'Python had to restart. Try again!'
        : (reason as Error).message
      setTries((n) => n + 1)
      setAdvice({ mood: 'oops', text })
    } finally {
      setChecking(false)
      // Show the program that was just checked.
      if (!endless) void play()
    }
  }

  async function askHint() {
    try {
      setHint((await api.hint(exercise.id)).hint)
    } catch (reason) {
      setAdvice({ mood: 'oops', text: (reason as Error).message })
    }
  }

  async function askSolution() {
    if (!confirm('See the solution? It replaces your code, and this exercise then gives 1 star.')) return
    try {
      write((await api.solution(exercise.id)).solution)
      setAdvice({ mood: 'happy', text: 'Read it line by line. Can you explain each one?' })
    } catch (reason) {
      setAdvice({ mood: 'oops', text: (reason as Error).message })
    }
  }

  function reset() {
    if (confirm('Start again with the first code? Your changes will be lost.')) write(exercise.starter)
  }

  return (
    <div className="workshop">
      <header className="top top-dark">
        <Link className="button-quiet" to="/">← Map</Link>
        <p className="top-chapter">Chapter {chapter.number}: {chapter.title}</p>
        <nav aria-label="Exercises in this chapter">
          <ol className="pips">
            {chapter.exercises.map((e, i) => (
              <li key={e.id}>
                <Link to={`/learn/${e.id}`} title={e.title} aria-label={`Exercise ${i + 1}: ${e.title}${e.stars ? ', solved' : ''}`}
                  aria-current={e.id === exercise.id ? 'page' : undefined} className={e.stars ? 'pip pip-done' : 'pip'}>{e.stars ? '★' : i + 1}</Link>
              </li>
            ))}
          </ol>
        </nav>
      </header>
      <main className="bench">
        <section className="lesson" aria-label="Lesson">
          <h1>{exercise.title}</h1>
          {exercise.stars > 0 && <Stars count={exercise.stars} />}
          <div className="lesson-text" dangerouslySetInnerHTML={text} />
          {hint && <p className="hint"><b>Hint:</b> {hint}</p>}
          <div className="lesson-help">
            {!hint && <button type="button" className="button-quiet" onClick={() => void askHint()}>Give me a hint</button>}
            {tries >= TRIES_BEFORE_SOLUTION && <button type="button" className="button-quiet" onClick={() => void askSolution()}>Show the solution</button>}
          </div>
        </section>

        <section className="coding" aria-label="Your code">
          <div className="panel-title"><h2>Your code</h2>
            <button type="button" className="tool" onClick={reset}>Start again</button>
            {playing
              ? <button type="button" className="play play-stop" onClick={stop}><span aria-hidden="true">■</span> Stop</button>
              : <button type="button" className="play" onClick={() => void play()} disabled={!!status || busy || checking} title="Ctrl + Enter"><span aria-hidden="true">▶</span> Play</button>}
          </div>
          <Editor code={code} onChange={write} onPlay={() => { if (!status && !checking) void play() }} runningLine={error ? null : line} errorLine={error?.line ?? null} />
          <div className="verdict">
            <Mascot chapters={Math.max(1, finished)} mood={advice.mood} size={68} />
            <p role="status" data-testid="advice">{advice.text}</p>
            <button type="button" className="button" onClick={() => void check()} disabled={checking || !!status}>Check my code</button>
          </div>
        </section>

        <div className="effects">
          {engine && <Stage view={exercise.view} result={result} playing={playing} onPlay={() => void play()} canPlay={!status && !busy && !checking}
            engine={engine} onLine={setLine} onTick={onTick} onTickFailed={onTickFailed} onEnd={onEnd} />}
          <section className="console" aria-label="Output">
            <h2>Output</h2>
            {status && <p className="console-status" role="status">{status}</p>}
            <pre data-testid="output" tabIndex={0}>{output || (!status && !error ? <span className="quiet">{result ? 'Nothing printed.' : 'Press Play to run your code.'}</span> : '')}</pre>
            {error && (
              <div className="python-error" role="alert">
                <b>{error.type}{error.line ? ` on line ${error.line}` : ''}</b>
                <p>{error.message}</p>
                {error.hint && <p>{error.hint}</p>}
              </div>
            )}
          </section>
          {variables.length > 0 && (
            <section className="memory" aria-label="Memory">
              <h2>Memory</h2>
              <dl>{variables.map((v) => <div key={v.name}><dt>{v.name}</dt><dd title={v.type}>{v.value}</dd></div>)}</dl>
            </section>
          )}
        </div>
      </main>
      {won && <Victory completion={won} exercise={exercise} finished={finished} onClose={() => setWon(null)} />}
    </div>
  )
}

function Victory({ completion, exercise, finished, onClose }: { completion: Completion; exercise: Exercise; finished: number; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = dialog.current!
    if (!element.open) element.showModal()
  }, [])
  return (
    <dialog ref={dialog} className="victory" onClose={onClose} aria-labelledby="victory-title">
      <Mascot chapters={Math.max(1, finished)} mood="party" size={150} />
      <h2 id="victory-title">{completion.chapter_completed ? `Chapter ${exercise.chapter} complete!` : 'You did it!'}</h2>
      <Stars count={completion.stars} size={44} />
      {completion.loot && <p className="victory-loot"><span aria-hidden="true">{completion.loot.emoji}</span> You found: <b>{completion.loot.name}</b></p>}
      <div className="victory-buttons">
        {exercise.next && <Link className="button" to={`/learn/${exercise.next}`} autoFocus>Next exercise</Link>}
        <Link className="button-quiet" to="/">See the map</Link>
        <button type="button" className="button-quiet" onClick={() => dialog.current?.close()}>Keep playing here</button>
      </div>
    </dialog>
  )
}
