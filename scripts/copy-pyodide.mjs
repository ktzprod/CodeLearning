// Copies Python for the browser next to the website, so no other server is needed.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const site = join(root, 'web', 'public', 'pyodide')
rmSync(site, { recursive: true, force: true }) // versions that are no longer used

// Phones and tablets with an older browser cannot run the new one, and get the old one.
for (const [name, program] of [['pyodide', 'pyodide.asm.mjs'], ['pyodide-old', 'pyodide.asm.js']]) {
  const source = join(root, 'node_modules', name)
  // The version is in the address, so browsers can keep the files for good.
  const target = join(site, JSON.parse(readFileSync(join(source, 'package.json'), 'utf8')).version)
  mkdirSync(target, { recursive: true })
  for (const file of ['pyodide.mjs', program, 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json']) {
    cpSync(join(source, file), join(target, file))
    // The server sends the small copy to browsers that can unpack it.
    if (!file.endsWith('.zip')) writeFileSync(join(target, `${file}.gz`), gzipSync(readFileSync(join(source, file))))
  }
}
