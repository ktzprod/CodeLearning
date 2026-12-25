// Copies Python for the browser next to the website, so no other server is needed.
import { cpSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
// Phones and tablets with an older browser cannot run the new one, and get the old one.
for (const [name, program] of [['pyodide', 'pyodide.asm.mjs'], ['pyodide-old', 'pyodide.asm.js']]) {
  const target = join(root, 'web', 'public', name)
  mkdirSync(target, { recursive: true })
  for (const file of ['pyodide.mjs', program, 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json']) {
    cpSync(join(root, 'node_modules', name, file), join(target, file))
  }
}
