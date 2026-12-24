import { useLanguage } from '../i18n'

export function Stars({ count, size = 18 }: { count: number; size?: number }) {
  const { t } = useLanguage()
  return (
    <span className="stars" role="img" aria-label={t.stars(count)} style={{ fontSize: size }}>
      {[1, 2, 3].map((n) => <span key={n} className={n <= count ? 'star on' : 'star'} aria-hidden="true">★</span>)}
    </span>
  )
}
