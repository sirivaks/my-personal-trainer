import { test, expect, type Page } from '@playwright/test'
import smoke from './app-smoke.cjs'

const { button, enter, tab, steps, meals, signOut, layout, upright, mealName, openMealDraft, diaryEntry, openEntry, openTotals } = smoke

async function observeSeededWeek(page: Page) {
  await tab(page, 'Fitness')
  await button(page, 'View training week').click()
  await expect(page.getByRole('group',{name:'Choose a training day'}).getByRole('button')).toHaveCount(7)
}

async function workout(page: Page, stop: boolean) {
  await tab(page, 'Home')
  await button(page, 'View today’s workout').click()
  await upright(page)
  await button(page, 'Begin workout').click()
  await button(page,'Start main workout').click()
  await upright(page)
  await button(page, 'Pause workout').click()
  await expect(button(page,'Resume workout')).toBeVisible()
  await expect(button(page,'Finish workout')).toHaveCount(0)
  if (stop) {
    await button(page, 'Safety stop').click()
    await expect(page.getByText('Stop recorded.', { exact: true })).toBeVisible()
    for (const label of [/^(Begin|Start|Resume)/i, /^Finish workout$/i]) {
      await expect(button(page, label)).toHaveCount(0)
    }
  } else {
    await button(page, 'Resume workout').click()
    await expect(button(page,'Pause workout')).toBeVisible()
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
  await expect(diaryEntry(page).filter({hasText:mealName})).toContainText('1.5 bowls')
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
  await button(page,'Start main workout').click()
  await page.getByText('Record exercise details',{exact:true}).click()
  await page.getByLabel('Actual sets').fill('3')
  await page.getByLabel('Actual reps').fill('8')
  await page.getByLabel('Actual load (kg)').fill('15.5')
  await button(page, 'Finish workout').click()
  await expect(page.getByText('Workout record saved.', {exact:true})).toBeVisible()
  const stored = () => page.evaluate(() => JSON.parse(window.localStorage.getItem('eluniva:synthetic:data:v1:rowan') ?? '{}').workouts)
  const [original] = await stored()
  await tab(page, 'Fitness')
  await button(page, 'View workout record').click()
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
  await button(page, 'View workout record').click()
  await expect(page.getByText(/4 sets · Reps not recorded · 0 kg/)).toBeVisible()
  expect(await stored()).toEqual([{...original,exercises:[{name:original.exercises[0].name,sets:4,reps:null,loadKg:0}]}])
})

test('mobile navigation stays reachable and leaves the final journal item unobscured', async ({page}) => {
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
    const labels = await nav.locator('.el-bottom-nav-label').evaluateAll(nodes => nodes.map(label => {
      const range = document.createRange();
      range.selectNodeContents(label);
      const button = label.closest('button')!.getBoundingClientRect();
      const text = range.getBoundingClientRect();
      return {lines:range.getClientRects().length, inside:text.left >= button.left-1 && text.right <= button.right+1, top:button.top};
    }));
    expect(labels.every(label=>label.lines===1 && label.inside)).toBe(true);
    expect(new Set(labels.map(label=>label.top)).size).toBe(scale===200?2:1);
    await nav.getByRole('button',{name:'Home',exact:true}).focus();
    for (let i=0; i<routes.length; i++) {
      await expect(nav.getByRole('button',{name:routes[i],exact:true})).toBeFocused();
      if(i<routes.length-1) await page.keyboard.press('Tab');
    }
    await page.keyboard.press('Enter');
    await expect(nav.getByRole('button',{name:'More',exact:true})).toHaveAttribute('aria-current','page');
    await nav.getByRole('button',{name:'Home',exact:true}).click();
    const lastAction=page.locator('main .el-agenda').getByRole('listitem').last();
    await expect(lastAction).toBeVisible();
    const navTop=(await nav.boundingBox())!.y;
    await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
    await expect.poll(async()=>Math.abs((await nav.boundingBox())!.y-navTop)).toBeLessThanOrEqual(1);
    const navBounds=(await nav.boundingBox())!;
    const actionBounds=(await lastAction.boundingBox())!;
    expect(await page.evaluate(()=>scrollY)).toBeGreaterThan(0);
    expect(navBounds.y+navBounds.height).toBeCloseTo(height,0);
    expect(actionBounds.y+actionBounds.height).toBeLessThanOrEqual(navBounds.y-2);
    await lastAction.scrollIntoViewIfNeeded();
    expect(await lastAction.evaluate(el=>{const r=el.getBoundingClientRect();const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !!hit&&el.contains(hit)})).toBe(true);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
  }
});

