import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { api, ApiError, type Learner } from './api'
import { explain, useLanguage } from './i18n'

type Session = {
  /** undefined while we do not know yet, null when nobody is logged in */
  learner: Learner | null | undefined
  problem: string
  refresh: () => Promise<void>
  logOut: () => Promise<void>
}

const SessionContext = createContext<Session | null>(null)

export function SessionProvider({ children }: { children: ReactNode }) {
  const { language, t } = useLanguage()
  const wanted = useRef(language)
  wanted.current = language
  const [learner, setLearner] = useState<Learner | null>()
  const [failure, setFailure] = useState<Error | null>(null)

  const refresh = useCallback(async () => {
    try {
      const answer = await api.me(language)
      if (language !== wanted.current) return // another language was chosen meanwhile
      setLearner(answer)
      setFailure(null)
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) setLearner(null)
      else setFailure(error as Error)
    }
  }, [language])

  const logOut = useCallback(async () => {
    await api.logOut()
    setLearner(null)
  }, [])

  useEffect(() => { void refresh() }, [refresh])

  const problem = failure ? explain(t, failure) : ''
  const session = useMemo(() => ({ learner, problem, refresh, logOut }), [learner, problem, refresh, logOut])
  return <SessionContext value={session}>{children}</SessionContext>
}

export function useSession() {
  const session = useContext(SessionContext)
  if (!session) throw new Error('useSession needs a SessionProvider')
  return session
}
