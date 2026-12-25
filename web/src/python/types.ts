export type Thing = {
  id: number
  kind: 'sprite' | 'box' | 'label' | 'cube' | 'ball' | 'thing'
  x: number
  y: number
  z: number
  w: number
  h: number
  d: number
  angle: number
  color: string
  text: string
  /** The model or material of a cube or ball, such as spaceship. Empty for a plain one. */
  look: string
  speech: string
}

/** Sparks that fly once. */
export type Burst = { id: number; x: number; y: number; z: number; size: number; color: string }

export type Frame = {
  bursts: Burst[]
  things: Thing[]
  camera: { x: number; y: number; z: number; target: [number, number, number] }
  background: string
  seconds: number
  line: number | null
}

export type PythonError = { type: string; message: string; hint: string; line: number | null }
export type Variable = { name: string; value: string; type: string }

export type RunResult = {
  output: string
  error: PythonError | null
  frames: Frame[]
  variables: Variable[]
  live: boolean
}

export type TickResult = {
  output: string
  error: PythonError | null
  frame: Frame | null
  variables: Variable[]
}

export type Verdict = { passed: boolean; message: string }

export type Request =
  | { id: number; kind: 'run'; code: string; language: string; scene: string }
  | { id: number; kind: 'tick'; keys: string[] }
  /** Always the first message. The old Python is for browsers that cannot run the new one. */
  | { kind: 'start'; old: boolean }
  | { id: number; kind: 'check'; code: string; check: string; language: string }

export type Reply = { ready: true } | { failed: string } | { id: number; result: string }
