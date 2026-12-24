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

export type Learner = { username: string; stars: number; chapters: Chapter[] }

export type Exercise = {
  id: string
  title: string
  view: View
  text: string
  starter: string
  check: string
  chapter: number
  code: string | null
  stars: number
  hint: string | null
  next: string | null
}

export type Completion = { stars: number; chapter_completed: boolean; loot: Loot | null }

export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message)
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
    throw new ApiError(0, 'I cannot reach the server. Is it running?')
  }
  if (response.status === 204) return undefined as T
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    const message = typeof data?.detail === 'string' ? data.detail : 'Something went wrong. Please try again.'
    throw new ApiError(response.status, message)
  }
  return data as T
}

const exercise = (id: string) => `exercises/${encodeURIComponent(id)}`

export const api = {
  me: () => call<Learner>('GET', 'me'),
  signUp: (username: string, password: string) => call('POST', 'signup', { username, password }),
  logIn: (username: string, password: string) => call('POST', 'login', { username, password }),
  logOut: () => call<void>('POST', 'logout'),
  exercise: (id: string) => call<Exercise>('GET', exercise(id)),
  save: (id: string, code: string) => call<void>('PUT', `${exercise(id)}/code`, { code }),
  hint: (id: string) => call<{ hint: string }>('POST', `${exercise(id)}/hint`),
  solution: (id: string) => call<{ solution: string }>('POST', `${exercise(id)}/solution`),
  complete: (id: string, code: string) => call<Completion>('POST', `${exercise(id)}/complete`, { code }),
}
