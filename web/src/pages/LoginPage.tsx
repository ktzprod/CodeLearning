import { useState, type FormEvent } from 'react'
import { api } from '../api'
import { Mascot } from '../components/Mascot'
import { useSession } from '../session'

export function LoginPage() {
  const { refresh } = useSession()
  const [isNew, setIsNew] = useState(true)
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const username = String(form.get('username')).trim()
    const password = String(form.get('password'))
    if (isNew && !/^[A-Za-z0-9_-]{3,20}$/.test(username)) {
      return setProblem('Your player name needs 3 to 20 letters or numbers, without spaces.')
    }
    if (isNew && password.length < 8) return setProblem('Your password needs at least 8 characters.')
    setBusy(true)
    setProblem('')
    try {
      await (isNew ? api.signUp(username, password) : api.logIn(username, password))
      await refresh()
    } catch (error) {
      setProblem((error as Error).message)
      setBusy(false)
    }
  }

  const change = (value: boolean) => { setIsNew(value); setProblem('') }

  return (
    <main className="login">
      <section className="login-story">
        <p className="brand">CodeLearning</p>
        <h1>Write code.<br />Watch it move.<br />Build a 3D game.</h1>
        <p className="lead">Learn Python from your very first word to your own world in 3D. No experience needed, just curiosity.</p>
        <div className="login-scene" aria-hidden="true">
          <pre><code><i>for</i> i <i>in</i> range(<b>3</b>):{'\n'}    blob.jump()</code></pre>
          <Mascot chapters={4} size={190} />
        </div>
      </section>
      <section className="login-card">
        <div className="switch" role="group" aria-label="New or returning player">
          <button type="button" aria-pressed={isNew} onClick={() => change(true)}>I'm new</button>
          <button type="button" aria-pressed={!isNew} onClick={() => change(false)}>I have an account</button>
        </div>
        <h2>{isNew ? 'Create your player' : 'Welcome back!'}</h2>
        <form onSubmit={submit} noValidate>
          <label htmlFor="username">Player name</label>
          <input id="username" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={50} required aria-describedby="name-tip" />
          {isNew && <p className="tip" id="name-tip">Invent one! Don't use your real name.</p>}
          <label htmlFor="password">Password</label>
          <input id="password" name="password" type="password" autoComplete={isNew ? 'new-password' : 'current-password'} maxLength={200} required aria-describedby="password-tip" />
          {isNew && <p className="tip" id="password-tip">8 characters or more. Write it down somewhere safe.</p>}
          {problem && <p className="problem" role="alert">{problem}</p>}
          <button className="button" disabled={busy}>{isNew ? 'Start the adventure' : 'Log in'}</button>
        </form>
      </section>
    </main>
  )
}
