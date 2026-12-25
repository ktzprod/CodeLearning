import type { Page } from '@playwright/test'
import { expect, test } from './helpers'

test('nothing runs before Play is pressed, not even while writing', async ({ page, player }) => {
  await player.open('fox-talks')
  await player.write('print("not yet")\nfox = Sprite("🐸")')
  await page.waitForTimeout(1500)
  await expect(player.output).toHaveText('Press Play to run your code.')
  await expect(player.stage).toHaveAccessibleName('The stage is empty.')
  await player.play()
  await expect(player.output).toHaveText('not yet')

  // Writing again keeps the old result until the next Play.
  await player.write('print("later")')
  await page.waitForTimeout(1000)
  await expect(player.output).toHaveText('not yet')
  await page.keyboard.press('Control+Enter')
  await expect(player.output).toHaveText('later')
})

test('the big button on the stage plays too', async ({ page, player }) => {
  await player.open('hello')
  await page.getByRole('button', { name: 'Play on the stage' }).click()
  await expect(player.output).toHaveText('...')
  await expect(page.getByRole('button', { name: 'Play on the stage' })).toHaveCount(0)
})

test('Play shows the output and the stage', async ({ player }) => {
  await player.open('fox-talks')
  await player.play()
  await expect(player.stage).toHaveAccessibleName(/🦊 at 0, 0 saying "Hi!"/)
  await player.play('fox = Sprite("🐸", 40, 20)\nfor n in range(3):\n    print("jump", n)')
  await expect(player.output).toHaveText('jump 0\njump 1\njump 2')
  await expect(player.stage).toHaveAccessibleName(/🐸 at 40, 20/)
})

