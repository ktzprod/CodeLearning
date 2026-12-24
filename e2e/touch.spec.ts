import type { Page } from '@playwright/test'
import { expect, test } from './helpers'

// These tests run on a phone and on a tablet. See playwright.config.ts.

async function fits(page: Page) {
  const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(extra).toBeLessThanOrEqual(0)
}

test('every page fits, and buttons are big enough for fingers', async ({ page, player }) => {
  await player.reach(9)
  const pages = { '/': 'Arcade Blob', '/account': 'My account', '/privacy': 'Privacy page', '/learn/jump': 'The perfect jump', '/nowhere': 'This page ran away' }
  for (const [path, heading] of Object.entries(pages)) {
    await page.goto(path)
    await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible()
    await fits(page)
    const small = await page.locator('button:visible, .button-quiet:visible, .pip:visible, select:visible').evaluateAll((all) => all
      .filter((e) => !e.closest('.cm-editor') && e.getBoundingClientRect().height < 36).map((e) => e.outerHTML.slice(0, 80)))
    expect(small).toEqual([])
  }
  await page.context().clearCookies()
  await page.goto('/')
  await page.getByLabel('Under 15').tap()
  await expect(page.getByLabel('My parent or guardian is here')).toBeVisible()
  await fits(page)
})

test('an exercise can be solved with fingers', async ({ page, player }) => {
  await player.open('hello')
  await page.getByRole('button', { name: 'Play', exact: true }).tap()
  await expect(player.output).toHaveText('...')
  await expect(page.locator('.stage')).toBeInViewport({ ratio: 0.9 })
  await player.write('print')
  const symbols = page.getByRole('group', { name: 'Symbols to type' })
  for (const sign of ['(', '"']) await symbols.getByRole('button', { name: sign, exact: true }).tap()
  await page.keyboard.type('Hello, world!')
  await expect(page.getByRole('textbox', { name: 'Python code' })).toHaveText('print("Hello, world!")')
  await page.getByRole('button', { name: 'Check my code' }).tap()
  await expect(player.victory).toBeVisible()
  await fits(page)
  await player.victory.getByRole('link', { name: 'Next exercise' }).tap()
  await expect(page.getByRole('heading', { name: 'A fox on stage' })).toBeVisible()
})

test('a game is played with the buttons on the screen', async ({ page, player }) => {
  await player.open('fox-talks')
  await player.play('cat = Sprite("🐱")\ndef update():\n    if key("right"):\n        cat.x += 5')
  const right = page.getByRole('button', { name: 'right key' })
  await expect(right).toBeInViewport()
  await expect(page.getByText('Click here to use the keys')).toBeHidden()
  await right.dispatchEvent('pointerdown', { pointerId: 1, pointerType: 'touch', isPrimary: true })
  await expect(player.stage).toHaveAccessibleName(/🐱 at [1-9]\d+/)
})

test('the page still scrolls when a finger moves over a 3D stage', async ({ page, player }) => {
  await player.open('hello')
  await expect(page.locator('.stage-3d canvas').last()).toHaveCSS('touch-action', 'pan-y')
})
