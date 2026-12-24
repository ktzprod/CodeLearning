import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { LANGUAGES, TEXTS, type Language, type Texts } from './texts'

const STORED = 'codelearning-language'

const known = (id: string | null | undefined) => LANGUAGES.find((language) => language.id === id)?.id

/** The language chosen before, or else the first one the browser asks for that we speak. */
function firstLanguage(): Language {
  let stored: string | null = null
  try {
    stored = localStorage.getItem(STORED)
  } catch { /* storage is blocked, so there is nothing to remember */ }
  return known(stored) ?? navigator.languages.map((tag) => known(tag.slice(0, 2).toLowerCase())).find(Boolean) ?? 'en'
}

type Speech = { language: Language; setLanguage: (language: Language) => void; t: Texts }

const LanguageContext = createContext<Speech | null>(null)

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setState] = useState(firstLanguage)

  const setLanguage = useCallback((next: Language) => {
    setState(next)
    try {
      localStorage.setItem(STORED, next)
    } catch { /* it still works until the page closes */ }
  }, [])

  useEffect(() => { document.documentElement.lang = language }, [language])

  const speech = useMemo(() => ({ language, setLanguage, t: TEXTS[language] }), [language, setLanguage])
  return <LanguageContext value={speech}>{children}</LanguageContext>
}

export function useLanguage() {
  const speech = useContext(LanguageContext)
  if (!speech) throw new Error('useLanguage needs a LanguageProvider')
  return speech
}

/** A sentence for an error, whose message is one of the codes in `problems`. */
export const explain = (t: Texts, error: unknown) => t.problems[(error as Error).message] ?? t.problems.unknown
