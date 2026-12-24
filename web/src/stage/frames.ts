import type { Frame, Thing } from '../python/types'
import type { Texts } from '../texts'

const mix = (a: number, b: number, t: number) => a + (b - a) * t

/** The picture between two frames. Things glide; new things simply appear. */
export function between(from: Frame, to: Frame, t: number, longestJump = Infinity): Frame {
  if (t >= 1) return to
  const before = new Map(from.things.map((thing) => [thing.id, thing]))
  const things = to.things.map((thing): Thing => {
    const old = before.get(thing.id)
    if (!old || Math.abs(thing.x - old.x) > longestJump || Math.abs(thing.y - old.y) > longestJump
      || Math.abs(thing.z - old.z) > longestJump) return thing
    return {
      ...thing,
      x: mix(old.x, thing.x, t),
      y: mix(old.y, thing.y, t),
      z: mix(old.z, thing.z, t),
      angle: mix(old.angle, thing.angle, t),
    }
  })
  const camera = {
    x: mix(from.camera.x, to.camera.x, t),
    y: mix(from.camera.y, to.camera.y, t),
    z: mix(from.camera.z, to.camera.z, t),
    target: to.camera.target,
  }
  return { ...to, things, camera }
}

const round = (n: number) => Math.round(n * 100) / 100

/** Words for people who cannot see the stage. */
export function describe(frame: Frame, view: '2d' | '3d', words: Texts['scene']) {
  if (frame.things.length === 0) return words.empty
  const shown = frame.things.slice(0, 12).map((thing) => {
    const name = thing.text || words.painted(thing.color, words.looks[thing.look as keyof typeof words.looks] ?? words.kinds[thing.kind])
    const place = [thing.x, thing.y, ...(view === '3d' ? [thing.z] : [])].map(round).join(', ')
    return words.at(name, place) + (thing.speech ? words.saying(thing.speech) : '')
  })
  const more = frame.things.length - shown.length
  return words.all(shown.join('; '), more)
}
