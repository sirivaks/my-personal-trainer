import {test,expect} from '@playwright/test'
import smoke from './app-smoke.cjs'

test('contextual Home meal opens the currently selected dated diary, not a checklist',async({page})=>{
  await page.goto('/')
  await smoke.enter(page,'Rowan')
  await expect(page.getByRole('main').getByRole('link',{name:/View Nutrition diary/i})).toHaveCount(1)
  for(const width of [320,390]){
    await page.setViewportSize({width,height:820})
    await smoke.tab(page,'Home')
    const date=width===320?'2026-12-09':'2026-12-10'
    await page.getByLabel('Journal date').fill(date)
    const cta=page.getByRole('main').getByRole('link',{name:/View Nutrition diary/i})
    await cta.focus()
    await expect(cta).toBeFocused()
    await cta.press('Enter')
    await expect(page.getByRole('region',{name:'Meal journal for the selected day'})).toBeVisible()
    await expect(page.getByLabel('Journal date')).toHaveValue(date)
    await expect(page.getByRole('main')).toBeFocused()
  }
})
