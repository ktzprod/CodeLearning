import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, test } from './helpers'

async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([])
}

test('the login page is accessible', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByLabel('Player name')).toBeVisible()
  await expectAccessible(page)
})

test('the map is accessible', async ({ page, player }) => {
  await player.reach(9)
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Arcade Blob' })).toBeVisible()
  await expectAccessible(page)
})

test('the exercise page is accessible', async ({ page, player }) => {
  await player.open('hello')
  await player.play('print(oops)')
  await expect(player.errorBox).toBeVisible()
  await expectAccessible(page)
})
