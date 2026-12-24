import { expect, test, type Player } from './helpers'

const MOVER = 'ship = Sprite("🛸", 0, 0)\ndef update():\n    if key("right"):\n        ship.x += 4\n    if key("space"):\n        ship.y += 4'
const place = async (player: Player) => {
  const name = await player.stage.getAttribute('aria-label')
  const match = name?.match(/at (-?[\d.]+), (-?[\d.]+)/)
  return { x: Number(match?.[1]), y: Number(match?.[2]) }
}

test('a game is played with the keyboard', async ({ page, player }) => {
  await player.open('fox-talks')
  await player.play(MOVER)
  await expect(page.getByText('Click here to use the keys')).toBeVisible()
  await page.getByRole('group', { name: /Game stage/ }).click()
  await expect(page.getByText('Click here to use the keys')).toHaveCount(0)
  await page.keyboard.down('ArrowRight')
  await expect.poll(async () => (await place(player)).x).toBeGreaterThan(20)
  await page.keyboard.up('ArrowRight')
  // The fox stands still again. On a slow computer, its last step is seen a moment later.
  await expect(async () => {
    const before = await place(player)
    await page.waitForTimeout(700)
    expect(await place(player)).toEqual(before)
  }).toPass({ timeout: 10_000 })
  await page.keyboard.down('Space')
  await expect.poll(async () => (await place(player)).y).toBeGreaterThan(10)
})

test('a game stops with Stop, and as soon as the code changes', async ({ page, player }) => {
  const counter = 'n = Sprite("⏱️")\ndef update():\n    n.x += 1'
  await player.open('fox-talks')
  await player.play(counter)
  await expect.poll(async () => (await place(player)).x).toBeGreaterThan(10)
  const expectStill = async () => {
    await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible()
    await page.waitForTimeout(300)
    const { x } = await place(player)
    await page.waitForTimeout(500)
    expect((await place(player)).x).toBe(x)
  }
  await page.getByRole('button', { name: 'Stop' }).click()
  await expectStill()
  await player.play()
  await expect(page.getByRole('button', { name: 'Stop' })).toBeVisible()
  await player.write(counter + '  # faster?')
  await expectStill()
})

test('a game is played with the buttons on screen', async ({ page, player }) => {
  await player.open('fox-talks')
  await player.play(MOVER)
  await page.getByRole('button', { name: 'right key' }).hover()
  await page.mouse.down()
  await expect.poll(async () => (await place(player)).x).toBeGreaterThan(20)
  await page.mouse.up()
})

test('arrow keys still move the cursor while writing code', async ({ page, player }) => {
  await player.open('fox-talks')
  await player.play(MOVER)
  await expect(page.getByText('Click here to use the keys')).toBeVisible()
  await page.keyboard.press('ArrowRight')
  await page.waitForTimeout(500)
  expect(await place(player)).toEqual({ x: 0, y: 0 })
})

test('a mistake inside a running game is shown', async ({ player }) => {
  await player.open('fox-talks')
  await player.play('ticks = 0\ndef update():\n    global ticks\n    ticks += 1\n    if ticks > 10:\n        crash()')
  await expect(player.errorBox).toContainText('NameError on line 6')
})

test('an endless loop inside a running game is stopped', async ({ player }) => {
  await player.open('fox-talks')
  await player.play('def update():\n    while True:\n        pass')
  await expect(player.errorBox).toContainText('never stops')
})

test('the 3D stage draws the world and turns when dragged', async ({ page, player }) => {
  await player.reach(15)
  await player.open('first-cube')
  await player.play('Cube(0, 0, 0, 3, "tomato", 1, 3, 5)')
  await expect(player.stage).toHaveAccessibleName(/tomato cube at 0, 0, 0/)
  const stage = page.getByRole('group', { name: 'Stage' })
  const reds = async () => {
    // Count red pixels on a real screenshot, because WebGL clears its canvas after drawing.
    const picture = (await stage.screenshot()).toString('base64')
    return page.evaluate(async (data) => {
      const image = await createImageBitmap(new Blob([Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0))]))
      const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height })
      const c = canvas.getContext('2d')!
      c.drawImage(image, 0, 0)
      const { data: pixels } = c.getImageData(0, 0, image.width, image.height)
      let count = 0
      for (let i = 0; i < pixels.length; i += 4) if (pixels[i] > 90 && pixels[i] > pixels[i + 2] * 1.5) count++
      return count
    }, picture)
  }
  await expect.poll(reds).toBeGreaterThan(1000)
  const before = await reds()
  const box = (await stage.boundingBox())!
  await page.mouse.move(box.x + 100, box.y + 100)
  await page.mouse.down()
  await page.mouse.move(box.x + 260, box.y + 100, { steps: 5 })
  await page.mouse.up()
  await expect.poll(async () => Math.abs((await reds()) - before)).toBeGreaterThan(300)
})

test('every look and every scenery is drawn in 3D, and sparks fly', async ({ page, player }) => {
  const problems: string[] = []
  page.on('pageerror', (error) => problems.push(error.message))
  page.on('console', (message) => { if (message.type() === 'error') problems.push(message.text()) })
  await player.open('hello')
  await player.play(`looks = ["spaceship", "rocket", "drone", "robot", "car", "tank", "tree", "crystal", "asteroid", "planet", "star", "coin", "grass", "rock", "neon", "metal", "glass"]
for i, name in enumerate(looks):
    Cube(i % 6 * 2 - 5, i // 6 * 2 - 2, 0, 1.5, "cyan", look=name)
    Ball(i % 6 * 2 - 5, i // 6 * 2 - 2, 4, 0.5, "gold", look=name).burst() if i == 0 else None
for name in ["night", "space", "jungle", "sea", "cave", "day"]:
    background(name)
    wait(0.3)
print("done")`)
  await expect(player.output).toHaveText('done')
  await expect(player.stage).toHaveAccessibleName(/cyan spaceship at -5, -2, 0; gold spaceship .* cyan rocket/)
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible({ timeout: 40_000 }) // the film has ended
  expect(problems).toEqual([])
})

test('an unknown look is explained', async ({ player }) => {
  await player.open('hello')
  await player.play('Cube().look = "unicorn"')
  await expect(player.errorBox).toContainText('I do not know the look')
})

test('a computer without a graphics card gets the simple picture', async ({ page, player, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only this test browser draws without a graphics card everywhere.')
  await player.open('hello')
  await player.play('Cube(0, 0, 0, 2, "red", look="metal")')
  await expect(page.locator('canvas[data-quality="simple"]')).toBeVisible()
})
