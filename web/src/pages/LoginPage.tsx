import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { api, type Consent } from '../api'
import { ConsentFields } from '../components/Consent'
import { Mascot } from '../components/Mascot'
import { LanguageButtons } from '../components/LanguagePicker'
import { explain, useLanguage } from '../i18n'
import { useSession } from '../session'

export function LoginPage() {
  const { refresh } = useSession()
  const { t } = useLanguage()
  const [isNew, setIsNew] = useState(true)
  const [problem, setProblem] = useState<Error | null>(null)
  const [busy, setBusy] = useState(false)
  const [consent, setConsent] = useState<Consent | null>(null)
  const [invites, setInvites] = useState(false)
  useEffect(() => { api.site().then((site) => setInvites(site.invites), () => {}) }, [])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const username = String(form.get('username')).trim()
    const password = String(form.get('password'))
    if (isNew && !/^[A-Za-z0-9_-]{3,20}$/.test(username)) {
      return setProblem(new Error('bad_name'))
    }
    if (isNew && password.length < 8) return setProblem(new Error('short_password'))
    if (isNew && !consent) return setProblem(new Error('consent_needed'))
    setBusy(true)
    setProblem(null)
    try {
      await (isNew ? api.signUp(username, password, consent!, String(form.get('invite') ?? '')) : api.logIn(username, password))
      await refresh()
    } catch (error) {
      setProblem(error as Error)
      setBusy(false)
    }
  }

  const change = (value: boolean) => { setIsNew(value); setProblem(null); setConsent(null) }

  return (
    <main className="login">
      <section className="login-story">
        <div className="login-top">
          <p className="brand">CodeLearning</p>
          <LanguageButtons />
        </div>
        <h1>{t.tagline[0]}<br />{t.tagline[1]}<br />{t.tagline[2]}</h1>
        <p className="lead">{t.pitch}</p>
        <div className="login-scene" aria-hidden="true">
          <pre><code><i>for</i> i <i>in</i> range(<b>3</b>):{'\n'}    blob.jump()</code></pre>
          <Mascot chapters={4} size={190} />
        </div>
      </section>
      <section className="login-card">
        <div className="switch" role="group" aria-label={t.newOrBack}>
          <button type="button" aria-pressed={isNew} onClick={() => change(true)}>{t.isNew}</button>
          <button type="button" aria-pressed={!isNew} onClick={() => change(false)}>{t.hasAccount}</button>
        </div>
        <h2>{isNew ? t.createPlayer : t.welcomeBack}</h2>
        <form onSubmit={submit} noValidate>
          <label htmlFor="username">{t.playerName}</label>
          <input id="username" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={50} required aria-describedby="name-tip" />
          {isNew && <p className="tip" id="name-tip">{t.playerNameTip}</p>}
          <label htmlFor="password">{t.password}</label>
          <input id="password" name="password" type="password" autoComplete={isNew ? 'new-password' : 'current-password'} maxLength={200} required aria-describedby="password-tip" />
          {isNew && <p className="tip" id="password-tip">{t.passwordTip}</p>}
          {isNew && invites && <>
            <label htmlFor="invite">{t.inviteCode}</label>
            <input id="invite" name="invite" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={40} aria-describedby="invite-tip" />
            <p className="tip" id="invite-tip">{t.inviteTip}</p>
          </>}
          {isNew && <ConsentFields onChange={setConsent} />}
          {problem && <p className="problem" role="alert">{explain(t, problem)}</p>}
          <button className="button" disabled={busy}>{isNew ? t.signUp : t.logIn}</button>
        </form>
        {!isNew && <p className="login-privacy"><Link to="/privacy">{t.privacy}</Link></p>}
      </section>
    </main>
  )
}
