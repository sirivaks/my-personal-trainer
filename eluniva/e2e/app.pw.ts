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
  const fontRequests: string[] = []
  page.on('response', res => { if (res.request().resourceType() === 'font' && res.ok()) fontRequests.push(res.url()) })
  await page.goto('/')
  await enter(page, 'Rowan')
  await expect.poll(() => page.locator('.el-image img').evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0)
  await page.evaluate(() => document.fonts.ready)
  expect(await page.evaluate(() => Array.from(document.fonts).filter(font => font.status === 'loaded').map(font => [font.family, font.style]))).toEqual(expect.arrayContaining([['Lora','normal'], ['DM Sans','normal']]))
  await expect.poll(() => fontRequests.some(url => {
    const resource = new URL(url)
    return resource.origin === new URL(page.url()).origin && /lora.*\.woff2$/i.test(resource.pathname)
  })).toBe(true)
  expect(await page.locator('main h1').evaluate(el=>getComputedStyle(el).fontFamily)).toMatch(/^['"]?Lora/i)
  await page.route('**/visuals/images/fitness-*.webp',route=>route.abort())
  await tab(page,'Fitness')
  await expect(page.locator('.fit-photo')).toBeVisible()
  await expect(page.locator('.fit-photo img')).toHaveCount(0)
  await expect(button(page,'View workout')).toBeVisible()
  await upright(page)
  for (const route of ['Fitness','Nutrition','Progress','More']) {
    await tab(page,route)
    const heading=page.locator('main h1').first()
    await expect(heading).toBeVisible()
    expect(await heading.evaluate(el=>getComputedStyle(el).fontFamily)).toMatch(/^['"]?Lora/i)
    await upright(page)
  }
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
  await button(page,'View selected day’s workout').click()
  await expect(page.getByRole('heading',{name:'Synthetic Alpha',exact:true})).toBeVisible()
  await expect(page.locator('main')).toContainText('Chair squat')
  await expect(page.locator('main')).not.toContainText('Easy walk')
  await tab(page,'Progress')
  await expect(page.locator('main')).toContainText('1 completed or modified')
})

test('history corrections keep the same workout and preserve unknown values and zero', async ({page}) => {
  await page.goto('/')
  await enter(page, 'Rowan')
  await tab(page, 'Home')
  await button(page, 'View today’s workout').click()
  await button(page, 'Begin workout').click()
  await page.getByText('Record exercise details',{exact:true}).click()
  await page.getByLabel('Actual sets').fill('3')
  await page.getByLabel('Actual reps').fill('8')
  await page.getByLabel('Actual load (kg)').fill('15.5')
  await button(page, 'Finish workout').click()
  await expect(page.getByText('Workout record saved.', {exact:true})).toBeVisible()
  const stored = () => page.evaluate(() => JSON.parse(window.localStorage.getItem('eluniva:synthetic:data:v1:rowan') ?? '{}').workouts)
  const [original] = await stored()
  await tab(page, 'Fitness')
  await button(page, 'View history').click()
  await button(page, 'View record').click()
  await button(page, 'Edit workout record').click()
  const movement = page.getByRole('group', {name: original.exercises[0].name})
  await expect(movement.getByLabel('Actual sets')).toHaveValue('3')
  await movement.getByLabel('Actual sets').fill('1000')
  await button(page, 'Save changes').click()
  expect(await stored()).toEqual([original])
  await movement.getByLabel('Actual sets').fill('4')
  await movement.getByLabel('Actual reps').fill('')
  await movement.getByLabel('Actual load (kg)').fill('0')
  await button(page, 'Save changes').click()
  await expect(page.getByText('Workout record saved.', {exact:true})).toBeVisible()
  await page.reload()
  await tab(page, 'Fitness')
  await button(page, 'View history').click()
  await button(page, 'View record').click()
  await expect(page.getByText(/4 sets · Reps not recorded · 0 kg/)).toBeVisible()
  expect(await stored()).toEqual([{...original,exercises:[{name:original.exercises[0].name,sets:4,reps:null,loadKg:0}]}])
})

test('mobile navigation stays reachable and leaves the final journal action unobscured', async ({page}) => {
  const routes = ['Home', 'Fitness', 'Nutrition', 'Progress', 'More'];
  await page.goto('/');
  await enter(page,'Rowan');
  const nav=page.getByRole('navigation',{name:'Main navigation'});
  const shell=page.locator('.el-journal-shell');
  for (const [width, height, scale, inset] of [[390,700,100,34],[320,700,100,0],[320,700,200,34],[740,360,100,21]]) {
    await page.setViewportSize({width,height});
    await page.evaluate(size => {document.documentElement.style.fontSize=size+'%';},scale);
    await shell.evaluate((el,size)=>{
      (el as HTMLElement).style.setProperty('--el-safe-bottom',size+'px');
      (el as HTMLElement).style.setProperty('--el-safe-top',size+'px');
    },inset);
    await page.evaluate(()=>window.scrollTo(0,0));
    expect(await page.locator('.el-date-text').evaluate(el=>el.getBoundingClientRect().top)).toBeGreaterThanOrEqual(inset);
    await expect(nav.locator('[aria-hidden="true"] > svg')).toHaveCount(5);
    await expect(nav.getByRole('img')).toHaveCount(0);
    expect(await nav.evaluate(el=>Number.parseFloat(getComputedStyle(el).paddingBottom))).toBeGreaterThanOrEqual(inset);
    for (const route of routes) {
      await nav.getByRole('button',{name:route,exact:true}).click();
      await expect(nav.locator('[aria-current="page"]')).toHaveCount(1);
      await expect(nav.getByRole('button',{name:route,exact:true})).toHaveAttribute('aria-current','page');
      const targets=await nav.getByRole('button').evaluateAll(nodes=>nodes.map(el=>{
        const rect=el.getBoundingClientRect();
        return {left:rect.left,right:rect.right,width:rect.width,height:rect.height};
      }));
      expect(targets).toHaveLength(5);
      for(const rect of targets){
        expect(rect.width).toBeGreaterThanOrEqual(44);
        expect(rect.height).toBeGreaterThanOrEqual(44);
        expect(rect.left).toBeGreaterThanOrEqual(-1);
        expect(rect.right).toBeLessThanOrEqual(width+1);
      }
    }
    await nav.getByRole('button',{name:'Home',exact:true}).click();
    const lastAction=page.locator('main').getByRole('button',{name:'Open meal journal',exact:true});
    await expect(lastAction).toBeVisible();
    const navTop=(await nav.boundingBox())!.y;
    await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
    await expect.poll(async()=>Math.abs((await nav.boundingBox())!.y-navTop)).toBeLessThanOrEqual(1);
    const navBounds=(await nav.boundingBox())!;
    const actionBounds=(await lastAction.boundingBox())!;
    expect(await page.evaluate(()=>scrollY)).toBeGreaterThan(0);
    expect(navBounds.y+navBounds.height).toBeCloseTo(height,0);
    expect(actionBounds.y+actionBounds.height).toBeLessThanOrEqual(navBounds.y-2);
    await lastAction.click({trial:true});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
  }
});

test('mobile date is keyboard-reachable; aligned metrics and demo records retain their date', async ({page}) => {
  await page.setViewportSize({width:320,height:750});
  await page.goto('/');
  await enter(page,'Rowan');
  const header=page.locator('header');
  await expect(header.getByRole('button',{name:/^Demo: data and storage$/i})).toBeVisible();
  await expect(header).not.toContainText(/Daily journal|Journal date|saved in this browser|private google sheets/i);
  await header.getByRole('button',{name:/^Demo: data and storage$/i}).click();
  await expect(page.getByRole('heading',{name:/^Data & storage$/i})).toBeVisible();
  await expect(page.locator('main')).toContainText(/fictional entries are stored only in this browser/i);
  await tab(page,'Home');
  await expect(header.locator('.el-date-text time')).toHaveCount(1);
  const isInitialDate=await header.locator('.el-date-text time').textContent();
  expect(isInitialDate?.trim()).toBeTruthy();
  await expect(page.locator('main')).not.toContainText(isInitialDate!.trim());
  const nav=page.getByRole('navigation',{name:'Main navigation'});
  const date=page.getByLabel('Journal date',{exact:true});
  await expect(date).toHaveAttribute('type','date');
  await page.reload();
  await date.waitFor();
  for(let i=0;i<10;i++){
    await page.keyboard.press('Tab');
    if(await date.evaluate(el=>el===document.activeElement))break;
  }
  await expect(date).toBeFocused();
  await date.fill('2026-12-09');
  await expect(date).toHaveValue('2026-12-09');
  await expect(page.getByRole('heading',{name:'Selected day in numbers',exact:true})).toBeVisible();
  await steps(page,'6142');
  const metrics=page.locator('.el-metrics');
  const metricBoxes=await metrics.locator(':scope > div').evaluateAll(cells=>cells.map(cell=>{
    const bounds=(query:string)=>cell.querySelector(query)!.getBoundingClientRect();
    return {colTop:cell.getBoundingClientRect().top,labelBottom:bounds('dt').bottom,valueTop:bounds('.el-metric-value').top};
  }));
  expect(metricBoxes).toHaveLength(3);
  expect(Math.max(...metricBoxes.map(m=>m.colTop))-Math.min(...metricBoxes.map(m=>m.colTop))).toBeLessThanOrEqual(1);
  expect(Math.max(...metricBoxes.map(m=>m.valueTop))-Math.min(...metricBoxes.map(m=>m.valueTop))).toBeLessThanOrEqual(1);
  for(const m of metricBoxes)expect(m.labelBottom).toBeLessThanOrEqual(m.valueTop);
  await expect(header.locator('.el-date-text time')).toHaveAttribute('datetime','2026-12-09');
  await expect(header.locator('.el-date-text time')).not.toHaveText(isInitialDate!);
  await button(page,'Back to demo day').click();
  await expect(date).toHaveValue('2026-12-07');
  await expect(button(page,'Back to demo day')).toHaveCount(0);
  await expect(metrics).not.toContainText(/6,?142/);
  await expect(metrics).toContainText('—');
  await expect(metrics).toContainText(/not logged|unavailable/i);
  await page.reload();
  await expect(nav.getByRole('button',{name:'Home',exact:true})).toHaveAttribute('aria-current','page');
  await date.fill('2026-12-09');
  await expect(metrics).toContainText(/6,?142/);
});
