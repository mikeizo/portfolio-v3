import { expect, test } from '@playwright/test'

test.describe('home page', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/')
  })

  test('has title containing site name', async ({ page }) => {
    await expect(page).toHaveTitle(/Mike Tropea/)
  })

  test('renders hero headings', async ({ page }) => {
    const h1 = page.locator('main h1')
    const h2 = page.locator('main h2')
    await expect(h1).toBeVisible()
    await expect(h2).toBeVisible()
  })

  test('shows GitHub profile link', async ({ page }) => {
    const link = page.locator('.git-btn')
    await expect(link).toBeVisible()
    await expect(link).toHaveAttribute('href', /^https?:\/\/.+/)
  })

  test('exposes About link in primary navigation', async ({ page }) => {
    const link = page.getByRole('navigation').getByRole('link', { name: 'About' })
    await expect(link).toBeVisible()
    await expect(link).toHaveAttribute('href', /\/about$/)
  })

  test('exposes Work link in primary navigation', async ({ page }) => {
    const link = page.getByRole('navigation').getByRole('link', { name: 'Work' })
    await expect(link).toBeVisible()
    await expect(link).toHaveAttribute('href', /\/work$/)
  })

  test('keeps the same background canvas when the theme changes', async ({ page }) => {
    const canvas = page.locator('canvas.home__background')
    const themeButton = page.getByRole('button', { name: /switch to .* theme/i })

    // The renderer sets an inline size, so this also proves the scene started
    await expect(canvas).toHaveAttribute('style', /width/)
    await canvas.evaluate((element) => element.setAttribute('data-original', ''))

    const theme = await page.locator('html').getAttribute('data-theme')
    await expect(async () => {
      await themeButton.click()
      await expect(page.locator('html')).not.toHaveAttribute('data-theme', theme!, {
        timeout: 500
      })
    }).toPass()

    await expect(canvas).toHaveCount(1)
    await expect(canvas).toHaveAttribute('data-original', '')
  })
})
