/// <reference lib="webworker" />
// Runs Python away from the page, so a learner's endless loop never freezes it.
import { version as newest } from 'pyodide/package.json'
import { version as older } from '../../../node_modules/pyodide-old/package.json'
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

/** Pyodide only whispers when a browser cannot run it, and then waits forever. */
function noticeFailure() {
  return new Promise<never>((_, reject) => {
    const warn = console.warn
    let failed = false
    console.warn = (...words: unknown[]) => {
      warn(...words)
      if (failed) reject(new Error(String(words[0]))) // the second warning has the reason
      failed ||= String(words[0]).includes('wasm instantiation failed')
    }
    // Some browsers accept the program but never finish starting it.
    for (const name of ['instantiate', 'instantiateStreaming'] as const) {
      const original = WebAssembly[name] as (...all: unknown[]) => Promise<WebAssembly.WebAssemblyInstantiatedSource>
      if (!original) continue
      Object.assign(WebAssembly, { [name]: async (...all: unknown[]) => {
        // Pyodide also loads tiny helpers, which say nothing about Python itself.
        if (all[0] instanceof WebAssembly.Module || (all[0] instanceof Uint8Array && all[0].length < 100_000)) return original.apply(WebAssembly, all)
        const done = await original.apply(WebAssembly, all) // downloads it too, which may take long
        setTimeout(() => reject(new Error('Starting Python took more than 60 seconds')), 60_000)
        return done
      } })
    }
  })
}

async function start(old: boolean): Promise<PythonModule> {
  const base = new URL(`/pyodide/${old ? older : newest}/`, self.location.origin).href
  const { loadPyodide } = await import(/* @vite-ignore */ `${base}pyodide.mjs`)
  const pyodide = await Promise.race([loadPyodide({ indexURL: base }), noticeFailure()])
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

let python: Promise<PythonModule>

self.onmessage = async ({ data }: MessageEvent<Request>) => {
  if (data.kind === 'start') {
    python = start(data.old)
    python.then(
      () => reply({ ready: true }),
      (error) => reply({ failed: String(error) }),
    )
    return
  }
  const runner = await python
  const result =
    data.kind === 'run' ? runner.run_json(data.code, data.language, data.scene)
    : data.kind === 'tick' ? runner.tick_json(JSON.stringify(data.keys))
    : runner.check_json(data.code, data.check, data.language)
  reply({ id: data.id, result })
}
