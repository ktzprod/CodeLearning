import { useEffect, useRef } from 'react'
import { Link } from 'react-router'
import type { Chapter, Learner, World } from '../api'
import { formOf, Mascot } from '../components/Mascot'
import { LanguageMenu } from '../components/LanguagePicker'
import { Stars } from '../components/Stars'
import { useLanguage } from '../i18n'
import { useSession } from '../session'

const WORLDS: World[] = ['village', 'arcade', 'jungle', 'galaxy']

/** How far each step of the path swings away from the middle, in percent. */
const swing = (number: number) => Math.round(Math.sin(number * 1.15) * 26)

function Step({ chapter, isCurrent, isLast, mascotLevel }: { chapter: Chapter; isCurrent: boolean; isLast: boolean; mascotLevel: number }) {
  const { t } = useLanguage()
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
        ) : <p>{t.unlockBy(chapter.number - 1)}</p>}
      </article>
    </li>
  )
}

export function MapPage({ learner }: { learner: Learner }) {
  const { logOut, refresh } = useSession()
  const { t } = useLanguage()
  const { chapters } = learner
  const done = chapters.filter((c) => c.complete).length
  const exercises = chapters.flatMap((c) => c.exercises)
  const solved = exercises.filter((e) => e.stars > 0).length
  const current = chapters.find((c) => c.unlocked && !c.complete)
  const nextExercise = current?.exercises.find((e) => e.stars === 0)
  const form = formOf(done)
  const { name, line } = t.forms[form.level]
  const toNext = form.next === null ? 0 : form.next - done

  useEffect(() => { void refresh() }, [refresh])

  return (
    <>
      <header className="top">
        <p className="brand">CodeLearning</p>
        <p className="top-player"><Link to="/account" title={t.myAccount} aria-label={`${t.myAccount}: ${learner.username}`}>{learner.username}</Link> {learner.admin && <span className="badge">Admin</span>} <b data-testid="total-stars">★ {learner.stars}</b></p>
        <LanguageMenu />
        <button className="button-quiet" onClick={() => void logOut()}>{t.logOut}</button>
      </header>
      <main>
        <section className="hero" aria-label={t.yourProgress}>
          <Mascot chapters={done} size={210} />
          <div className="hero-text">
            <h1>{name}</h1>
            <p>{line}{toNext > 0 && ` ${t.changesAfter(toNext)}`}</p>
            <div className="bar" role="progressbar" aria-label={t.exercisesSolved} aria-valuemin={0} aria-valuemax={exercises.length} aria-valuenow={solved}>
              <span style={{ width: `${(solved / exercises.length) * 100}%` }} />
            </div>
            <p className="hero-count">{t.solvedCount(solved, exercises.length)}</p>
            {nextExercise
              ? <Link className="button" to={`/learn/${nextExercise.id}`}>{(solved ? t.continue : t.start)(nextExercise.title)}</Link>
              : <p className="hero-end">{t.journeyDone}</p>}
          </div>
          <div className="loot">
            <h2>{t.lootShelf} <small>{t.outOf(done, chapters.length)}</small></h2>
            <ul>
              {chapters.map((c) => (
                <li key={c.number} className={c.complete ? 'found' : ''} title={c.complete ? c.loot.name : t.finishChapter(c.number)}>
                  <span role="img" aria-label={c.complete ? c.loot.name : t.secretOf(c.number)}>{c.complete ? c.loot.emoji : '?'}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>
        {WORLDS.map((world) => {
          const inWorld = chapters.filter((c) => c.world === world)
          return (
            <section key={world} className={`world world-${world}`} aria-label={t.worlds[world].name}>
              <div className="world-title"><h2>{t.worlds[world].name}</h2><p>{t.worlds[world].about}</p></div>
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
      <footer className="foot"><Link to="/account">{t.myAccount}</Link> <Link to="/privacy">{t.privacy}</Link></footer>
    </>
  )
}
