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
  await player.write('print(oops)')
  await expect(player.errorBox).toBeVisible()
  await expectAccessible(page)
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('every page fits and an exercise can be solved', async ({ page, player }) => {
    const fits = async () => {
      const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      expect(extra).toBeLessThanOrEqual(0)
    }
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Suspicious Egg' })).toBeVisible()
    await fits()
    await player.open('hello')
    await fits()
    await player.write('print("Hello, world!")')
    await player.check()
    await expect(player.victory).toBeVisible()
    await fits()
  })
})
