import { lazy, Suspense } from 'react'
import { Link, Navigate, Route, Routes, useParams } from 'react-router'
import { Mascot } from './components/Mascot'
import { LoginPage } from './pages/LoginPage'
import { MapPage } from './pages/MapPage'
import { useSession } from './session'

const ExercisePage = lazy(() => import('./pages/ExercisePage'))

function Loading() {
  return <main className="message"><Mascot chapters={1} mood="sleepy" size={120} /><p role="status">Waking up…</p></main>
}

function Exercise() {
  const { id } = useParams()
  // A new key gives every exercise a fresh page, with its own code and results.
  return <ExercisePage key={id} id={id!} />
}

export function App() {
  const { learner, problem, refresh } = useSession()
  if (problem && !learner) {
    return (
      <main className="message">
        <Mascot chapters={1} mood="oops" size={140} />
        <p role="alert">{problem}</p>
        <button className="button" onClick={() => void refresh()}>Try again</button>
      </main>
    )
  }
  if (learner === undefined) return <Loading />
  if (learner === null) return <LoginPage />
  return (
    <Suspense fallback={<Loading />}>
      <Routes>
        <Route path="/" element={<MapPage learner={learner} />} />
        <Route path="/login" element={<Navigate to="/" replace />} />
        <Route path="/learn/:id" element={<Exercise />} />
        <Route path="*" element={
          <main className="message">
            <Mascot chapters={1} mood="oops" size={140} />
            <h1>This page ran away</h1>
            <Link className="button" to="/">Back to the map</Link>
          </main>
        } />
      </Routes>
    </Suspense>
  )
}
