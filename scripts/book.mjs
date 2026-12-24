// Makes a PDF of all lessons in each language, to read and review them without playing.
// It holds the solutions, so it is for teachers and parents. Usage: npm run book [-- fr en es]
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium } from '@playwright/test'
import { marked } from 'marked'

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))
const OUT = join(ROOT, 'books')
const PORT = 8125
const PAGES = 6 // exercises that are photographed at the same time
const GAME_SECONDS = 2.5

const WORDS = {
  en: {
    title: 'All the courses', intro: 'Every lesson, its first code, a hint, the solution and a picture of the stage after the solution. Each exercise has a number, such as 3.2, to use in your feedback. Keep this book away from learners: it has all the answers!',
    contents: 'Contents', chapter: 'Chapter', first: 'First code', hint: 'Hint', solution: 'Solution', output: 'Output', notes: 'My notes', chapters: 'chapters', exercises: 'exercises', loot: 'Loot:',
  },
  fr: {
    title: 'Tous les cours', intro: "Chaque leçon, son code de départ, un indice, la solution et une image de la scène après la solution. Chaque exercice a un numéro, comme 3.2, à utiliser dans tes retours. Garde ce livre loin des élèves\u00a0: il contient toutes les réponses\u00a0!",
    contents: 'Sommaire', chapter: 'Chapitre', first: 'Code de départ', hint: 'Indice', solution: 'Solution', output: 'Résultat', notes: 'Mes notes', chapters: 'chapitres', exercises: 'exercices', loot: 'Trésor\u00a0:',
  },
  es: {
    title: 'Todos los cursos', intro: 'Cada lección, su primer código, una pista, la solución y una imagen del escenario después de la solución. Cada ejercicio tiene un número, como 3.2, para usarlo en tus comentarios. Guarda este libro lejos de los alumnos: ¡tiene todas las respuestas!',
    contents: 'Índice', chapter: 'Capítulo', first: 'Primer código', hint: 'Pista', solution: 'Solución', output: 'Resultado', notes: 'Mis notas', chapters: 'capítulos', exercises: 'ejercicios', loot: 'Tesoro:',
  },
}

const escape = (text) => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

