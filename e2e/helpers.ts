import { test as base, expect, type Page } from '@playwright/test'

export const PASSWORD = 'banana-split'
let counter = 0

/** A new player name for every use, also across parallel workers. */
export const newName = () => `t${process.pid.toString(36)}${(counter++).toString(36)}${Date.now().toString(36).slice(-5)}`

type ExerciseInfo = { id: string; title: string; view: '2d' | '3d'; stars: number }
type ChapterInfo = { number: number; title: string; unlocked: boolean; complete: boolean; loot: { name: string }; exercises: ExerciseInfo[] }

export class Player {
  constructor(readonly page: Page, readonly name = '') {}

  async chapters(): Promise<ChapterInfo[]> {
    return (await (await this.page.request.get('/api/me')).json()).chapters
  }

  /** Finish earlier chapters through the server, to test a later one directly. */
  async reach(chapter: number) {
    for (const { number, exercises } of await this.chapters()) {
      if (number >= chapter) break
      for (const { id } of exercises) {
        const answer = await this.page.request.post(`/api/exercises/${id}/complete`, { data: { code: '' } })
        expect(answer.ok()).toBe(true)
      }
    }
  }

  async open(id: string) {
    await this.page.goto(`/learn/${id}`)
    await expect(this.page.getByRole('button', { name: 'Check my code' })).toBeEnabled({ timeout: 30_000 })
  }

  async write(code: string) {
    const editor = this.page.getByRole('textbox', { name: /Python/ }) // in every language
    // The editor listens to Android keyboards in another way, which fill() does not imitate.
    if (await this.page.evaluate(() => navigator.userAgent.includes('Android'))) {
      await editor.press('Control+A')
      await this.page.keyboard.insertText(code)
    } else {
      // In Safari, fill() can lose its selection when an animation marks another line at that
      // moment, and would add to the old text. An empty editor has nothing to select.
      await expect(async () => {
        await editor.fill('')
        await expect(editor.locator('.cm-line')).toHaveText([''], { timeout: 500 })
      }).toPass()
      await editor.fill(code)
    }
  }

  /** Write a program and press Play. Without code, play what is there. */
  async play(code?: string) {
    if (code !== undefined) await this.write(code)
    await this.page.getByRole('button', { name: 'Play', exact: true }).click()
  }

  check() {
    return this.page.getByRole('button', { name: 'Check my code' }).click()
  }

  get output() { return this.page.getByTestId('output') }
  get stage() { return this.page.getByTestId('stage') }
  get advice() { return this.page.getByTestId('advice') }
  get errorBox() { return this.page.getByRole('alert') }
  get victory() { return this.page.getByRole('dialog') }
}

/** `player` is a new learner who is already logged in. */
export const test = base.extend<{ player: Player }>({
  player: async ({ page }, use) => {
    const name = newName()
    const answer = await page.request.post('/api/signup', { data: { username: name, password: PASSWORD, consent: 'self' } })
    expect(answer.status()).toBe(201)
    await use(new Player(page, name))
  },
})

export { expect }
