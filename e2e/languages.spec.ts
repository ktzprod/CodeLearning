import AxeBuilder from '@axe-core/playwright'
import { expect, newName, PASSWORD, Player, test } from './helpers'

const IN = {
  fr: { name: 'Français', newName: 'Nom de joueur', password: 'Mot de passe', signUp: "Commencer l'aventure", egg: 'Œuf suspect', check: 'Vérifier mon code', play: 'Jouer', code: 'Code Python' },
  es: { name: 'Español', newName: 'Nombre de jugador', password: 'Contraseña', signUp: 'Empezar la aventura', egg: 'Huevo sospechoso', check: 'Comprobar mi código', play: 'Jugar', code: 'Código Python' },
}

test('French is chosen on the first page and used everywhere', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await page.getByRole('button', { name: 'Français' }).click()
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Crée un jeu en 3D.')

  await page.getByLabel('Nom de joueur').fill('a b')
  await page.getByRole('button', { name: "Commencer l'aventure" }).click()
  await expect(page.getByRole('alert')).toContainText('de 3 à 20 lettres')
  await page.getByLabel('Nom de joueur').fill(newName())
  await page.getByLabel('Mot de passe').fill(PASSWORD)
  await page.getByLabel('Moins de 15 ans').check()
  await page.getByLabel('Mon parent ou tuteur').check()
  await page.getByRole('button', { name: "Commencer l'aventure" }).click()

  await expect(page.getByRole('heading', { name: 'Œuf suspect' })).toBeVisible()
  await expect(page.getByTestId('chapter-1')).toContainText('Premiers mots')
  await expect(page.getByTestId('chapter-2')).toContainText('Termine le chapitre 1')
  await page.getByRole('link', { name: 'Commencer : Dis bonjour' }).click()

  const check = page.getByRole('button', { name: 'Vérifier mon code' })
  await expect(check).toBeEnabled({ timeout: 30_000 })
  await expect(page.getByText('fais dire')).toBeVisible()
  const code = new Player(page)
  await expect(page.getByRole('textbox', { name: 'Code Python' })).toBeVisible()
  await code.write('prnt("oups")')
  await page.getByRole('button', { name: 'Jouer', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('NameError à la ligne 1')
  await expect(page.getByRole('alert')).toContainText("Vérifie l'orthographe")
  await code.write('print("Bonjour")')
  await check.click()
  await expect(page.getByTestId('advice')).toHaveText('Écris exactement : Bonjour, le monde !')
  await code.write('print("Bonjour, le monde !")')
  await check.click()
  await expect(page.getByRole('dialog')).toContainText('Tu as réussi')
})

test('server answers are translated, also after switching', async ({ page, player }) => {
  await page.context().clearCookies()
  await page.goto('/')
  await page.getByRole('button', { name: 'I have an account' }).click()
  await page.getByLabel('Player name').fill(player.name)
  await page.getByLabel('Password').fill('not my password')
  await page.getByRole('button', { name: 'Log in' }).click()
  await expect(page.getByRole('alert')).toContainText('do not match')
  await page.getByRole('button', { name: 'Español' }).click()
  await expect(page.getByRole('alert')).toContainText('no coinciden')
})

test('the language can change on the map and is remembered', async ({ page, player }) => {
  expect(player.name).toBeTruthy()
  await page.goto('/')
  await page.getByRole('combobox', { name: 'Language' }).selectOption('Español')
  await expect(page.getByTestId('chapter-1')).toContainText('Primeras palabras')
  await expect(page.getByRole('heading', { name: 'Aldea Python' })).toBeVisible()
  await page.reload()
  await expect(page.getByTestId('chapter-1')).toContainText('Primeras palabras')
  await page.getByRole('combobox', { name: 'Idioma' }).selectOption('English')
  await expect(page.getByTestId('chapter-1')).toContainText('First words')
})

for (const [language, words] of Object.entries(IN)) {
  test.describe(`a browser in ${language}`, () => {
    test.use({ locale: `${language}-${language.toUpperCase()}` })

    test('starts in that language, and chapters can be completed', async ({ page, player }) => {
      test.slow()
      await page.goto('/')
      await expect(page.getByRole('heading', { name: words.egg })).toBeVisible()
      // One chapter with words, one 2D game chapter and one in 3D.
      for (const number of [1, 8, 15]) {
        await player.reach(number)
        const { exercises } = (await player.chapters())[number - 1]
        for (const { id } of exercises) {
          await page.goto(`/learn/${id}`)
          const check = page.getByRole('button', { name: words.check })
          await expect(check).toBeEnabled({ timeout: 30_000 })
          const { solution } = await (await page.request.post(`/api/exercises/${id}/solution?lang=${language}`)).json()
          await page.getByRole('textbox', { name: words.code }).fill(solution)
          await check.click()
          await expect(page.getByRole('dialog')).toBeVisible()
        }
      }
    })

    test('every page is accessible and fits on a phone', async ({ page, player }) => {
      await player.reach(9)
      const inspect = async () => {
        const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
        expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([])
        await page.setViewportSize({ width: 360, height: 780 })
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
        await page.setViewportSize({ width: 1440, height: 900 })
      }
      await page.goto('/')
      await expect(page.getByTestId('chapter-9')).toBeVisible()
      await inspect()
      await page.goto('/learn/jump')
      await expect(page.getByRole('button', { name: words.play, exact: true })).toBeEnabled({ timeout: 30_000 })
      await inspect()
      for (const path of ['/account', '/privacy']) {
        await page.goto(path)
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
        await inspect()
      }
      await page.context().clearCookies()
      await page.goto('/')
      await page.getByRole('radio').first().check()
      await expect(page.getByLabel(words.newName)).toBeVisible()
      await inspect()
    })
  })
}