test('mobile date is keyboard-reachable; aligned metrics and demo records retain their date', async ({page}) => {
  await page.setViewportSize({width:320,height:750});
  await page.goto('/');
  await enter(page,'Rowan');
  const header=page.locator('header');
  await expect(header.getByRole('button',{name:/^Demo: data and storage$/i})).toHaveCount(0);
  await expect(header).not.toContainText(/Daily journal|Journal date|saved in this browser|private google sheets/i);
  await tab(page,'More');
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
  await expect(page.getByRole('heading',{name:'Day summary',exact:true})).toBeVisible();
  await tab(page,'Nutrition');
  await expect(button(page,'Back to demo day')).toHaveCount(0);
  await expect(date).toHaveValue('2026-12-09');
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


test('only contextual workout controls remain, and guide numbering does not collide at narrow widths', async ({page})=>{
  await page.goto('/');
  await expect(page.locator('main')).toContainText(/fictional|demo/i);
  await enter(page,'Rowan');
  await tab(page,'Home');
  const removed=()=>page.getByRole('button',{name:/^(?:Quick log|View the training week|Open meal journal|Log low readiness|Preview shorter session|Adjust session)$/i});
  await expect(removed()).toHaveCount(0);
  for(const [width,scale] of [[320,100],[390,100],[320,200],[390,200]]){
    await page.setViewportSize({width,height:800});
    await page.evaluate(size=>{document.documentElement.style.fontSize=size+'%'},scale);
    await tab(page,'Home');
    await button(page,'View today’s workout').click();
    await expect(removed()).toHaveCount(0);
    const dateLabel=(await page.locator('header .el-date-text time').textContent())!.trim();
    expect(dateLabel).not.toBe('');
    await expect(page.locator('.workout-header')).not.toContainText(dateLabel);
    const back=button(page,'Back to week');
    await expect(back).toBeVisible();
    expect(await back.innerText()).not.toContain('Back to week');
    const rows=page.locator('.fit-exercise-row');
    expect(await rows.count()).toBeGreaterThan(0);
    const positions=await rows.evaluateAll(elements=>elements.map(row=>{
      const box=(selector:string)=>row.querySelector(selector)!.getBoundingClientRect();
      return {row:row.getBoundingClientRect().toJSON(), n:box('.fit-exercise-number').toJSON(), name:box('.fit-exercise-name').toJSON(), chevron:box('.fit-exercise-chevron').toJSON()};
    }));
    for(const {row,n,name,chevron} of positions){
      expect(n.width).toBeGreaterThan(0);
      expect(chevron.width).toBeGreaterThan(0);
      expect(n.left).toBeGreaterThanOrEqual(row.left-1);
      expect(n.right).toBeLessThanOrEqual(name.left+1);
      expect(name.right).toBeLessThanOrEqual(chevron.left+1);
      expect(chevron.right).toBeLessThanOrEqual(row.right+1);
    }
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
    await back.click();
    await expect(page.getByRole('group',{name:'Choose a training day'})).toBeVisible();
    await expect(removed()).toHaveCount(0);
  }
});

test('ordinary exit does not save a workout, while a paused safety stop persists and never resumes',async({page})=>{
  await page.goto('/');
  await enter(page,'Rowan');
  await button(page,'View today’s workout').click();
  await button(page,'Begin workout').click();
  await button(page,'Start main workout').click();
  await button(page,'Pause workout').click();
  await expect(button(page,'Resume workout')).toBeVisible();
  await expect(button(page,'Safety stop')).toBeVisible();
  await button(page,'Exit workout').click();
  await button(page,'Keep workout').click();
  await expect(button(page,'Resume workout')).toBeVisible();
  await expect(button(page,'Finish workout')).toHaveCount(0);
  const workouts=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('eluniva:synthetic:data:v1:rowan')??'{}').workouts??[]);
  expect(await workouts()).toEqual([]);
  await button(page,'Exit workout').click();
  await button(page,'Confirm exit').click();
  await expect(button(page,'Begin workout')).toBeVisible();
  expect(await workouts()).toEqual([]);
  await button(page,'Begin workout').click();
  await button(page,'Start main workout').click();
  await button(page,'Pause workout').click();
  await button(page,'Safety stop').click();
  await expect(page.getByText('Stop recorded.',{exact:true})).toBeVisible();
  await expect(page.getByRole('region',{name:'Workout safety',exact:true})).toBeVisible();
  expect(await workouts()).toHaveLength(1);
  expect((await workouts())[0].outcome).toBe('stopped');
  await page.reload();
  await tab(page,'Home');
  await button(page,'View workout safety status').click();
  await expect(page.getByRole('region',{name:'Workout safety',exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:/^(?:Begin|Resume|Finish) workout$/i})).toHaveCount(0);
  expect(await workouts()).toHaveLength(1);
});

