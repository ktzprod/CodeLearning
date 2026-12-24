export function Stars({ count, size = 18 }: { count: number; size?: number }) {
  return (
    <span className="stars" role="img" aria-label={`${count} of 3 stars`} style={{ fontSize: size }}>
      {[1, 2, 3].map((n) => <span key={n} className={n <= count ? 'star on' : 'star'} aria-hidden="true">★</span>)}
    </span>
  )
}