test('a wrong answer gets advice and a right one leads to the next exercise', async ({ page, player }) => {
  await player.open('hello')
  await player.check()
  await expect(player.advice).toContainText('Print exactly: Hello, world!')
  await player.write('print("Hello, world!")')
  await player.check()
  await expect(player.victory).toContainText('You did it!')
  await player.victory.getByRole('link', { name: 'Next exercise' }).click()
  await expect(page.getByRole('heading', { name: 'A fox on stage' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Exercise 1: Say hello, solved' })).toBeVisible()
})

test('Python mistakes show a friendly message and mark the line', async ({ page, player }) => {
  await player.open('hello')
  await player.play('print("one")\nprint(two)')
  await expect(player.errorBox).toContainText('NameError on line 2')
  await expect(player.errorBox).toContainText('Check the spelling')
  await expect(page.locator('.line-error')).toHaveText('print(two)')
  await expect(player.output).toHaveText('one')
  await player.play('print("fixed")')
  await expect(player.errorBox).toHaveCount(0)
  await expect(page.locator('.line-error')).toHaveCount(0)
})

test('an endless loop is stopped and Python recovers', async ({ player }) => {
  await player.open('hello')
  await player.play('while True:\n    pass')
  await expect(player.errorBox).toContainText('never stops')
  await player.play('print("I am back")')
  await expect(player.output).toHaveText('I am back')
  await expect(player.errorBox).toHaveCount(0)
})

test('an endless loop during a check is stopped too', async ({ player }) => {
  await player.open('hello')
  await player.write('while True:\n    pass')
  await player.check()
  await expect(player.advice).toContainText(/never stops|had to restart/)
})

test('the memory window shows the variables', async ({ page, player }) => {
  await player.open('hello')
  await player.play('coins = 7\npet = "Rex"')
  const memory = page.getByRole('region', { name: 'Memory' })
  await expect(memory).toContainText('coins7')
  await expect(memory).toContainText("pet'Rex'")
})

test('the running line is marked while the stage plays', async ({ page, player }) => {
  await player.open('fox-talks')
  // Notes every marked line, because a slow browser can miss one that is marked only for a moment.
  await page.evaluate(() => {
    const seen: string[] = []
    Object.assign(window, { seen })
    new MutationObserver(() => {
      const line = document.querySelector('.line-running')?.textContent
      if (line && line !== seen.at(-1)) seen.push(line)
    }).observe(document.querySelector('.cm-content')!, { subtree: true, childList: true, attributes: true })
  })
  const marked = () => page.evaluate(() => (window as unknown as { seen: string[] }).seen)
  await player.play('fox = Sprite("🦊")\nwait(2)\nfox.say("done")')
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible()
  await expect.poll(marked).toEqual(expect.arrayContaining(['wait(2)', 'fox.say("done")']))
  await expect(page.locator('.line-running')).toHaveCount(0)
  await player.play()
  await expect(page.locator('.line-running')).toHaveText('wait(2)')
})

test('slow motion makes the film longer, and the grid can be hidden', async ({ page, player }) => {
  await player.open('fox-talks')
  await page.getByLabel('Slow motion').check()
  await player.play('fox = Sprite("🦊")\nwait(1)\nfox.move(50, 0)')
  await expect(page.locator('.line-running')).toHaveText('wait(1)')
  await page.waitForTimeout(1500) // at normal speed the fox would have moved by now
  await expect(player.stage).toHaveAccessibleName(/at 0, 0/)
  await expect(player.stage).toHaveAccessibleName(/at 50, 0/)
  const picture = () => player.stage.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
  const withGrid = await picture()
  await page.getByLabel('Grid').uncheck()
  await expect.poll(picture).not.toBe(withGrid)
})

test('code is saved, and can go back to the start', async ({ page, player }) => {
  await player.open('hello')
  const saved = page.waitForResponse((r) => r.url().endsWith('/code') && r.request().method() === 'PUT')
  await player.play('print("keep me")')
  expect((await saved).status()).toBe(204)
  await page.reload()
  await player.play()
  await expect(player.output).toHaveText('keep me')
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Start again' }).click()
  await player.play()
  await expect(player.output).toHaveText('...')
})

test('code is saved when leaving right after typing, also on a slow connection', async ({ page, player }) => {
  await player.open('hello')
  await page.route('**/api/exercises/hello/code', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500))
    await route.continue()
  })
  await player.write('print("quick")')
  await page.getByRole('link', { name: '← Map' }).click()
  await page.getByRole('link', { name: 'Start: Say hello' }).click()
  await player.play()
  await expect(player.output).toHaveText('quick')
})

test('a hint costs one star', async ({ page, player }) => {
  await player.open('hello')
  await page.getByRole('button', { name: 'Give me a hint' }).click()
  await expect(page.getByText('Replace the three dots')).toBeVisible()
  await player.write('print("Hello, world!")')
  await player.check()
  await expect(player.victory.getByRole('img', { name: '2 of 3 stars' })).toBeVisible()
})

test('the solution appears after two tries and leaves one star', async ({ page, player }) => {
  await player.open('hello')
  const solution = page.getByRole('button', { name: 'Show the solution' })
  await expect(solution).toHaveCount(0)
  await player.check()
  await expect(player.advice).toContainText('Print exactly')
  await player.check()
  page.once('dialog', (dialog) => dialog.accept())
  await solution.click()
  await expect(page.getByRole('textbox', { name: 'Python code' })).toContainText('Hello, world!')
  await player.play()
  await expect(player.output).toHaveText('Hello, world!')
  await player.check()
  await expect(player.victory.getByRole('img', { name: '1 of 3 stars' })).toBeVisible()
})

test('programs cannot use the network', async ({ player }) => {
  await player.open('hello')
  await player.play('import js\nprint(js.fetch)')
  await expect(player.output).not.toContainText('function')
  await expect(player.output).toHaveText(/undefined|None/)
})