test('nutrition keeps prior dates on an edited record without duplicating the selected date',async({page})=>{
  await page.goto('/');
  await enter(page,'Rowan');
  await tab(page,'Nutrition');
  const date = page.getByLabel('Journal date',{exact:true});
  const meals = () => page.evaluate(() => JSON.parse(localStorage.getItem('eluniva:synthetic:data:v1:rowan')??'{}').meals??[]);
  await openMealDraft(page);
  await page.getByLabel('Meal name',{exact:true}).fill('Synthetic dated meal');
  await button(page,'Log meal').click();
  await expect(page.getByText('Meal logged.',{exact:true})).toBeVisible();
  const [original]=await meals();
  expect(original.date).toBe('2026-12-07');
  const entry=diaryEntry(page).filter({hasText:'Synthetic dated meal'});
  await expect(entry).toHaveCount(1);
  await expect(entry.locator('time')).toHaveCount(0);
  await date.fill('2026-12-09');
  await expect(button(page,'Back to demo day')).toHaveCount(0);
  await page.getByText('Other dates',{exact:true}).click();
  await expect(entry.locator('time')).toHaveAttribute('datetime','2026-12-07');
  await openEntry(entry);
  await entry.getByRole('button',{name:'Edit',exact:true}).click();
  await page.getByLabel('Portion (optional)',{exact:true}).fill('1 bowl');
  await button(page,'Save edit').click();
  await expect(page.getByText('Meal updated.',{exact:true})).toBeVisible();
  expect(await meals()).toEqual([{...original,portion:'1 bowl'}]);
});

test('changing the journal date pauses active training and cannot move a workout record',async({page})=>{
  await page.goto('/');
  await enter(page,'Rowan');
  await button(page,'View today’s workout').click();
  await button(page,'Begin workout').click();
  await button(page,'Start main workout').click();
  await page.getByText('Record exercise details',{exact:true}).click();
  await page.getByLabel('Actual sets').fill('3');
  const date=page.getByLabel('Journal date',{exact:true});
  await date.fill('2026-12-09');
  await expect(page.getByRole('heading',{name:'Workout paused.',exact:true})).toBeVisible();
  await expect(button(page,'Resume workout')).toHaveCount(0);
  await expect(button(page,'Finish workout')).toHaveCount(0);
  await button(page,'Return to workout date').click();
  await expect(date).toHaveValue('2026-12-07');
  await expect(button(page,'Finish workout')).toHaveCount(0);
  await button(page,'Resume workout').click();
  await page.getByText('Record exercise details',{exact:true}).click();
  await expect(page.getByLabel('Actual sets')).toHaveValue('3');
  await button(page,'Finish workout').click();
  await expect(page.getByText('Workout record saved.',{exact:true})).toBeVisible();
  const workouts=await page.evaluate(()=>JSON.parse(localStorage.getItem('eluniva:synthetic:data:v1:rowan')??'{}').workouts);
  expect(workouts).toHaveLength(1);
  expect(workouts[0]).toMatchObject({date:'2026-12-07',outcome:'completed',exercises:[{sets:3}]});
});