/** Python with coloured comments, words and keywords. */
function code(source) {
  const token = /(#.*)|("(?:[^"\\\n]|\\.)*")|\b(def|class|if|elif|else|for|while|in|return|import|and|or|not|global|True|False|None)\b/g
  let html = ''
  let at = 0
  for (const match of source.matchAll(token)) {
    const kind = match[1] ? 'c' : match[2] ? 's' : 'k'
    html += `${escape(source.slice(at, match.index))}<i class="${kind}">${escape(match[0])}</i>`
    at = match.index + match[0].length
  }
  return `<pre><code>${html}${escape(source.slice(at))}</code></pre>`
}
marked.use({ renderer: { code: ({ text }) => code(text) } })

async function waitForServer(url) {
  for (let i = 0; i < 100; i++) {
    if (await fetch(url).then((r) => r.status === 401, () => false)) return
    await new Promise((resolve) => setTimeout(resolve, 200))
  }
  throw new Error('The server did not start')
}

/** Everything about one exercise, with a picture of the stage after its solution. */
async function photograph(page, id, language) {
  const read = async (method, path) => (await page.request[method](`/api/exercises/${id}${path}?lang=${language}`)).json()
  const exercise = await read('get', '')
  const { hint } = await read('post', '/hint')
  const { solution } = await read('post', '/solution')
  await page.goto(`/learn/${id}`)
  const play = page.locator('.play:not(.play-stop)')
  await page.locator('.play:enabled').waitFor({ timeout: 60_000 })
  await page.locator('.cm-content').fill(solution)
  await page.locator('.play:enabled').click()
  const stage = page.locator('.stage')
  if (/^def update\(/m.test(solution)) {
    await page.locator('.game-keys').waitFor()
    await stage.focus()
    await page.waitForTimeout(GAME_SECONDS * 1000)
  } else {
    await play.and(page.locator(':enabled')).waitFor({ timeout: 60_000 })
    await page.waitForTimeout(700) // the last glide
  }
  const broken = await page.locator('.python-error').count()
  if (broken) throw new Error(`The solution of ${id} (${language}) shows an error`)
  const picture = (await stage.screenshot({ type: 'jpeg', quality: 82 })).toString('base64')
  const output = await page.getByTestId('output').evaluate((e) => (e.querySelector('.quiet') ? '' : e.textContent))
  return { ...exercise, hint, solution, picture, output }
}

function bookHtml(language, chapters, exercises) {
  const w = WORDS[language]
  const font = (path) => `<link rel="stylesheet" href="${pathToFileURL(join(ROOT, 'node_modules', path)).href}">`
  const number = (chapter, index) => `${chapter.number}.${index + 1}`
  return `<!doctype html><html lang="${language}"><head><meta charset="utf-8"><title>CodeLearning - ${w.title}</title>
${font('@fontsource-variable/bricolage-grotesque/index.css')}${font('@fontsource-variable/jetbrains-mono/index.css')}
${font('@fontsource/atkinson-hyperlegible/400.css')}${font('@fontsource/atkinson-hyperlegible/700.css')}
<style>
  * { box-sizing: border-box; }
  body { margin: 0; color: #1b2140; font: 10.5pt/1.45 'Atkinson Hyperlegible', sans-serif; }
  h1, h2, h3, h4 { font-family: 'Bricolage Grotesque Variable', sans-serif; line-height: 1.1; margin: 0; }
  p { margin: 0 0 7pt; } a { color: inherit; text-decoration: none; }
  code, pre { font-family: 'JetBrains Mono Variable', monospace; font-variant-ligatures: none; }
  p code, li code { background: #f0ece0; border-radius: 3pt; padding: 0 3pt; font-size: 9.5pt; }
  pre { overflow: hidden; margin: 0 0 8pt; background: #f6f4ec; border-radius: 6pt; padding: 7pt 9pt; font-size: 8.6pt; line-height: 1.45; white-space: pre-wrap; overflow-wrap: anywhere; }
  pre i { font-style: normal; } .c { color: #667; } .s { color: #2c6e1f; } .k { color: #b3341f; }
  .cover { height: 255mm; display: flex; flex-direction: column; justify-content: center; }
  .cover b { font: 800 16pt 'Bricolage Grotesque Variable'; } .cover h1 { font-size: 46pt; margin: 8pt 0 16pt; }
  .cover p { font-size: 13pt; max-width: 135mm; }
  .contents { break-before: page; columns: 2; column-gap: 12mm; } .contents h2 { column-span: all; font-size: 24pt; margin-bottom: 12pt; }
  .contents { font-size: 9.5pt; line-height: 1.35; } .contents section { break-inside: avoid; margin-bottom: 7pt; } .contents h3 { font-size: 12pt; margin-bottom: 2pt; }
  .contents a { display: block; }
  .chapter { break-before: page; border-bottom: 3pt solid #ffc82e; padding-bottom: 9pt; margin-bottom: 14pt; }
  .chapter small { font-size: 11pt; font-weight: 600; color: #515a80; } .chapter h2 { font-size: 27pt; margin: 3pt 0 6pt; }
  .exercise + .exercise { break-before: page; }
  .exercise h3 { font-size: 18pt; margin-bottom: 9pt; } .exercise h3 span { color: #b3341f; }
  h4 { font-size: 11pt; margin: 10pt 0 4pt; break-after: avoid; }
  .side { float: right; width: 74mm; margin: 0 0 8pt 8mm; } .side img { width: 100%; border-radius: 6pt; display: block; }
  .side pre { margin-top: 6pt; }
  .codes { display: grid; grid-template-columns: 1fr 1fr; gap: 0 6mm; clear: both; } .codes.wide pre { font-size: 7.3pt; } .codes.long { grid-template-columns: 1fr; }
  .notes { break-inside: avoid; margin-top: 8pt; border: 1pt solid #b9b6aa; border-radius: 6pt; padding: 6pt 9pt; height: 34mm; }
  .notes h4 { margin: 0; color: #515a80; }
</style></head><body>
<div class="cover"><b>CodeLearning</b><h1>${w.title}</h1><p>${chapters.length} ${w.chapters}, ${exercises.size} ${w.exercises}</p><p>${w.intro}</p></div>
<div class="contents"><h2>${w.contents}</h2>${chapters.map((c) => `<section><h3>${c.number}. ${escape(c.title)}</h3>${
  c.exercises.map((e, i) => `<a href="#${e.id}">${number(c, i)} ${escape(e.title)}</a>`).join('')}</section>`).join('')}</div>
${chapters.map((c) => `<div class="chapter"><small>${w.chapter} ${c.number}</small><h2>${escape(c.title)}</h2>
  ${escape(c.summary)} ${w.loot} ${c.loot.emoji} ${escape(c.loot.name)}</div>${c.exercises.map((listed, i) => {
    const e = exercises.get(listed.id)
    const longest = Math.max(...`${e.starter}\n${e.solution}`.split('\n').map((line) => line.length))
    return `<article class="exercise" id="${e.id}"><h3><span>${number(c, i)}</span> ${escape(e.title)}</h3>
      <div class="side"><img src="data:image/jpeg;base64,${e.picture}" alt="">${e.output.trim() ? `<h4>${w.output}</h4><pre>${escape(e.output.trim().split('\n').slice(0, 12).join('\n'))}</pre>` : ''}</div>
      ${marked.parse(e.text)}
      <h4>${w.hint}</h4>${marked.parseInline(escape(e.hint))}
      <div class="codes ${longest > 80 ? 'long' : longest > 42 ? 'wide' : ''}"><div><h4>${w.first}</h4>${code(e.starter.trim())}</div><div><h4>${w.solution}</h4>${code(e.solution.trim())}</div></div>
      <div class="notes"><h4>${w.notes} ${number(c, i)}</h4></div></article>`
  }).join('')}`).join('')}
</body></html>`
}

async function makeBook(browser, language, folder) {
  const file = join(folder, `${language}.html`)
  const context = await browser.newContext({ baseURL: `http://localhost:${PORT}`, locale: language, viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 })
  await context.request.post('/api/signup', { data: { username: `book-${language}`, password: `book-${process.pid}-${Date.now()}`, consent: 'self' } })
  const { chapters } = await (await context.request.get(`/api/me?lang=${language}`)).json()
  const ids = chapters.flatMap((c) => c.exercises.map((e) => e.id))
  for (const id of ids) await context.request.post(`/api/exercises/${id}/complete`, { data: { code: '' } })

  const exercises = new Map()
  const queue = [...ids]
  await Promise.all(Array.from({ length: PAGES }, async () => {
    const page = await context.newPage()
    for (let id = queue.shift(); id; id = queue.shift()) exercises.set(id, await photograph(page, id, language))
    await page.close()
  }))

  writeFileSync(file, bookHtml(language, chapters, exercises))
  const page = await context.newPage()
  await page.goto(pathToFileURL(file).href)
  await page.evaluate(() => document.fonts.ready)
  const path = join(OUT, `CodeLearning-${language}.pdf`)
  await page.pdf({
    path, format: 'A4', printBackground: true, outline: true, tagged: true, displayHeaderFooter: true,
    headerTemplate: '<span></span>',
    footerTemplate: '<div style="width:100%;text-align:center;font:8px sans-serif;color:#515a80"><span class="pageNumber"></span></div>',
    margin: { top: '14mm', bottom: '16mm', left: '16mm', right: '16mm' },
  })
  await context.close()
  console.log(path)
}

const languages = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(WORDS)
const unknown = languages.filter((language) => !WORDS[language])
if (unknown.length) throw new Error(`Unknown language: ${unknown.join(', ')}. Use ${Object.keys(WORDS).join(', ')}.`)

const folder = mkdtempSync(join(tmpdir(), 'codelearning-book-'))
mkdirSync(OUT, { recursive: true })
// A server and a database of its own, so nobody's progress changes.
const server = spawn(
  'uv', ['run', '--directory', join(ROOT, 'server'), 'python', '-m', 'uvicorn', 'app.main:app', '--port', String(PORT), '--log-level', 'error'],
  { stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, CODELEARNING_DB: join(folder, 'book.db') } },
)
// With a graphics card, the pictures show the full 3D scenes.
const browser = await chromium.launch({ args: ['--ignore-gpu-blocklist', '--enable-gpu', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : [])] })
try {
  await waitForServer(`http://localhost:${PORT}/api/me`)
  for (const language of languages) await makeBook(browser, language, folder)
} finally {
  await browser.close()
  if (process.platform === 'win32') await new Promise((done) => spawn('taskkill', ['/pid', String(server.pid), '/t', '/f'], { stdio: 'ignore' }).on('exit', done))
  else server.kill()
  rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
}
