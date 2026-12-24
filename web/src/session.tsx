import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api, ApiError, type Learner } from './api'

type Session = {
  /** undefined while we do not know yet, null when nobody is logged in */
  learner: Learner | null | undefined
  problem: string
  refresh: () => Promise<void>
  logOut: () => Promise<void>
}

const SessionContext = createContext<Session | null>(null)

export function SessionProvider({ children }: { children: ReactNode }) {
  const [learner, setLearner] = useState<Learner | null>()
  const [problem, setProblem] = useState('')

  const refresh = useCallback(async () => {
    try {
      setLearner(await api.me())
      setProblem('')
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) setLearner(null)
      else setProblem((error as Error).message)
    }
  }, [])

  const logOut = useCallback(async () => {
    await api.logOut()
    setLearner(null)
  }, [])

  useEffect(() => { void refresh() }, [refresh])

  const session = useMemo(() => ({ learner, problem, refresh, logOut }), [learner, problem, refresh, logOut])
  return <SessionContext value={session}>{children}</SessionContext>
}

export function useSession() {
  const session = useContext(SessionContext)
  if (!session) throw new Error('useSession needs a SessionProvider')
  return session
}