test('intentional rest stays distinct from a safety stop and leaves the seeded plan intact',async({page})=>{
  await page.goto('/');
  await enter(page,'Rowan');
  await button(page,'View today’s workout').click();
  await button(page,'Choose rest').click();
  await expect(page.getByRole('heading',{name:'Intentional recovery',exact:true})).toBeVisible();
  await button(page,'Confirm rest').click();
  await expect(page.getByText('Workout record saved.',{exact:true})).toBeVisible();
  const workouts=await page.evaluate(()=>JSON.parse(localStorage.getItem('eluniva:synthetic:data:v1:rowan')??'{}').workouts);
  expect(workouts).toHaveLength(1);
  expect(workouts[0]).toMatchObject({date:'2026-12-07',outcome:'recovery_chosen'});
  await page.reload();
  await tab(page,'Fitness');
  await button(page,'View training week').click();
  const trainingDays=page.getByRole('group',{name:'Choose a training day'});
  await expect(trainingDays.getByRole('button',{name:/recovery chosen/i})).toHaveCount(1);
  await expect(trainingDays.getByRole('button',{name:/stopped/i})).toHaveCount(0);
  await expect(trainingDays.getByRole('button')).toHaveCount(7);
});

test('safety stop from another selected date blocks and records the original workout only',async({page})=>{
  await page.goto('/');
  await enter(page,'Rowan');
  await button(page,'View today’s workout').click();
  await button(page,'Begin workout').click();
  await button(page,'Start main workout').click();
  const date=page.getByLabel('Journal date',{exact:true});
  await date.fill('2026-12-09');
  await expect(page.getByRole('heading',{name:'Workout paused.',exact:true})).toBeVisible();
  await button(page,'Safety stop').click();
  await expect(page.getByText('Stop recorded.',{exact:true})).toBeVisible();
  await expect(date).toHaveValue('2026-12-07');
  await expect(page.getByRole('region',{name:'Workout safety',exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:/^(?:Begin|Resume|Finish) workout$/i})).toHaveCount(0);
  const workouts=await page.evaluate(()=>JSON.parse(localStorage.getItem('eluniva:synthetic:data:v1:rowan')??'{}').workouts);
  expect(workouts).toHaveLength(1);
  expect(workouts[0]).toMatchObject({date:'2026-12-07',outcome:'stopped'});
});

test('R12 keeps checklist, tasks and recurring habits out of the current app',async({page})=>{
  await page.goto('/');
  await enter(page,'Rowan');
  const nav=page.getByRole('navigation',{name:'Main navigation'});
  await expect(nav.getByRole('button')).toHaveText(['Home','Fitness','Nutrition','Progress','More']);
  const outsideScope=/\b(?:daily checklist|task management|recurring habits|add task|new task|add habit|new habit|repeat every|habit reminders)\b/i;
  for(const route of ['Home','Fitness','Nutrition','Progress','More']){
    await tab(page,route);
    await expect(page.getByRole('main').getByText(outsideScope)).toHaveCount(0);
    await expect(page.getByRole('main').getByRole('button',{name:outsideScope})).toHaveCount(0);
  }
  await tab(page,'Home');
  await expect(button(page,'View today’s workout')).toBeVisible();
  await expect(page.locator('.el-metrics')).toBeVisible();
});

test('R03 Training Week opens scheduled, rest and no-plan dates directly',async({page})=>{
  await page.goto('/');
  await enter(page,'Rowan');
  await tab(page,'Fitness');
  await button(page,'View training week').click();
  const strip=page.getByRole('group',{name:'Choose a training day'});
  const date=page.getByLabel('Journal date',{exact:true});
  await expect(strip.getByRole('button')).toHaveCount(7);
  await expect(page.getByRole('heading',{name:'Upcoming',exact:true})).toBeVisible();
  await button(page,'Next week').click();
  await expect(date).toHaveValue('2026-12-07');
  await expect(strip.getByRole('button',{name:/no plan/i})).toHaveCount(7);
  await button(page,'Previous week').click();
  await strip.getByRole('button',{name:/Mon.*7.*Dec.*Planned/i}).click();
  await expect(page.getByRole('heading',{name:'Lower body strength',exact:true})).toBeVisible();
  await button(page,'Back to week').click();
  await strip.getByRole('button',{name:/Tue.*8.*Dec.*Rest/i}).click();
  await expect(date).toHaveValue('2026-12-08');
  await expect(page.getByRole('heading',{name:'Rest and recovery.',exact:true})).toBeVisible();
  await button(page,'Back to week').click();
  for(const [day,i] of ['Wed','Thu','Fri','Sat','Sun'].map((day,index)=>[day,index+9] as const)){
    const selected=strip.getByRole('button',{name:new RegExp(day+'.*'+i+'.*Dec.*(?:Planned|Rest)','i')});
    const label=(await selected.getAttribute('aria-label'))!;
    await selected.click();
    await expect(date).toHaveValue('2026-12-'+String(i).padStart(2,'0'));
    if(/Rest/.test(label)){
      await expect(page.getByRole('heading',{name:'Rest and recovery.',exact:true})).toBeVisible();
    }else{
      await expect(button(page,'Begin workout')).toBeVisible();
    }
    await button(page,'Back to week').click();
  }
  await page.getByLabel('Open calendar picker',{exact:true}).click();
  const month=page.getByRole('group',{name:'Choose a calendar date'});
  await button(month,'Next month').click();
  await month.locator('[data-date="2027-01-04"]').click();
  await expect(date).toHaveValue('2027-01-04');
  await expect(page.getByRole('heading',{name:'No workout planned.',exact:true})).toBeVisible();
  const data=await page.evaluate(()=>JSON.parse(localStorage.getItem('eluniva:synthetic:data:v1:rowan')??'{}'));
  expect(data.workouts??[]).toHaveLength(0);
});

