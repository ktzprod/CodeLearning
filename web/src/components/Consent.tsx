import { useState } from 'react'
import type { Consent } from '../api'
import { useLanguage } from '../i18n'

/** Asks for an age group and an agreement. Learners under 15 agree together with a parent. */
export function ConsentFields({ onChange }: { onChange: (consent: Consent | null) => void }) {
  const { t } = useLanguage()
  const [who, setWho] = useState<Consent | null>(null)
  const [agreed, setAgreed] = useState(false)
  const choose = (next: Consent) => { setWho(next); setAgreed(false); onChange(null) }
  return (
    <fieldset className="consent">
      <legend>{t.howOld}</legend>
      <div className="consent-ages">
        <label><input type="radio" name="age" checked={who === 'parent'} onChange={() => choose('parent')} /> {t.under15}</label>
        <label><input type="radio" name="age" checked={who === 'self'} onChange={() => choose('self')} /> {t.over15}</label>
      </div>
      {who && (
        <label className="consent-agree">
          <input type="checkbox" checked={agreed} onChange={(e) => { setAgreed(e.target.checked); onChange(e.target.checked ? who : null) }} />
          <span>{who === 'parent' ? t.parentAgrees : t.iAgree}</span>
        </label>
      )}
      <a href="/privacy" target="_blank" rel="noreferrer">{t.readPrivacy}</a>
    </fieldset>
  )
}
