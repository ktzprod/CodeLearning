import { expect, test } from './helpers'

test('only the first chapter is open for a new learner', async ({ page, player }) => {
  await page.goto('/')
  await expect(page.getByTestId('chapter-1').getByRole('link')).toHaveCount(4)
  for (const number of [2, 11, 20]) {
    const chapter = page.getByTestId(`chapter-${number}`)
    await expect(chapter).toContainText(`Finish chapter ${number - 1} to unlock`)
    await expect(chapter.getByRole('link')).toHaveCount(0)
  }
  await expect(page.getByRole('progressbar', { name: 'Exercises solved' })).toHaveAttribute('aria-valuenow', '0')
  expect((await player.chapters()).filter((c) => c.unlocked)).toHaveLength(1)
})

test('a locked exercise cannot be opened by its address', async ({ page, player }) => {
  expect(player.name).toBeTruthy()
  await page.goto('/learn/runner-game')
  await expect(page.getByRole('alert')).toContainText('still locked')
  await page.getByRole('link', { name: 'Back to the map' }).click()
  await expect(page.getByRole('heading', { name: 'Python Village' })).toBeVisible()
})

test('finishing a chapter gives loot, hatches the mascot and unlocks the next one', async ({ page, player }) => {
  const [first] = await player.chapters()
  for (const { id } of first.exercises.slice(0, -1)) {
    await page.request.post(`/api/exercises/${id}/complete`, { data: { code: '' } })
  }
  await player.open('bug-hunt')
  await player.write('bug = Sprite("🐛", -100, 0)\nbug.move(100, 0)\nbug.say("You found me!")\nprint("Bug squashed")')
  await player.check()
  await expect(player.victory).toContainText('Chapter 1 complete!')
  await expect(player.victory).toContainText('The Lucky Left Sock')
  await expect(player.victory.getByRole('img', { name: '3 of 3 stars' })).toBeVisible()

  await player.victory.getByRole('link', { name: 'See the map' }).click()
  await expect(page.getByRole('heading', { name: 'Wobbly Blob' })).toBeVisible()
  await expect(page.getByRole('img', { name: 'The Lucky Left Sock' })).toBeVisible()
  await expect(page.getByTestId('total-stars')).toContainText('12')
  await expect(page.getByTestId('chapter-2').getByRole('link')).toHaveCount(4)
  await expect(page.getByTestId('chapter-3').getByRole('link')).toHaveCount(0)
  await page.getByRole('link', { name: 'Continue: Name your hero' }).click()
  await expect(page.getByRole('heading', { name: 'Name your hero' })).toBeVisible()
})

test('the mascot changes along the journey, up to the crown', async ({ page, player }) => {
  for (const [chapter, form] of [[5, 'Blob With Legs'], [8, 'Arcade Blob'], [12, 'Jungle Blob'], [15, 'Astro Blob'], [21, 'Grand Blob of 3D']] as const) {
    await player.reach(chapter)
    await page.goto('/')
    await expect(page.getByRole('heading', { name: form })).toBeVisible()
  }
  await expect(page.getByText('67 of 67 exercises solved')).toBeVisible()
  await expect(page.getByText('You finished the whole journey')).toBeVisible()
})

test('chapter cards never cover each other', async ({ page, player }) => {
  await player.reach(21)
  await page.goto('/')
  await expect(page.locator('.step-card')).toHaveCount(20)
  const boxes = await page.locator('.step-card').evaluateAll((cards) => cards.map((c) => c.getBoundingClientRect().toJSON()))
  expect(boxes).toHaveLength(20)
  for (let i = 1; i < boxes.length; i++) expect(boxes[i].top).toBeGreaterThanOrEqual(boxes[i - 1].bottom)
})

test('unknown addresses lead back to the map', async ({ page, player }) => {
  expect(player.name).toBeTruthy()
  await page.goto('/nowhere')
  await expect(page.getByRole('heading', { name: 'This page ran away' })).toBeVisible()
})

test('an admin has everything completed and sees solutions at once', async ({ page, player }) => {
  await page.route('**/api/me?*', async (route) => {
    const answer = await route.fetch()
    const me = await answer.json()
    for (const chapter of me.chapters) {
      Object.assign(chapter, { unlocked: true, complete: true })
      for (const exercise of chapter.exercises) exercise.stars = 3
    }
    await route.fulfill({ response: answer, json: { ...me, admin: true } })
  })
  await page.goto('/')
  await expect(page.getByText('Admin', { exact: true })).toBeVisible()
  await expect(page.getByText('🔒')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Grand Blob of 3D' })).toBeVisible()
  await player.open('hello')
  await expect(page.getByRole('button', { name: 'Show the solution' })).toBeVisible()
})