test('diary leads and planned choices never count as actual food',async({page})=>{
  await page.setViewportSize({width:320,height:800});
  await page.goto('/');
  await enter(page,'Rowan');
  await tab(page,'Nutrition');
  const diary=page.getByRole('region',{name:'Meal journal for the selected day'});
  await expect(diaryEntry(page)).toHaveCount(0);
  await page.getByText('Planned meals',{exact:true}).click();
  await page.getByText('Set up planned meals',{exact:true}).click();
  await page.getByText('Choose a meal idea',{exact:true}).click();
  await button(page,'Chana, rice and cucumber').click();
  await expect(diaryEntry(page)).toHaveCount(0);
  expect(await diaryEntry(diary).count()).toBe(0);
  await openMealDraft(page);
  const name=page.getByLabel('Meal name',{exact:true});
  await expect(name).toBeFocused();
  await expect(name).toHaveValue('');
  await name.fill('Synthetic diary-only meal');
  await button(page,'Log meal').click();
  await expect(diary.getByText('Synthetic diary-only meal',{exact:true})).toBeVisible();
  await page.reload();
  await tab(page,'Nutrition');
  await expect(diary.getByText('Synthetic diary-only meal',{exact:true})).toBeVisible();
  await expect(diary.getByText('Chana, rice and cucumber',{exact:true})).toHaveCount(0);
});

test('R01 R11 R12 R14 concise Home shows only truthful review and activity',async({page})=>{
  await page.goto('/');
  await expect(page.locator('main')).toContainText(/fictional|demo/i);
  await enter(page,'Rowan');
  await tab(page,'Home');
  await expect(page.locator('main h1')).not.toContainText(/demo/i);
  await expect(button(page,/quick log|manual steps|sync apple/i)).toHaveCount(0);
  await expect(page.locator('.el-metrics')).toContainText(/unavailable|not logged/i);
  await expect(page.getByLabel(/journal date/i)).toBeVisible();
  await tab(page,'More');
  await expect(page.locator('main')).toContainText(/fictional entries are stored only in this browser/i);
  await tab(page,'Progress');
  await expect(page.locator('main')).not.toContainText(/compulsory|catch up|check off|low readiness|you failed/i);
});

