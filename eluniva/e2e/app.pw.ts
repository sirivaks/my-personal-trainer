import { test, expect, type Page } from '@playwright/test'
import smoke from './app-smoke.cjs'

const { button, enter, tab, steps, meals, signOut, layout, upright, mealName } = smoke

async function observeSeededWeek(page: Page) {
  await tab(page, 'Home')
  await button(page, 'View the training week').click()
  await expect(page.getByRole('group',{name:'Choose a training day'}).getByRole('button')).toHaveCount(7)
}

async function workout(page: Page, stop: boolean) {
  await tab(page, 'Home')
  await button(page, 'View today’s workout').click()
  await upright(page)
  await button(page, 'Begin workout').click()
  await upright(page)
  if (stop) {
    await button(page, 'Safety stop').click()
    await expect(page.getByText('Stop recorded.', { exact: true })).toBeVisible()
    for (const label of [/^(Begin|Start|Resume)/i, /^Finish workout$/i]) {
      await expect(button(page, label)).toHaveCount(0)
    }
  } else {
    await button(page, 'Finish workout').click()
    await expect(page.getByText('Workout record saved.', { exact: true })).toBeVisible()
  }
}

test('private synthetic vertical slice persists, signs out and isolates two demo identities', async ({page}) => {
  const errors: string[] = []
  const outbound: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('request', req => { const url = new URL(req.url()); if (url.protocol.startsWith('http') && url.origin !== new URL(page.url()).origin && page.url().startsWith('http')) outbound.push(url.origin) })
  await page.goto('/')
  await enter(page, 'Rowan')
  await observeSeededWeek(page)
  await steps(page, '3217')
  await meals(page)
  await workout(page, false)
  await page.reload()
  await tab(page, 'Home')
  await expect(page.locator('main')).toContainText(/3,?217/)
  await tab(page, 'Nutrition')
  await expect(page.locator('article').filter({hasText:mealName})).toContainText('1.5 bowls')
  await tab(page, 'Progress')
  await expect(page.locator('main')).toContainText(/(?:1 completed|completed\s*1|(?:1|one) workout)/i)
  await signOut(page)
  await enter(page, 'Jules')
  await tab(page, 'Home')
  await expect(page.locator('main')).not.toContainText(/3,?217/)
  await tab(page, 'Nutrition')
  await expect(page.getByText(mealName,{exact:true})).toHaveCount(0)
  await observeSeededWeek(page)
  await workout(page, true)
  await page.reload()
  await tab(page, 'Home')
  await button(page, 'View workout safety status').click()
  await expect(page.locator('main')).toContainText(/session stopped|workout stopped/i)
  await signOut(page)
  await enter(page, 'Rowan')
  await tab(page, 'Nutrition')
  await expect(page.getByText(mealName,{exact:true})).toBeVisible()
  expect(errors).toEqual([])
  expect(outbound).toEqual([])
})

test('all core routes render upright and reflow at 320px, 390px and enlarged text', async ({page}) => {
  await page.goto('/')
  await upright(page)
  await enter(page, 'Rowan')
  await observeSeededWeek(page)
  await layout(page)
})

test('editorial imagery decodes, and an unavailable photograph does not hide the workout controls', async ({page}) => {
  await page.goto('/')
  await enter(page, 'Rowan')
  await expect.poll(() => page.locator('.el-image img').evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0)
  await page.evaluate(() => document.fonts.ready)
  expect(await page.evaluate(() => Array.from(document.fonts).filter(font => font.status === 'loaded').map(font => [font.family, font.style]))).toEqual(expect.arrayContaining([['Bodoni Moda','normal'], ['DM Sans','normal']]))
  await page.route('**/visuals/images/fitness-*.webp',route=>route.abort())
  await tab(page,'Fitness')
  await expect(page.locator('.fit-photo')).toBeVisible()
  await expect(page.locator('.fit-photo img')).toHaveCount(0)
  await expect(button(page,'View workout')).toBeVisible()
  await upright(page)
})

test('custom routine edits do not rewrite a scheduled snapshot or completed actuals', async ({page}) => {
  await page.goto('/')
  await enter(page,'Rowan')
  await workout(page,false)
  await tab(page,'Fitness')
  await button(page,'Create workout').click()
  await page.getByLabel('Workout name',{exact:true}).fill('Synthetic Alpha')
  await page.getByRole('combobox',{name:/Add an exercise/}).selectOption('Chair squat')
  await button(page,'Add exercise').click()
  await button(page,'Save workout').click()
  await expect(page.getByRole('heading',{name:'Synthetic Alpha',exact:true})).toBeVisible()
  await button(page,'Schedule workout').click()
  await page.getByLabel('Future workout day').selectOption('2026-12-09')
  await button(page,'Confirm schedule').click()
  await expect(page.getByText(/Workout scheduled for/)).toBeVisible()
  await button(page,'Edit workout').click()
  await page.getByLabel('Workout name',{exact:true}).fill('Synthetic Beta')
  await page.getByRole('combobox',{name:/Add an exercise/}).selectOption('Easy walk')
  await button(page,'Add exercise').click()
  await button(page,'Save workout').click()
  await expect(page.getByRole('heading',{name:'Synthetic Beta',exact:true})).toBeVisible()
  await page.reload()
  await tab(page,'Home')
  await page.getByLabel('Journal date',{exact:true}).fill('2026-12-09')
  await button(page,'View today’s workout').click()
  await expect(page.getByRole('heading',{name:'Synthetic Alpha',exact:true})).toBeVisible()
  await expect(page.locator('main')).toContainText('Chair squat')
  await expect(page.locator('main')).not.toContainText('Easy walk')
  await tab(page,'Progress')
  await expect(page.locator('main')).toContainText('1 completed or modified')
})
