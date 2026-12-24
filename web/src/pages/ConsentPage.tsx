import { useState } from 'react'
import { api, type Consent } from '../api'
import { ConsentFields } from '../components/Consent'
import { LanguageMenu } from '../components/LanguagePicker'
import { Mascot } from '../components/Mascot'
import { explain, useLanguage } from '../i18n'
import { useSession } from '../session'

/** For accounts that never agreed, or that agreed to an older privacy page. */
export function ConsentPage() {
  const { refresh, logOut } = useSession()
  const { t } = useLanguage()
  const [consent, setConsent] = useState<Consent | null>(null)
  const [problem, setProblem] = useState<Error | null>(null)
  async function agree() {
    if (!consent) return setProblem(new Error('consent_needed'))
    try {
      await api.agree(consent)
      await refresh()
    } catch (error) {
      setProblem(error as Error)
    }
  }
  return (
    <>
      <header className="top"><p className="brand top-first">CodeLearning</p><LanguageMenu />
        <button className="button-quiet" onClick={() => void logOut()}>{t.logOut}</button></header>
      <main className="paper">
        <Mascot chapters={1} size={120} />
        <h1>{t.agreeFirst}</h1>
        <p>{t.agreeWhy}</p>
        <ConsentFields onChange={setConsent} />
        {problem && <p className="problem" role="alert">{explain(t, problem)}</p>}
        <button className="button" onClick={() => void agree()}>{t.agreeAndPlay}</button>
      </main>
    </>
  )
}
