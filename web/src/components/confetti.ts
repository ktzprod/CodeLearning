import confetti from 'canvas-confetti'

const colors = ['#ffc82e', '#ff6b57', '#3cb5e6', '#7ccf6a', '#8b5cf6']

export function celebrate(big: boolean) {
  const base = { colors, disableForReducedMotion: true, zIndex: 100 }
  confetti({ ...base, particleCount: big ? 160 : 70, spread: big ? 100 : 65, origin: { y: 0.65 } })
  if (big) {
    confetti({ ...base, particleCount: 80, angle: 60, spread: 60, origin: { x: 0, y: 0.8 } })
    confetti({ ...base, particleCount: 80, angle: 120, spread: 60, origin: { x: 1, y: 0.8 } })
  }
}