test('R02 reviewed reusable programme resolves versioned workouts and rest across dates and reload',async({page})=>{
  const activation=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('eluniva:synthetic:programme:v1:rowan')??'null'));
  const workoutRecords=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('eluniva:synthetic:data:v1:rowan')??'{}').workouts??[]);
  await page.goto('/');
  await enter(page,'Rowan');
  await workout(page,false);
  const [prior]=await workoutRecords();
  await tab(page,'Fitness');
  await button(page,'Programme settings').click();
  await button(page,'Review Studio Foundations').click();
  await button(page,'Cancel').click();
  expect(await activation()).toBeNull();
  await button(page,'Review Studio Foundations').click();
  await button(page,'Confirm activation').click();
  await expect(page.locator('main')).toContainText('Studio Foundations · Starts');
  const saved=await activation();
  expect(saved).toMatchObject({programmeId:'studio-foundations',version:1,startDate:'2026-12-14'});
  await expect(page.locator('main')).toContainText('Studio Foundations');
  const date=page.getByLabel('Journal date',{exact:true});
  const choose=async (value:string)=>{
    await tab(page,'Home');
    await tab(page,'Fitness');
    await button(page,'View training week').click();
    await page.getByLabel('Open calendar picker',{exact:true}).click();
    await page.getByRole('group',{name:'Choose a calendar date'}).locator(`[data-date="${value}"]`).click();
    await expect(date).toHaveValue(value);
    const open=button(page,'View workout');
    if(await open.isVisible())await open.click();
  };
  await choose('2026-12-14');
  const first=(await page.locator('main h1').textContent())?.trim();
  expect(first).toBeTruthy();
  await expect(button(page,'Begin workout')).toBeVisible();
  await page.reload();
  await choose('2026-12-14');
  await expect(page.locator('main h1')).toHaveText(first!);
  expect(await activation()).toEqual(saved);
  await choose('2026-12-15');
  await expect(page.getByRole('heading',{name:'Rest and recovery.',exact:true})).toBeVisible();
  await choose('2026-12-21');
  await expect(page.locator('main h1')).toHaveText(first!);
  await choose('2026-12-28');
  await expect(page.getByRole('heading',{name:'No workout planned.',exact:true})).toBeVisible();
  expect(await workoutRecords()).toEqual([prior]);
});

test('R04 R05 R06 phase navigation and explicit end retain partial actuals without completion',async({page})=>{
  const records=(profile:string)=>page.evaluate(key=>JSON.parse(localStorage.getItem('eluniva:synthetic:data:v1:'+key)??'{}').workouts??[],profile);
  await page.goto('/');
  for (const [person, mode, outcome] of [['Rowan','exit','skipped'],['Jules','stop','stopped']]) {
    await enter(page,person);
    await button(page,'View today’s workout').click();
    await expect(page.locator('main')).toContainText(/warm.up/i);
    await expect(page.locator('main')).toContainText(/cooldown/i);
    await button(page,'Begin workout').click();
    await button(page,'Start main workout').click();
    await page.getByText('Record exercise details',{exact:true}).click();
    await page.getByLabel('Actual sets').fill('2');
    await page.getByLabel('Actual load (kg)').fill('0');
    await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'Home',exact:true}).click();
    await expect(page.getByText('Finish or exit this workout before opening another tab.',{exact:true})).toBeVisible();
    await button(page,'Go to cooldown').click();
    await expect(page.locator('main')).toContainText(/cooldown/i);
    await button(page,'Pause workout').click();
    await expect(button(page,'Resume workout')).toBeVisible();
    await button(page,'Resume workout').click();
    if(mode==='exit'){
      await button(page,'Exit workout').click();
      await button(page,'Confirm exit').click();
    }else{
      await button(page,'Safety stop').click();
      await expect(page.getByRole('region',{name:'Workout safety',exact:true})).toBeVisible();
      await expect(button(page,/^(Begin|Resume|Finish) workout$/i)).toHaveCount(0);
      await expect(button(page,/shorter session|substitute|adjust session/i)).toHaveCount(0);
    }
    await expect(page.getByText(mode==='exit'?'Workout ended early. Activity saved.':'Stop recorded.',{exact:true})).toBeVisible();
    const rows=await records(person.toLowerCase());
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({date:'2026-12-07',outcome,exercises:[{sets:2,reps:null,loadKg:0}]});
    await page.reload();
    await tab(page,'Progress');
    await expect(page.locator('main')).not.toContainText(/1 completed or modified/i);
    expect(await records(person.toLowerCase())).toEqual(rows);
    await signOut(page);
  }
});

