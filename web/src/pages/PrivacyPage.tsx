import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api, type Site } from '../api'
import { LanguageMenu } from '../components/LanguagePicker'
import { useLanguage } from '../i18n'
import { PRIVACY, PRIVACY_DATE } from './privacyTexts'

/** Everybody can read this page, also before joining. */
export function PrivacyPage() {
  const { language, t } = useLanguage()
  const [site, setSite] = useState<Site | null>(null)
  useEffect(() => { api.site().then(setSite, () => {}) }, [])
  const page = PRIVACY[language]
  const date = new Date(`${PRIVACY_DATE}T12:00`).toLocaleDateString(language, { dateStyle: 'long' })

  return (
    <>
      <header className="top">
        <Link className="button-quiet" to="/">{t.back}</Link>
        <p className="brand top-last">Pyxelia</p>
        <LanguageMenu />
      </header>
      <main className="paper">
        <h1>{page.title}</h1>
        <p className="lead">{page.short}</p>
        {site && !(site.owner && site.contact) && <p className="problem">{page.missing}</p>}
        {page.sections(site ?? { owner: '', contact: '', host: '', tunnel: '' }).filter((s) => s.lines.length > 0).map(({ title, lines }) => (
          <section key={title}>
            <h2>{title}</h2>
            <ul>{lines.map((line) => <li key={line}>{withLinks(line)}</li>)}</ul>
          </section>
        ))}
        <p className="tip">{page.updated} {date}</p>
      </main>
    </>
  )
}

const withLinks = (line: string) => line.split(/(https:\/\/\S+)/).map((part) => (
  part.startsWith('https://') ? <a key={part} href={part} rel="noreferrer">{part.replace('https://www.', '')}</a> : part))
