import { expect, newName, PASSWORD, test } from './helpers'

test('a new learner signs up, logs out and logs in again', async ({ page }) => {
  const name = newName()
  await page.goto('/')
  await page.getByLabel('Player name').fill(name)
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Start the adventure' }).click()
  await expect(page.getByRole('alert')).toContainText('tick the box')
  await page.getByLabel('Under 15').check()
  await page.getByLabel('My parent or guardian is here').check()
  await page.getByLabel('15 or older').check() // another age needs its own agreement
  await expect(page.getByLabel('I read the privacy page')).not.toBeChecked()
  await page.getByLabel('Under 15').check()
  await page.getByLabel('My parent or guardian is here').check()
  await page.getByRole('button', { name: 'Start the adventure' }).click()
  await expect(page.getByRole('heading', { name: 'Suspicious Egg' })).toBeVisible()
  await expect(page.getByRole('link', { name })).toBeVisible()

  await page.getByRole('button', { name: 'Log out' }).click()
  await expect(page.getByRole('heading', { name: 'Create your player' })).toBeVisible()

  await page.getByRole('button', { name: 'I have an account' }).click()
  await page.getByLabel('Player name').fill(name)
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Log in' }).click()
  await expect(page.getByRole('link', { name })).toBeVisible()

  await page.reload()
  await expect(page.getByRole('link', { name })).toBeVisible()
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

  await page.getByLabel('15 or older').check()
  await page.getByLabel('I read the privacy page').check()
  await page.getByLabel('Password').fill('12345678')
  await send.click()
  await expect(page.getByRole('alert')).toContainText('too easy to guess')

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
  await expect(page.getByRole('link', { name: player.name })).toBeVisible()
})

test('everybody can read the privacy page, in their language', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Under 15').check()
  const [privacy] = await Promise.all([page.waitForEvent('popup'), page.getByRole('link', { name: 'Read the privacy page' }).click()])
  await expect(privacy.getByRole('heading', { name: 'Privacy page' })).toBeVisible()
  await expect(privacy.getByText('has not filled in their name')).toBeVisible()
  await privacy.getByRole('combobox', { name: 'Language' }).selectOption('Français')
  await expect(privacy.getByRole('heading', { name: 'Moins de 15 ans' })).toBeVisible()
  await privacy.route('**/api/site', (route) => route.fulfill({ json: { invites: false, owner: 'Someone', contact: 'hello@example.com', host: 'A host', tunnel: 'A tunnel' } }))
  await privacy.reload()
  await expect(privacy.getByText('Someone gère ce site')).toBeVisible()
  await expect(privacy.getByText('hello@example.com')).toBeVisible()
  await expect(privacy.getByText('A tunnel, une entreprise américaine')).toBeVisible()
})

test('an invitation code is asked when the site needs one', async ({ page }) => {
  await page.route('**/api/site', (route) => route.fulfill({ json: { invites: true, owner: '', contact: '', host: '', tunnel: '' } }))
  await page.route('**/api/signup', (route) => {
    expect(route.request().postDataJSON()).toMatchObject({ invite: 'ABCDE-FGHJK', consent: 'parent' })
    return route.fulfill({ status: 403, json: { detail: 'bad_invite' } })
  })
  await page.goto('/')
  await page.getByLabel('Player name').fill(newName())
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByLabel('Invitation code').fill('ABCDE-FGHJK')
  await page.getByLabel('Under 15').check()
  await page.getByLabel('My parent or guardian is here').check()
  await page.getByRole('button', { name: 'Start the adventure' }).click()
  await expect(page.getByRole('alert')).toContainText('invitation code does not work')
})

test('a changed privacy page asks for a new agreement', async ({ page, player }) => {
  let agreed = false
  await page.route('**/api/me?*', async (route) => {
    const answer = await route.fetch()
    await route.fulfill({ response: answer, json: { ...await answer.json(), consent_needed: !agreed } })
  })
  await page.goto('/learn/hello')
  await expect(page.getByRole('heading', { name: 'One question before you play' })).toBeVisible()
  await page.getByRole('button', { name: 'Agree and play' }).click()
  await expect(page.getByRole('alert')).toContainText('tick the box')
  await page.getByLabel('15 or older').check()
  await page.getByLabel('I read the privacy page').check()
  agreed = true
  await page.getByRole('button', { name: 'Agree and play' }).click()
  await expect(page.getByRole('heading', { name: 'Say hello' })).toBeVisible()
  expect(player.name).toBeTruthy()
})

test('a learner changes the password, takes the data along and leaves', async ({ page, player }) => {
  const next = 'purple-otter-train'
  await page.goto('/')
  await page.getByRole('link', { name: `My account: ${player.name}` }).click()
  await page.getByLabel('Password of now').fill('wrong')
  await page.getByLabel('New password').fill(next)
  await page.getByRole('button', { name: 'Change my password' }).click()
  await expect(page.getByRole('alert')).toContainText('not your password')
  await page.getByLabel('Password of now').fill(PASSWORD)
  await page.getByLabel('New password').fill(next)
  await page.getByRole('button', { name: 'Change my password' }).click()
  await expect(page.getByText('Your other devices are logged out')).toBeVisible()

  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'Take my data along' }).click()])
  expect(file.suggestedFilename()).toBe('pyxelia.json')

  await page.getByRole('button', { name: 'Delete my account…' }).click()
  await page.getByRole('button', { name: 'No, keep it' }).click()
  await page.getByRole('button', { name: 'Delete my account…' }).click()
  await page.getByLabel('Type your password').fill(next)
  await page.getByRole('button', { name: 'Delete everything' }).click()
  await expect(page.getByRole('heading', { name: 'Create your player' })).toBeVisible()
  expect((await page.request.post('/api/login', { data: { username: player.name, password: next } })).status()).toBe(401)
})
