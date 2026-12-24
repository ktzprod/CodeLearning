import { useEffect, useRef } from 'react'
import { Link } from 'react-router'
import type { Chapter, Learner, World } from '../api'
import { formOf, Mascot } from '../components/Mascot'
import { Stars } from '../components/Stars'
import { useSession } from '../session'

const WORLDS: { id: World; name: string; about: string }[] = [
  { id: 'village', name: 'Python Village', about: 'The basics: every program is made of these' },
  { id: 'arcade', name: 'Arcade Island', about: '2D games: movement, jumping and crashing' },
  { id: 'jungle', name: 'Algorithm Jungle', about: 'Clever tricks: mazes, paths and enemy brains' },
  { id: 'galaxy', name: '3D Galaxy', about: '3D games: vectors, cameras and physics' },
]

/** How far each step of the path swings away from the middle, in percent. */
const swing = (number: number) => Math.round(Math.sin(number * 1.15) * 26)

function Step({ chapter, isCurrent, isLast, mascotLevel }: { chapter: Chapter; isCurrent: boolean; isLast: boolean; mascotLevel: number }) {
  const ref = useRef<HTMLLIElement>(null)
  const here = swing(chapter.number)
  const next = swing(chapter.number + 1)
  useEffect(() => {
    // On a new journey the first chapter is already in view.
    if (isCurrent && chapter.number > 1) ref.current?.scrollIntoView({ block: 'center' })
  }, [isCurrent, chapter.number])

  const state = chapter.complete ? 'complete' : chapter.unlocked ? 'open' : 'locked'
  return (
    <li ref={ref} className={`step step-${state} ${isCurrent ? 'step-current' : ''} ${here > 0 ? 'step-right' : 'step-left'}`}
      style={{ '--swing': here } as React.CSSProperties} aria-current={isCurrent ? 'step' : undefined} data-testid={`chapter-${chapter.number}`}>
      {!isLast && (
        <svg className="step-path" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path d={`M${50 + here} 0C${50 + here} 50 ${50 + next} 50 ${50 + next} 100`} vectorEffect="non-scaling-stroke" />
        </svg>
      )}
      <div className="step-node" aria-hidden="true">
        {chapter.complete ? chapter.loot.emoji : chapter.unlocked ? chapter.number : '🔒'}
        {isCurrent && <div className="step-mascot"><Mascot chapters={mascotLevel} size={84} /></div>}
      </div>
      <article className="step-card">
        <h3><span className="step-number">{chapter.number}</span> {chapter.title}</h3>
        {chapter.unlocked ? (
          <>
            <p>{chapter.summary}</p>
            <ul className="quests">
              {chapter.exercises.map((exercise) => (
                <li key={exercise.id}>
                  <Link to={`/learn/${exercise.id}`}>
                    <span>{exercise.title}</span>
                    <Stars count={exercise.stars} size={15} />
                  </Link>
                </li>
              ))}
            </ul>
          </>
        ) : <p>Finish chapter {chapter.number - 1} to unlock this one.</p>}
      </article>
    </li>
  )
}

export function MapPage({ learner }: { learner: Learner }) {
  const { logOut, refresh } = useSession()
  const { chapters } = learner
  const done = chapters.filter((c) => c.complete).length
  const exercises = chapters.flatMap((c) => c.exercises)
  const solved = exercises.filter((e) => e.stars > 0).length
  const current = chapters.find((c) => c.unlocked && !c.complete)
  const nextExercise = current?.exercises.find((e) => e.stars === 0)
  const form = formOf(done)
  const toNext = form.next === null ? 0 : form.next - done

  useEffect(() => { void refresh() }, [refresh])

  return (
    <>
      <header className="top">
        <p className="brand">CodeLearning</p>
        <p className="top-player">{learner.username} <b data-testid="total-stars">★ {learner.stars}</b></p>
        <button className="button-quiet" onClick={() => void logOut()}>Log out</button>
      </header>
      <main>
        <section className="hero" aria-label="Your progress">
          <Mascot chapters={done} size={210} />
          <div className="hero-text">
            <h1>{form.name}</h1>
            <p>{form.line}{toNext > 0 && <> It changes again after <b>{toNext} more {toNext === 1 ? 'chapter' : 'chapters'}</b>.</>}</p>
            <div className="bar" role="progressbar" aria-label="Exercises solved" aria-valuemin={0} aria-valuemax={exercises.length} aria-valuenow={solved}>
              <span style={{ width: `${(solved / exercises.length) * 100}%` }} />
            </div>
            <p className="hero-count">{solved} of {exercises.length} exercises solved</p>
            {nextExercise
              ? <Link className="button" to={`/learn/${nextExercise.id}`}>{solved ? 'Continue' : 'Start'}: {nextExercise.title}</Link>
              : <p className="hero-end">You finished the whole journey. Now invent your own game!</p>}
          </div>
          <div className="loot">
            <h2>Loot shelf <small>{done} of {chapters.length}</small></h2>
            <ul>
              {chapters.map((c) => (
                <li key={c.number} className={c.complete ? 'found' : ''} title={c.complete ? c.loot.name : `Finish chapter ${c.number}`}>
                  <span role="img" aria-label={c.complete ? c.loot.name : `Secret of chapter ${c.number}`}>{c.complete ? c.loot.emoji : '?'}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>
        {WORLDS.map((world) => {
          const inWorld = chapters.filter((c) => c.world === world.id)
          return (
            <section key={world.id} className={`world world-${world.id}`} aria-label={world.name}>
              <div className="world-title"><h2>{world.name}</h2><p>{world.about}</p></div>
              <ol>
                {inWorld.map((chapter) => (
                  <Step key={chapter.number} chapter={chapter} isCurrent={chapter === current}
                    isLast={chapter === inWorld.at(-1)} mascotLevel={done} />
                ))}
              </ol>
            </section>
          )
        })}
      </main>
    </>
  )
}
