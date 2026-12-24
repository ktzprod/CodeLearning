import { expect, newName, PASSWORD, test } from './helpers'

test('a new learner signs up, logs out and logs in again', async ({ page }) => {
  const name = newName()
  await page.goto('/')
  await page.getByLabel('Player name').fill(name)
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Start the adventure' }).click()
  await expect(page.getByRole('heading', { name: 'Suspicious Egg' })).toBeVisible()
  await expect(page.getByText(name)).toBeVisible()

  await page.getByRole('button', { name: 'Log out' }).click()
  await expect(page.getByRole('heading', { name: 'Create your player' })).toBeVisible()

  await page.getByRole('button', { name: 'I have an account' }).click()
  await page.getByLabel('Player name').fill(name)
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Log in' }).click()
  await expect(page.getByText(name)).toBeVisible()

  await page.reload()
  await expect(page.getByText(name)).toBeVisible()
})

test('mistakes in the form are explained', async ({ page, player }) => {
  await page.context().clearCookies()
  await page.goto('/')
  const send = page.getByRole('button', { name: 'Start the adventure' })
  await page.getByLabel('Player name').fill('a b')
  await page.getByLabel('Password').fill(PASSWORD)
  await send.click()
  await expect(page.getByRole('alert')).toContainText('3 to 20 letters')

  await page.getByLabel('Player name').fill(player.name)
  await page.getByLabel('Password').fill('short')
  await send.click()
  await expect(page.getByRole('alert')).toContainText('at least 8 characters')

  await page.getByLabel('Password').fill(PASSWORD)
  await send.click()
  await expect(page.getByRole('alert')).toContainText('already taken')

  await page.getByRole('button', { name: 'I have an account' }).click()
  await page.getByLabel('Password').fill('not my password')
  await page.getByRole('button', { name: 'Log in' }).click()
  await expect(page.getByRole('alert')).toContainText('do not match')
})

test('lessons ask visitors to log in, then open', async ({ page, player }) => {
  await page.context().clearCookies()
  await page.goto('/learn/hello')
  await page.getByRole('button', { name: 'I have an account' }).click()
  await page.getByLabel('Player name').fill(player.name)
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Log in' }).click()
  await expect(page.getByRole('heading', { name: 'Say hello' })).toBeVisible()
})

test('a broken connection is explained and can be retried', async ({ page, player }) => {
  await page.route('**/api/me?*', (route) => route.abort())
  await page.goto('/')
  await expect(page.getByRole('alert')).toContainText('cannot reach the server')
  await page.unroute('**/api/me?*')
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByText(player.name)).toBeVisible()
})
