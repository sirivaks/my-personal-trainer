import { test, expect } from '@playwright/test'
import smoke from './app-smoke.cjs'

const { enter, tab, button } = smoke

test('R10 keeps manual estimates, range-only values, zero and unknown distinct after reload', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 })
  await page.goto('/')
  await enter(page, 'Rowan')
  await tab(page, 'Nutrition')
  const add = async (name: string) => {
    await button(page, 'Add food to lunch').click()
    await button(page, 'Enter food manually').click()
    await page.getByLabel('Meal name', { exact: true }).fill(name)
    await page.getByText('Optional nutrition values', { exact: true }).click()
  }
  const save = async () => {
    await button(page, 'Log meal').click()
    await expect(page.getByText('Meal logged.', { exact: true })).toBeVisible()
  }
  await add('Synthetic estimate')
  await page.getByLabel('Fibre (g)', { exact: true }).fill('3')
  await page.getByText('Fibre range or source', { exact: true }).click()
  await page.getByLabel('Fibre value type', { exact: true }).selectOption('estimated')
  await button(page, 'Log meal').click()
  await expect(page.getByRole('alert')).toContainText('Say where this estimate came from')
  await expect(page.getByLabel('Fibre source', { exact: true })).toBeFocused()
  await page.getByLabel('Fibre source', { exact: true }).fill('Fictional estimate v1')
  await page.getByLabel('Protein (g)', { exact: true }).fill('10')
  await page.getByText('Protein range or source', { exact: true }).click()
  await page.getByLabel('Protein value type', { exact: true }).selectOption('estimated')
  await page.getByLabel('Protein source', { exact: true }).fill('Fictional estimate v1')
  await save()
  await add('Synthetic known zero')
  await page.getByLabel('Fibre (g)', { exact: true }).fill('0')
  await save()
  await add('Synthetic range')
  await page.getByText('Fibre range or source', { exact: true }).click()
  await page.getByLabel('Fibre value type', { exact: true }).selectOption('range')
  await page.getByLabel('Fibre lower end (g)', { exact: true }).fill('4')
  await page.getByLabel('Fibre upper end (g)', { exact: true }).fill('2')
  await page.getByLabel('Fibre source', { exact: true }).fill('Fictional range v1')
  await button(page, 'Log meal').click()
  await expect(page.getByRole('alert')).toContainText('the upper end must be greater')
  await page.getByLabel('Fibre lower end (g)', { exact: true }).fill('2')
  await page.getByLabel('Fibre upper end (g)', { exact: true }).fill('4')
  await save()
  await add('Synthetic unknown')
  await save()

  await page.reload()
  await tab(page, 'Nutrition')
  const totals = page.getByRole('heading', { name: 'Nutrition totals' }).locator('..')
  await expect(totals).toContainText(/Fibre: ~3 g.*2 of 4 entries.*1 range-only/)
  await expect(totals).toContainText(/Protein: ~10 g.*1 of 4 entries/)
  const range = page.getByRole('heading', { name: 'Synthetic range', exact: true }).locator('..')
  await expect(range).toContainText('Fibre: 2–4 g (range)')
  await range.getByText('Nutrition sources', { exact: true }).click()
  await expect(range.getByText('Fibre (Estimated range): Fictional range v1')).toBeVisible()
  await button(range, 'Edit').click()
  await page.getByLabel('Portion (optional)', { exact: true }).fill('Synthetic portion 2')
  await button(page, 'Save edit').click()
  await expect(page.getByRole('alert')).toContainText('Confirm the nutrition values for this portion')
  await page.getByLabel('These nutrition values apply to the edited portion.').check()
  await button(page, 'Save edit').click()
  await expect(page.getByText('Meal updated.', { exact: true })).toBeVisible()
  await expect(totals).toContainText(/Fibre: ~3 g.*2 of 4 entries.*1 range-only/)
})

