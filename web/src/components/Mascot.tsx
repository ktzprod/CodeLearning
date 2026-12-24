export type Mood = 'happy' | 'party' | 'oops' | 'sleepy'

const FORMS = [
  { from: 0, name: 'Suspicious Egg', line: 'Something in here wants to learn Python.' },
  { from: 1, name: 'Wobbly Blob', line: 'It hatched! It has no idea what legs are.' },
  { from: 4, name: 'Blob With Legs', line: 'It found legs. It still falls over.' },
  { from: 7, name: 'Arcade Blob', line: 'It refuses to take off the headphones.' },
  { from: 11, name: 'Jungle Blob', line: 'It wears a leaf. It calls it fashion.' },
  { from: 14, name: 'Astro Blob', line: 'It packed 40 sandwiches for space.' },
  { from: 20, name: 'Grand Blob of 3D', line: 'All bow before the blob!' },
]

/** The mascot grows with the number of finished chapters. */
export function formOf(chapters: number) {
  let level = 0
  FORMS.forEach((form, index) => { if (chapters >= form.from) level = index })
  return { level, next: FORMS[level + 1]?.from ?? null, ...FORMS[level] }
}

const INK = '#1b2140'

function Eye({ x, mood }: { x: number; mood: Mood }) {
  if (mood === 'sleepy') return <path d={`M${x - 9} 92q9 7 18 0`} className="stroke" />
  if (mood === 'party') return <path d={`M${x - 9} 95q9 -14 18 0`} className="stroke" />
  return (
    <g className="blink">
      <circle cx={x} cy={90} r={13} fill="#fff" />
      <circle cx={x + (x < 100 ? 3 : -3)} cy={mood === 'oops' ? 85 : 92} r={6.5} fill={INK} />
    </g>
  )
}

const MOUTHS: Record<Mood, string> = {
  happy: 'M84 116q16 15 32 0',
  party: 'M82 112q18 30 36 0z',
  oops: 'M86 124q7 -10 14 0t14 0',
  sleepy: 'M94 118q6 5 12 0',
}

export function Mascot({ chapters, mood = 'happy', size = 160 }: { chapters: number; mood?: Mood; size?: number }) {
  const { level, name } = formOf(chapters)
  return (
    <svg className={`mascot mascot-${mood}`} viewBox="0 0 200 200" width={size} height={size} role="img" aria-label={`Your mascot, the ${name}`}>
      <ellipse cx="100" cy="184" rx="58" ry="8" fill={INK} opacity=".16" />
      <g className="mascot-body">
        {level === 6 && <path d="M52 96Q14 170 34 182H166Q186 170 148 96Z" fill="#8b5cf6" />}
        {level >= 2 && (
          <g className="legs" fill="none" stroke="#d9432f" strokeWidth="9" strokeLinecap="round">
            <path d="M80 154v24h-9" />
            <path d="M120 154v24h9" />
          </g>
        )}
        {level === 0 ? (
          <>
            <path d="M100 38C62 38 46 104 46 134c0 32 24 46 54 46s54-14 54-46c0-30-16-96-54-96Z" fill="#fff4d6" />
            <g fill="#ff9d8a"><circle cx="72" cy="140" r="10" /><circle cx="128" cy="72" r="8" /><circle cx="130" cy="146" r="12" /><circle cx="78" cy="66" r="6" /></g>
            <path d="M60 106l12-10 12 11 13-11 13 11 12-11 14 10" className="stroke" />
          </>
        ) : (
          <path d="M100 44C60 44 42 86 42 124c0 32 22 40 58 40s58-8 58-40c0-38-18-80-58-80Z" fill="#ff6b57" />
        )}
        {level === 0
          ? <g><circle cx="84" cy="120" r="5" fill={INK} /><circle cx="116" cy="120" r="5" fill={INK} /></g>
          : <>
              <path d="M62 78q8-18 24-23" fill="none" stroke="#fff" strokeOpacity=".55" strokeWidth="7" strokeLinecap="round" />
              <Eye x={78} mood={mood} />
              <Eye x={122} mood={mood} />
              <path d={MOUTHS[mood]} className="stroke" fill={mood === 'party' ? '#7a1f2b' : 'none'} />
            </>}
        {level === 3 && (
          <g>
            <path d="M44 96C40 26 160 26 156 96" fill="none" stroke="#2196d3" strokeWidth="9" />
            <rect x="32" y="84" width="19" height="36" rx="8" fill="#ffc82e" /><rect x="149" y="84" width="19" height="36" rx="8" fill="#ffc82e" />
          </g>
        )}
        {level === 4 && (
          <g fill="#3fae5f">
            <path d="M100 50C70 40 58 18 62 6c20 0 38 16 38 44Z" /><path d="M100 50c30-10 42-32 38-44-20 0-38 16-38 44Z" fill="#2f8f4d" /><path d="M100 50C88 30 92 8 100 0c8 8 12 30 0 50Z" fill="#6fd07f" />
          </g>
        )}
        {level === 5 && (
          <g>
            <circle cx="100" cy="92" r="66" fill="#bfe6ff" fillOpacity=".3" stroke="#eef4ff" strokeWidth="7" />
            <path d="M58 62q12-20 30-24" fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" />
            <path d="M100 26V8" stroke="#eef4ff" strokeWidth="5" /><circle cx="100" cy="7" r="6" fill="#ffc82e" />
          </g>
        )}
        {level === 6 && (
          <g>
            <path d="M62 54 56 14l24 18L100 6l20 26 24-18-6 40Z" fill="#ffc82e" stroke="#e0a400" strokeWidth="3" strokeLinejoin="round" />
            <circle cx="100" cy="38" r="6" fill="#3cb5e6" />
          </g>
        )}
      </g>
    </svg>
  )
}
