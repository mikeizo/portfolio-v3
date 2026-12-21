import { expect, type Locator, type Page, test } from '@playwright/test'

const wheel = (page: Page, title: string) =>
  page.getByRole('button', { name: new RegExp(`^Spin ${title}, currently`) })

const summary = (page: Page) => page.locator('.randomizer__summary')

/** Presses an arrow key until the island is hydrated and the wheel responds */
const hydrate = async (page: Page) => {
  await expect(async () => {
    await wheel(page, 'Time').press('ArrowDown')
    await expect(summary(page)).toContainText('Your challenge:', { timeout: 1500 })
  }).toPass()
}

const swipe = async (page: Page, target: Locator, distance: number, steps: number) => {
  const box = (await target.boundingBox())!
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x, y + distance, { steps })
  return () => page.mouse.up()
}

test.describe('randomizer page', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/randomizer')
  })

  test('starts every wheel at position 1 with no result', async ({ page }) => {
    await expect(page).toHaveTitle(/The Randomizer/)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('The Randomizer')

    await expect(wheel(page, 'Protein')).toHaveAccessibleName(/Chicken thighs$/)
    await expect(wheel(page, 'Produce')).toHaveAccessibleName(/Mushrooms$/)
    await expect(wheel(page, 'Equipment')).toHaveAccessibleName(/Cast iron pan$/)
    await expect(wheel(page, 'Style')).toHaveAccessibleName(/Italian$/)
    await expect(wheel(page, 'Time')).toHaveAccessibleName(/30 min$/)
    await expect(summary(page)).toBeEmpty()
  })

  test('spins all wheels and shows the result', async ({ page }) => {
    const spin = page.getByRole('button', { name: 'Spin', exact: true })

    await expect(async () => {
      await spin.click()
      await expect(spin).toHaveAttribute('aria-disabled', 'true', { timeout: 500 })
    }).toPass()

    await expect(summary(page)).toContainText('Your challenge:', { timeout: 10000 })
    await expect(spin).toHaveAttribute('aria-disabled', 'false')
    await expect(page.locator('.wheel__panel--won')).toHaveCount(5)
  })

  test('clicking a wheel spins only that wheel', async ({ page }) => {
    await hydrate(page)
    await wheel(page, 'Protein').click()

    await expect(page.locator('.wheel--lit')).toHaveCount(4)
    await expect(page.locator('.wheel--lit')).toHaveCount(5, { timeout: 8000 })
    await expect(wheel(page, 'Produce')).toHaveAccessibleName(/Mushrooms$/)
  })

  test('arrow keys move one word at a time', async ({ page }) => {
    await hydrate(page)
    const protein = wheel(page, 'Protein')

    await protein.press('ArrowDown')
    await expect(protein).toHaveAccessibleName(/Shrimp$/)
    await protein.press('ArrowUp')
    await expect(protein).toHaveAccessibleName(/Chicken thighs$/)
    await protein.press('ArrowUp')
    await expect(protein).toHaveAccessibleName(/Ground beef$/)
  })

  test('a slow drag nudges to the neighboring word', async ({ page }) => {
    await hydrate(page)
    const protein = wheel(page, 'Protein')

    const letGo = await swipe(page, protein, -90, 10)
    // Holding still first means there is no swipe speed left
    await page.waitForTimeout(150)
    await letGo()

    await expect(protein).toHaveAccessibleName(/Shrimp$/)
  })

  test('reset rolls every wheel back to position 1 and clears the result', async ({ page }) => {
    const reset = page.getByRole('button', { name: 'Reset wheels' })
    await expect(reset).toHaveAttribute('aria-disabled', 'true')

    await hydrate(page)
    await wheel(page, 'Protein').press('ArrowDown')
    await expect(wheel(page, 'Protein')).toHaveAccessibleName(/Shrimp$/)
    await expect(reset).toHaveAttribute('aria-disabled', 'false')

    await reset.click()
    await expect(wheel(page, 'Protein')).toHaveAccessibleName(/Chicken thighs$/)
    await expect(wheel(page, 'Time')).toHaveAccessibleName(/30 min$/)
    await expect(summary(page)).toBeEmpty()
    await expect(page.locator('.wheel--lit')).toHaveCount(0)
    await expect(reset).toHaveAttribute('aria-disabled', 'true')
  })

  test('reset works while the wheels are spinning', async ({ page }) => {
    await hydrate(page)
    await page.getByRole('button', { name: 'Spin', exact: true }).click()
    await page.waitForTimeout(600)
    await page.getByRole('button', { name: 'Reset wheels' }).click()

    await expect(page.getByRole('button', { name: 'Spin', exact: true })).toHaveAttribute(
      'aria-disabled',
      'false'
    )
    await expect(wheel(page, 'Protein')).toHaveAccessibleName(/Chicken thighs$/)
    await expect(summary(page)).toBeEmpty()
  })

  test('the sound setting is off by default and remembered', async ({ page }) => {
    const sound = page.getByRole('button', { name: 'Ticking sound' })
    await expect(sound).toHaveAttribute('aria-pressed', 'false')

    await hydrate(page)
    await sound.click()
    await expect(sound).toHaveAttribute('aria-pressed', 'true')

    await page.reload()
    await expect(sound).toHaveAttribute('aria-pressed', 'true')
  })
})

test.describe('randomizer on a phone', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 375, height: 812 } })

  test('shows the wheels as 3 + 2 and a swipe spins without scrolling', async ({ page }) => {
    await page.goto('/randomizer')
    await hydrate(page)

    const tops = await page
      .locator('.wheel')
      .evaluateAll((wheels) => wheels.map((el) => Math.round(el.getBoundingClientRect().top)))
    expect(tops[1]).toBe(tops[0])
    expect(tops[2]).toBe(tops[0])
    expect(tops[3]).toBeGreaterThan(tops[0])
    expect(tops[4]).toBe(tops[3])

    // Lines up with the header, like the rest of the site
    const edges = (selector: string) =>
      page.locator(selector).evaluate((el) => {
        const { left, right } = el.getBoundingClientRect()
        return [Math.round(left), Math.round(right)]
      })
    expect(await edges('.randomizer__machine')).toEqual(await edges('.header__content'))

    const box = (await wheel(page, 'Protein').boundingBox())!
    const x = box.x + box.width / 2
    const y = box.y + box.height - 20
    const scrollBefore = await page.evaluate(() => window.scrollY)

    // Real touch input, so touch-action is exercised too
    const client = await page.context().newCDPSession(page)
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x, y }]
    })
    for (let moved = 20; moved <= 100; moved += 20) {
      await client.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x, y: y - moved }]
      })
    }
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })

    await expect(page.locator('.wheel--lit')).toHaveCount(4)
    await expect(page.locator('.wheel--lit')).toHaveCount(5, { timeout: 8000 })
    expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore)
  })
})