test('R10 range validation cannot steal focus from an immediate correction', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 })
  await page.goto('/')
  await enter(page, 'Rowan')
  await tab(page, 'Nutrition')
  await button(page, 'Add food to lunch').click()
  await button(page, 'Enter food manually').click()
  await page.getByLabel('Meal name', { exact: true }).fill('Synthetic rapid range correction')
  await page.getByText('Optional nutrition values', { exact: true }).click()
  await page.getByText('Fibre range or source', { exact: true }).click()
  await page.getByLabel('Fibre value type', { exact: true }).selectOption('range')
  const lower = page.getByLabel('Fibre lower end (g)', { exact: true })
  const upper = page.getByLabel('Fibre upper end (g)', { exact: true })
  await lower.fill('4')
  await upper.fill('2')
  await page.getByLabel('Fibre source', { exact: true }).fill('Fictional rapid correction')
  const { focusedAfterValidation, focusedAfterCorrection } = await lower.evaluate((input: HTMLInputElement) => {
    // Model a delayed animation frame without relying on the CI runner's frame timing.
    const deferredFrames: FrameRequestCallback[] = []
    const raf = window.requestAnimationFrame
    window.requestAnimationFrame = callback => { deferredFrames.push(callback); return deferredFrames.length }
    try {
      input.form!.requestSubmit()
    } finally {
      window.requestAnimationFrame = raf
    }
    // Flush through the DOM alert in the test so React has committed before moving focus.
    return new Promise<{ focusedAfterValidation: string; focusedAfterCorrection: string }>(resolve => {
      const inspect = () => {
        const focusedAfterValidation = (document.activeElement as HTMLElement).id
        input.focus()
        for (const callback of deferredFrames) callback(performance.now())
        resolve({ focusedAfterValidation, focusedAfterCorrection: (document.activeElement as HTMLElement).id })
      }
      if (input.form!.querySelector('[role=alert]')) return inspect()
      const observer = new MutationObserver(() => {
        if (input.form!.querySelector('[role=alert]')) {
          observer.disconnect()
          inspect()
        }
      })
      observer.observe(input.form!, { subtree: true, childList: true, attributes: true })
    })
  })
  expect(focusedAfterValidation).toBe(await upper.getAttribute('id'))
  expect(focusedAfterCorrection).toBe(await lower.getAttribute('id'))
  await lower.fill('2')
  await upper.fill('4')
  await button(page, 'Log meal').click()
  await expect(page.getByText('Meal logged.', { exact: true })).toBeVisible()
  await expect(page.getByText(/Fibre: 2–4 g \(range\)/)).toBeVisible()
})

test('fictional rotation config and dated swaps leave the Nutrition diary intact', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 750 })
  await page.goto('/')
  await enter(page, 'Rowan')
  await tab(page, 'Nutrition')
  const date = page.getByLabel('Journal date')
  await date.fill('2026-12-14')
  const diary = page.getByRole('region', { name: 'Meal journal for the selected day' })
  const totals = page.getByRole('heading', { name: 'Nutrition totals' }).locator('..')
  await expect(page.locator('.diary-plan-image img')).toBeVisible()
  await expect(diary).toBeVisible()
  const before = await page.evaluate(() => JSON.stringify(localStorage))
  await page.locator('.diary-plan-summary').click()
  await page.getByText('Try a fictional meal rotation', { exact: true }).click()
  await button(page, 'Load fictional rotation').click()
  const menu = page.getByRole('region', { name: 'Fictional planned menu' })
  await expect(menu).toContainText('Monday: Garden menu')
  await menu.getByLabel('Meal slot').selectOption('lunch')
  await menu.getByLabel('Swap to recipe').selectOption('fruit-oats')
  await button(menu, 'Swap this planned meal').click()
  await expect(menu).toContainText('lunch: Fruit and oats')
  await expect(diary).not.toContainText('Fruit and oats')
  await expect(totals).not.toContainText('Fruit and oats')
  await date.fill('2026-12-21')
  await expect(menu).toContainText('lunch: Carrot soup')
  await date.fill('2026-12-14')
  await expect(menu).toContainText('lunch: Fruit and oats')
  await page.getByText('Choose a menu for each weekday', { exact: true }).click()
  await page.getByLabel('Monday menu').selectOption('')
  await button(page, 'Apply fictional rotation').click()
  await expect(menu).toContainText('Monday: Flexible day')
  await expect(page.getByRole('button', { name: /generate|discover recipes|import meal plan/i })).toHaveCount(0)
  expect(await page.evaluate(() => JSON.stringify(localStorage))).toBe(before)
})
