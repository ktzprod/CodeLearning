import { useLanguage } from '../i18n'
import { LANGUAGES, type Language } from '../texts'

/** Big buttons for the first page. Each language is written in its own words. */
export function LanguageButtons() {
  const { language, setLanguage, t } = useLanguage()
  return (
    <div className="languages" role="group" aria-label={t.language}>
      {LANGUAGES.map(({ id, name }) => (
        <button key={id} type="button" lang={id} aria-pressed={id === language} onClick={() => setLanguage(id)}>{name}</button>
      ))}
    </div>
  )
}

/** A small menu for the top of the map. */
export function LanguageMenu() {
  const { language, setLanguage, t } = useLanguage()
  return (
    <select className="language-menu" aria-label={t.language} value={language} onChange={(e) => setLanguage(e.target.value as Language)}>
      {LANGUAGES.map(({ id, name }) => <option key={id} value={id} lang={id}>{name}</option>)}
    </select>
  )
}
