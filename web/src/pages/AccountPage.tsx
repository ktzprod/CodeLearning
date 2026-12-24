import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { api, type Learner } from '../api'
import { LanguageMenu } from '../components/LanguagePicker'
import { explain, useLanguage } from '../i18n'
import { useSession } from '../session'

export function AccountPage({ learner }: { learner: Learner }) {
  const { t } = useLanguage()
  return (
    <>
      <header className="top">
        <Link className="button-quiet" to="/">{t.toMap}</Link>
        <p className="top-player top-last">{learner.username}</p>
        <LanguageMenu />
      </header>
      <main className="paper">
        <h1>{t.myAccount}</h1>
        <NewPassword username={learner.username} />
        <section>
          <h2>{t.myData}</h2>
          <p>{t.myDataAbout} <Link to="/privacy">{t.readPrivacy}</Link></p>
          <a className="button-quiet" href="/api/account/data" download="codelearning.json">{t.takeData}</a>
        </section>
        <Goodbye />
      </main>
    </>
  )
}

/** Sends a form once, and keeps what went wrong. */
function useSending() {
  const [problem, setProblem] = useState<Error | null>(null)
  const [busy, setBusy] = useState(false)
  async function send(action: () => Promise<void>) {
    setBusy(true)
    setProblem(null)
    try {
      await action()
    } catch (error) {
      setProblem(error as Error)
    } finally {
      setBusy(false)
    }
  }
  return { problem, busy, send }
}

function NewPassword({ username }: { username: string }) {
  const { t } = useLanguage()
  const { problem, busy, send } = useSending()
  const [done, setDone] = useState(false)
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    setDone(false)
    void send(async () => {
      const next = String(data.get('new'))
      if (next.length < 8) throw new Error('short_password')
      await api.changePassword(String(data.get('old')), next)
      form.reset()
      setDone(true)
    })
  }
  return (
    <section>
      <h2>{t.changePassword}</h2>
      <form onSubmit={submit} className="fields" noValidate>
        <input type="hidden" name="username" autoComplete="username" value={username} readOnly />
        <label htmlFor="old">{t.oldPassword}</label>
        <input id="old" name="old" type="password" autoComplete="current-password" maxLength={200} />
        <label htmlFor="new">{t.newPassword}</label>
        <input id="new" name="new" type="password" autoComplete="new-password" maxLength={200} aria-describedby="new-tip" />
        <p className="tip" id="new-tip">{t.passwordTip}</p>
        {problem && <p className="problem" role="alert">{explain(t, problem)}</p>}
        {done && <p className="good" role="status">{t.passwordChanged}</p>}
        <button className="button" disabled={busy}>{t.changePassword}</button>
      </form>
    </section>
  )
}

function Goodbye() {
  const { t } = useLanguage()
  const { refresh } = useSession()
  const { problem, busy, send } = useSending()
  const [open, setOpen] = useState(false)
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const password = String(new FormData(event.currentTarget).get('goodbye'))
    void send(async () => {
      await api.deleteAccount(password)
      await refresh()
    })
  }
  return (
    <section>
      <h2>{t.deleteAccount}</h2>
      <p>{t.deleteAbout}</p>
      {!open ? <button type="button" className="button-quiet button-danger" onClick={() => setOpen(true)}>{t.deleteAccount}…</button> : (
        <form onSubmit={submit} className="fields" noValidate>
          <label htmlFor="goodbye">{t.typePassword}</label>
          <input id="goodbye" name="goodbye" type="password" autoComplete="current-password" maxLength={200} autoFocus />
          {problem && <p className="problem" role="alert">{explain(t, problem)}</p>}
          <div className="fields-end">
            <button className="button button-delete" disabled={busy}>{t.deleteForever}</button>
            <button type="button" className="button-quiet" onClick={() => setOpen(false)}>{t.keepAccount}</button>
          </div>
        </form>
      )}
    </section>
  )
}