test('R08 R09 R10 diary preserves legacy slots, drafts recent foods, safely retries and recalculates confirmed totals',async({page})=>{
  const key='eluniva:synthetic:data:v1:rowan';
  const entries=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)??'{}').meals??[],key);
  await page.goto('/');
  await enter(page,'Rowan');
  const legacy={id:'legacy-unslotted',date:'2026-12-07',name:'Legacy synthetic food',portion:null,calories:null,protein:null,carbs:null,fat:null,fibre:null};
  await page.evaluate(({key,legacy})=>{
    const saved=JSON.parse(localStorage.getItem(key)??'{}');
    localStorage.setItem(key,JSON.stringify({...saved,meals:[legacy]}));
  },{key,legacy});
  await page.reload();
  await tab(page,'Nutrition');
  const diary=page.getByRole('region',{name:'Meal journal for the selected day'});
  for(const slot of ['Breakfast','Lunch','Dinner','Snacks']) {
    await expect(diary.getByRole('region',{name:slot,exact:true})).toBeVisible();
  }
  await expect(diary.getByRole('region',{name:'Unassigned',exact:true})).toContainText(legacy.name);
  await expect(page.getByLabel('Journal date',{exact:true})).toHaveValue('2026-12-07');
  await openMealDraft(page,'breakfast');
  await page.getByLabel('Meal name',{exact:true}).fill('Synthetic unsweetened tea');
  await page.getByLabel('Portion (optional)',{exact:true}).fill('1 cup');
  await page.getByText('Optional nutrition values',{exact:true}).click();
  await page.getByLabel('Calories (kcal)',{exact:true}).fill('0');
  await page.evaluate(key=>{
    const original=Storage.prototype.setItem;
    Storage.prototype.setItem=function(k,v) {
      if(k===key){Storage.prototype.setItem=original;throw new Error('Synthetic one-time browser write failure');}
      return original.call(this,k,v);
    };
  },key);
  await button(page,'Log meal').click();
  await expect(page.getByRole('alert')).toContainText('Meal was not saved.');
  expect(await entries()).toEqual([legacy]);
  await expect(page.getByLabel('Meal name',{exact:true})).toHaveValue('Synthetic unsweetened tea');
  await button(page,'Log meal').click();
  const breakfast=diary.getByRole('region',{name:'Breakfast',exact:true});
  await expect(diaryEntry(breakfast)).toHaveCount(1);
  const first=(await entries()).find((m:{id:string})=>m.id!==legacy.id);
  expect(first).toMatchObject({date:'2026-12-07',mealSlot:'breakfast',calories:0,protein:null});
  const totals = await openTotals(page);
  await expect(totals).toContainText(/0 kcal.*Partial.*1 of 2/);
  await expect(totals).toContainText(/Protein\s*Not recorded.*0 of 2/i);
  await page.getByLabel('Journal date',{exact:true}).fill('2026-12-09');
  const dinner=diary.getByRole('region',{name:'Dinner',exact:true});
  await button(dinner,'Add food to dinner').click();
  await button(dinner,first.name).click();
  expect(await entries()).toHaveLength(2);
  await expect(page.getByLabel('Meal name',{exact:true})).toBeFocused();
  const portion=page.getByLabel('Portion (optional)',{exact:true});
  await expect(portion).toHaveValue('1 cup');
  await portion.fill('2 cups');
  await button(page,'Save repeat').click();
  await expect(page.getByRole('alert')).toContainText(/Confirm the nutrition values/);
  await page.getByLabel('These nutrition values apply to the edited portion.').check();
  await button(page,'Save repeat').click();
  const repeated=diaryEntry(dinner);
  await expect(repeated).toContainText('2 cups');
  const repeat=(await entries()).find((m:{date:string})=>m.date==='2026-12-09');
  expect(repeat).toMatchObject({mealSlot:'dinner',calories:0});
  expect(repeat.id).not.toBe(first.id);
  await openEntry(repeated);
  await button(repeated,'Edit').click();
  await page.getByText('Optional nutrition values',{exact:true}).click();
  await page.getByLabel('Calories (kcal)',{exact:true}).fill('45');
  await page.getByLabel('Protein (g)',{exact:true}).fill('6.25');
  await button(page,'Save edit').click();
  await expect(repeated).toContainText('45 kcal');
  expect((await entries()).find((m:{date:string})=>m.date==='2026-12-09')).toMatchObject({id:repeat.id,calories:45});
  await tab(page,'Home');
  await expect(page.locator('.el-metrics')).toContainText('45');
  await tab(page,'Progress');
  await expect(page.locator('main')).toContainText(/6\.25 g/);
  await tab(page,'Nutrition');
  await openEntry(repeated);
  await button(repeated,'Delete').click();
  await button(repeated,'Confirm delete').click();
  await expect(repeated).toHaveCount(0);
  await tab(page,'Home');
  await expect(page.locator('.el-metrics')).not.toContainText('45');
  await tab(page,'Progress');
  await expect(page.locator('main')).not.toContainText(/6\.25 g/);
  await page.reload();
  expect(await entries()).toEqual([legacy,first]);
});

