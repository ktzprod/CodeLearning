/// <reference lib="webworker" />
// Runs Python away from the page, so a learner's endless loop never freezes it.
import messagesSource from '../../../runtime/messages.py?raw'
import runnerSource from '../../../runtime/runner.py?raw'
import stageSource from '../../../runtime/stage.py?raw'
import type { Reply, Request } from './types'

type PythonModule = {
  run_json(code: string, language: string, scene: string): string
  tick_json(keys: string): string
  check_json(code: string, check: string, language: string): string
}

const reply = (message: Reply) => self.postMessage(message)

async function start(): Promise<PythonModule> {
  const base = new URL('/pyodide/', self.location.origin).href
  const { loadPyodide } = await import(/* @vite-ignore */ `${base}pyodide.mjs`)
  const pyodide = await loadPyodide({ indexURL: base })
  pyodide.FS.writeFile('messages.py', messagesSource)
  pyodide.FS.writeFile('stage.py', stageSource)
  pyodide.FS.writeFile('runner.py', runnerSource)
  const runner = pyodide.pyimport('runner')
  // Exercises never need the network, so take it away from learners' programs.
  // The server's Content-Security-Policy blocks other websites as well.
  for (const name of ['fetch', 'XMLHttpRequest', 'WebSocket', 'WebSocketStream', 'WebTransport', 'EventSource', 'importScripts', 'caches', 'Worker']) {
    Object.defineProperty(self, name, { value: undefined, configurable: false })
  }
  return runner
}

const python = start()
python.then(
  () => reply({ ready: true }),
  (error) => reply({ failed: String(error) }),
)

self.onmessage = async ({ data }: MessageEvent<Request>) => {
  const runner = await python
  const result =
    data.kind === 'run' ? runner.run_json(data.code, data.language, data.scene)
    : data.kind === 'tick' ? runner.tick_json(JSON.stringify(data.keys))
    : runner.check_json(data.code, data.check, data.language)
  reply({ id: data.id, result })
}