test('programs cannot reach other websites', async ({ page, player }) => {
  const asked: string[] = []
  page.on('request', (request) => { if (!request.url().startsWith('http://localhost:8123/')) asked.push(request.url()) })
  await player.open('hello')
  for (const attempt of ['js.eval("import(\'https://example.com/x.js\')")', 'js.Worker.new("https://example.com/x.js")', 'js.caches.open("x")']) {
    await player.play(`import js\n${attempt}\nprint("got through")`)
    await expect(player.errorBox).toBeVisible()
    await expect(player.output).not.toContainText('got through')
  }
  expect(asked.filter((url) => url.startsWith('http'))).toEqual([])
})

test('the robot of the first lesson says what is printed', async ({ page, player }) => {
  await player.open('hello')
  await expect(player.stage).toHaveAccessibleName(/saying "Zzz…"/)
  await expect(page.getByLabel('Grid')).not.toBeChecked()
  await player.play('print("Beep")')
  await expect(player.stage).toHaveAccessibleName(/saying "Beep"/)
  await player.play('fox = Sprite("🦊")')
  await expect(player.stage).toHaveAccessibleName(/🦊 at 0, 0, 0/)
})

test('a new program replaces an animation that was interrupted by writing', async ({ page, player }) => {
  await player.open('hello')
  for (const animal of ['🦊', '🐸', '🐼']) {
    await player.play(`star = Sprite("⭐")\nwait(2)\nstar.x = 20\nwait(0.5)`)
    await expect(player.stage).toHaveAccessibleName(/⭐/)
    await player.write(`Sprite("${animal}")`)
    await page.waitForTimeout(2600) // the old animation would have ended by now
    await player.play()
    await expect(player.stage).toHaveAccessibleName(new RegExp(`${animal} at 0, 0, 0`))
  }
})

// A browser that is too old says that this file is not valid, just like here.
const breakPython = (page: Page, files: string) =>
  page.context().route(files, (route) => route.fulfill({ contentType: 'application/wasm', body: 'too new' }))

test('an older browser gets an older Python', async ({ page, player }) => {
  await breakPython(page, '**/pyodide/314.*/pyodide.asm.wasm')
  await player.open('hello')
  await player.play('import sys\nprint(sys.version_info.minor)\nCube(0, 0, 0, 2, "gold", look="robot")')
  await expect(player.output).toHaveText('12')
  await expect(player.stage).toHaveAccessibleName(/gold robot at 0, 0, 0/)
  await player.play('while True: pass')
  await expect(player.errorBox).toContainText('never stops')
  await player.play('print("back")') // it starts again after the endless loop
  await expect(player.output).toHaveText('back', { timeout: 30_000 })
})

test('a browser that cannot run Python at all says so', async ({ page, player }) => {
  await breakPython(page, '**/pyodide/*/pyodide.asm.wasm')
  expect(player.name).toBeTruthy() // signed in
  await page.goto('/learn/hello')
  await expect(page.locator('.console-status')).toContainText('update your browser', { timeout: 30_000 })
  await expect(page.locator('.console-status')).toContainText('Error')
})

test('a Python that never finishes starting is replaced', async ({ page, player }, { project }) => {
  test.skip(project.name !== 'chromium', 'it waits for a minute, and is the same everywhere')
  test.setTimeout(150_000)
  await page.context().route('**/pyodide/314.*/python_stdlib.zip', () => {}) // no answer at all
  await page.goto('/learn/hello')
  await expect(page.locator('.console-status')).toContainText('Starting Python took more than', { timeout: 80_000 })
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeEnabled({ timeout: 30_000 })
  await player.play('import sys\nprint(sys.version_info.minor)')
  await expect(player.output).toHaveText('12')
})

test('the next lesson uses the Python that is already awake', async ({ page, player }) => {
  let starts = 0
  page.on('worker', () => starts++)
  await player.open('hello')
  await player.play('secret = 1\nprint("one")')
  await expect(player.output).toHaveText('one')
  await page.locator('header a[href="/"]').click()
  await page.locator('a[href="/learn/hello"]').first().click()
  await player.play('print("secret" in globals())') // nothing is left of the program before
  await expect(player.output).toHaveText('False')
  expect(starts).toBe(1)
})