test('Home restores the original full-width photograph without hiding the workout action', async ({ page }) => {
  await page.goto('/')
  await enter(page, 'Rowan')
  for (const [width, height] of [[320, 568], [390, 844]]) {
    await page.setViewportSize({ width, height })
    const hero = page.locator('.el-home > figure')
    const image = hero.locator('img')
    const action = button(page, 'View today’s workout')
    await expect(image).toHaveAttribute('src', /home-editorial-v1-480\.webp$/)
    await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)
    const [photo, section, workout, navigation] = await Promise.all([
      hero.boundingBox(), page.locator('.el-home').boundingBox(), action.boundingBox(), page.getByRole('navigation').boundingBox(),
    ])
    if (!photo || !section || !workout || !navigation) throw new Error('Home layout is missing')
    expect(photo.width).toBeCloseTo(section.width)
    expect(photo.width / photo.height).toBeGreaterThan(1.9)
    expect(photo.height).toBeLessThanOrEqual(190)
    expect(workout.y).toBeGreaterThan(photo.y + photo.height)
    expect(workout.y + workout.height).toBeLessThan(navigation.y)
    await expect(page.getByRole('heading', { name: 'Day summary' })).toBeVisible()
  }
  await button(page, 'View today’s workout').click()
  await expect(button(page, 'Begin workout')).toBeVisible()
})

test('R03 DES-015 opens a keyboard navigable month calendar without changing journal history', async ({page}) => {
  await page.goto('/');
  await enter(page,'Rowan');
  await tab(page,'Fitness');
  await button(page,'View training week').click();
  const trigger=button(page,'Open calendar picker');
  const panel=page.getByRole('group',{name:'Choose a calendar date'});
  const day=(date:string)=>panel.locator(`[data-date="${date}"]`);
  const date=page.getByLabel('Journal date',{exact:true});
  await expect(panel).toHaveCount(0);
  await trigger.click();
  await expect(panel.getByRole('heading',{name:'December 2026'})).toBeVisible();
  await expect(day('2026-12-07')).toBeFocused();
  await expect(day('2026-12-07')).toHaveAttribute('aria-current','date');
  await expect(day('2026-12-07')).toHaveAttribute('aria-pressed','true');
  await expect(day('2026-12-08')).toHaveAccessibleName(/Tuesday, 8 December 2026, Rest/i);
  await page.keyboard.press('ArrowRight');
  await expect(day('2026-12-08')).toBeFocused();
  await page.keyboard.press('PageDown');
  await expect(panel.getByRole('heading',{name:'January 2027'})).toBeVisible();
  await expect(day('2027-01-08')).toBeFocused();
  await expect(date).toHaveValue('2026-12-07');
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(trigger).toBeFocused();
  for(const [width,scale] of [[320,100],[390,100],[320,200],[390,200]]) {
    await page.setViewportSize({width,height:800});
    await page.evaluate(size=>{document.documentElement.style.fontSize=size+'%'},scale);
    await trigger.click();
    await expect(panel.getByRole('heading',{name:'December 2026'})).toBeVisible();
    const box=await day('2026-12-07').boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(44);
    expect(box?.height).toBeGreaterThanOrEqual(44);
    expect(await panel.locator('.fit-month-dates').evaluate(node=>node.scrollWidth-node.clientWidth)).toBeLessThanOrEqual(1);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await button(panel,'Current week').click();
    await expect(trigger).toBeFocused();
  }
  await trigger.click();
  await day('2026-12-08').click();
  await expect(date).toHaveValue('2026-12-08');
  await expect(page.getByRole('heading',{name:'Rest and recovery.',exact:true})).toBeVisible();
  await button(page,'Back to week').click();
  await trigger.click();
  await expect(day('2026-12-07')).toHaveAttribute('aria-current','date');
  await expect(day('2026-12-07')).toHaveAttribute('aria-pressed','false');
  await expect(day('2026-12-08')).toHaveAttribute('aria-pressed','true');
});
