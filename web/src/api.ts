import type { Language } from './texts'

export type Loot = { emoji: string; name: string }
export type ExerciseSummary = { id: string; title: string; view: View; stars: number }
export type View = '2d' | '3d'
export type World = 'village' | 'arcade' | 'jungle' | 'galaxy'

export type Chapter = {
  number: number
  world: World
  title: string
  summary: string
  loot: Loot
  unlocked: boolean
  complete: boolean
  exercises: ExerciseSummary[]
}

/** Who agreed to the privacy page: the learner, or a parent together with a learner under 15. */
export type Consent = 'self' | 'parent'
export type Site = { invites: boolean; owner: string; contact: string; host: string; tunnel: string }

export type Learner = { consent_needed: boolean; admin: boolean; username: string; stars: number; chapters: Chapter[] }

export type Exercise = {
  id: string
  title: string
  view: View
  text: string
  starter: string
  check: string
  /** Python that shows what was printed. Empty for most exercises. */
  scene: string
  chapter: number
  code: string | null
  stars: number
  hint: string | null
  next: string | null
}

export type Completion = { stars: number; chapter_completed: boolean; loot: Loot | null }

/** The message is a code. `explain` in i18n.tsx turns it into a sentence. */
export class ApiError extends Error {
  constructor(readonly status: number, code: string) {
    super(code)
  }
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response
  try {
    response = await fetch(`/api/${path}`, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, 'offline')
  }
  if (response.status === 204) return undefined as T
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    throw new ApiError(response.status, typeof data?.detail === 'string' ? data.detail : 'unknown')
  }
  return data as T
}

const exercise = (id: string) => `exercises/${encodeURIComponent(id)}`

/** The last save. Opening an exercise waits for it, or a quick return would show the code of before. */
let saving: Promise<void> = Promise.resolve()

export const api = {
  me: (lang: Language) => call<Learner>('GET', `me?lang=${lang}`),
  site: () => call<Site>('GET', 'site'),
  signUp: (username: string, password: string, consent: Consent, invite: string) => call('POST', 'signup', { username, password, consent, invite }),
  agree: (consent: Consent) => call<void>('POST', 'account/consent', { consent }),
  changePassword: (password: string, new_password: string) => call<void>('POST', 'account/password', { password, new_password }),
  deleteAccount: (password: string) => call<void>('POST', 'account/delete', { password }),
  logIn: (username: string, password: string) => call('POST', 'login', { username, password }),
  logOut: () => call<void>('POST', 'logout'),
  exercise: (id: string, lang: Language) => saving.then(() => call<Exercise>('GET', `${exercise(id)}?lang=${lang}`)),
  save: (id: string, code: string) => {
    const save = call<void>('PUT', `${exercise(id)}/code`, { code })
    saving = save.catch(() => {})
    return save
  },
  hint: (id: string, lang: Language) => call<{ hint: string }>('POST', `${exercise(id)}/hint?lang=${lang}`),
  solution: (id: string, lang: Language) => call<{ solution: string }>('POST', `${exercise(id)}/solution?lang=${lang}`),
  complete: (id: string, code: string, lang: Language) => call<Completion>('POST', `${exercise(id)}/complete?lang=${lang}`, { code }),
}
