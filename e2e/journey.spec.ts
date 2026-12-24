import { expect, test } from './helpers'

// Every exercise is solved in a real browser: the starter code runs, the
// solution passes the check, and the server records it.
for (let number = 1; number <= 20; number++) {
  test(`chapter ${number} can be completed`, async ({ page, player }) => {
    await player.reach(number)
    const chapter = (await player.chapters())[number - 1]
    expect(chapter.unlocked).toBe(true)
    const crashes: string[] = []
    page.on('pageerror', (error) => crashes.push(error.message))

    for (const [index, exercise] of chapter.exercises.entries()) {
      await test.step(exercise.title, async () => {
        await player.open(exercise.id)
        await expect(page.getByRole('heading', { level: 1, name: exercise.title })).toBeVisible()
        if (exercise.id !== 'bug-hunt') await expect(player.errorBox).toHaveCount(0)

        const { solution } = await (await page.request.post(`/api/exercises/${exercise.id}/solution`)).json()
        const run = page.getByTestId('output')
        await player.write(solution)
        await expect(run).toBeVisible()
        await player.check()
        await expect(player.victory).toBeVisible()
        await expect(player.errorBox).toHaveCount(0)
        const last = index === chapter.exercises.length - 1
        if (last) await expect(player.victory).toContainText(chapter.loot.name)
      })
    }
    const after = await player.chapters()
    expect(after[number - 1].complete).toBe(true)
    if (number < 20) expect(after[number].unlocked).toBe(true)
    expect(crashes).toEqual([])
  })
}
