import { test, expect, type Page } from '@playwright/test'
import smoke from './app-smoke.cjs'
const { button, enter, tab, signOut } = smoke

const storedDraft = 'eluniva:synthetic:workout-draft:v1:rowan'
const storedRecords = 'eluniva:synthetic:data:v1:rowan'
const records = (page:Page) => page.evaluate(key => JSON.parse(localStorage.getItem(key)??'{}').workouts??[],storedRecords)
const draft = (page:Page) => page.evaluate(key => JSON.parse(localStorage.getItem(key)??'null'),storedDraft)
async function start(page:Page){
  await page.goto('/')
  await enter(page,'Rowan')
  await button(page,'View today’s workout').click()
  await button(page,'Begin workout').click()
  await button(page,'Start main workout').click()
}
async function reopen(page:Page){
  const context=page.context()
  const origin=new URL(page.url()).origin
  const fresh=await context.newPage()
  await page.close()
  await fresh.goto(origin+'/#fitness')
  return fresh
}
async function failNextRecord(page:Page,persistBeforeThrow=false){
  await page.evaluate(({key,persist})=>{
    const set=Storage.prototype.setItem
    Storage.prototype.setItem=function(k,v){
      if(k!==key)return set.call(this,k,v)
      Storage.prototype.setItem=set
      if(persist)set.call(this,k,v)
      throw new DOMException('Synthetic fault','QuotaExceededError')
    }
  },{key:storedRecords,persist:persistBeforeThrow})
}

test('tab closure restores the original workout paused, preserves entries, and isolates demo accounts',async({page})=>{
  await start(page)
  await page.getByText('Record exercise details',{exact:true}).click()
  await page.getByLabel('Actual sets',{exact:true}).fill('2')
  const id=(await draft(page)).anchor.id
  expect(await records(page)).toHaveLength(0)
  const recovered=await reopen(page)
  await expect(button(recovered,'Open saved workout')).toBeVisible()
  await signOut(recovered)
  await enter(recovered,'Jules')
  await tab(recovered,'Fitness')
  await expect(button(recovered,'Open saved workout')).toHaveCount(0)
  await signOut(recovered)
  await enter(recovered,'Rowan')
  await tab(recovered,'Fitness')
  await button(recovered,'Open saved workout').click()
  await expect(recovered.getByRole('heading',{name:'Workout paused.'})).toBeVisible()
  await expect(button(recovered,'Finish workout')).toHaveCount(0)
  await button(recovered,'Resume workout').click()
  await recovered.getByText('Record exercise details',{exact:true}).click()
  await expect(recovered.getByLabel('Actual sets',{exact:true})).toHaveValue('2')
  await button(recovered,'Finish workout').evaluate((el:HTMLButtonElement)=>{el.click();el.click()})
  await expect(recovered.getByText('Workout record saved.',{exact:true})).toBeVisible()
  expect(await records(recovered)).toMatchObject([{id,date:'2026-12-07',outcome:'completed',exercises:[{name:'Chair squat',sets:2}]}])
  expect(await draft(recovered)).toBeNull()
})

test('workout retry after tab closure keeps exact payload, and ambiguous success never resubmits',async({page})=>{
  await start(page)
  await page.getByLabel('Optional session load (kg)',{exact:true}).fill('15')
  await failNextRecord(page)
  await button(page,'Finish workout').click()
  await expect(page.getByText('Could not save the workout record. Retry to save the same record.',{exact:true})).toBeVisible()
  const pending=(await draft(page)).submission
  expect(await records(page)).toHaveLength(0)
  const recovered=await reopen(page)
  await button(recovered,'Open saved workout').click()
  await expect(button(recovered,'Resume workout')).toHaveCount(0)
  await failNextRecord(recovered,true)
  await button(recovered,'Retry saving workout').click()
  await expect(recovered.getByText('Could not save the workout record. Retry to save the same record.',{exact:true})).toBeVisible()
  expect(await records(recovered)).toEqual([pending])
  const reconciled=await reopen(recovered)
  await expect(button(reconciled,'Training calendar')).toBeVisible()
  await expect(button(reconciled,'Open saved workout')).toHaveCount(0)
  expect(await records(reconciled)).toEqual([pending])
})

test('an unsaved safety stop survives tab closure and never offers resume',async({page})=>{
  await start(page)
  await page.getByLabel('Optional session load (kg)',{exact:true}).fill('15')
  await failNextRecord(page)
  await button(page,'Safety stop').click()
  const pending=(await draft(page)).submission
  expect(pending.outcome).toBe('stopped')
  expect(await records(page)).toHaveLength(0)
  const recovered=await reopen(page)
  await button(recovered,'Review unsaved stop').click()
  await expect(button(recovered,'Resume workout')).toHaveCount(0)
  await expect(button(recovered,'Finish workout')).toHaveCount(0)
  await button(recovered,'Retry saving stop').click()
  await expect(recovered.getByText('Stop recorded.',{exact:true})).toBeVisible()
  expect(await records(recovered)).toEqual([pending])
  await expect(button(recovered,'Begin workout')).toHaveCount(0)
})

test('the synthetic workout overview and active cooldown show ordered optional stretching instructions',async({page})=>{
  await page.goto('/')
  await enter(page,'Rowan')
  await button(page,'View today’s workout').click()
  await page.getByText('Cooldown',{exact:true}).click()
  const steps=page.getByRole('list',{name:'Cooldown sequence'}).getByRole('listitem')
  await expect(steps).toHaveCount(3)
  await expect(steps.nth(0)).toContainText('Walk at an easy pace')
  await expect(steps.nth(1)).toContainText('Supported calf stretch')
  await expect(steps.nth(2)).toContainText('Lying hamstring stretch')
  await expect(steps.nth(2)).toContainText('Optional')
  await button(page,'Begin workout').click()
  await button(page,'Start main workout').click()
  await button(page,'Go to cooldown').click()
  await expect(page.getByRole('heading',{name:'Cooldown',exact:true})).toBeVisible()
  await expect(steps).toHaveCount(3)
  await expect(button(page,'Safety stop')).toBeVisible()
  expect(await records(page)).toHaveLength(0)
})

test('workout bounds prevent invalid saves and safety stop retains prior valid entries', async ({page}) => {
  await page.goto('/');
  await page.getByRole('button',{name:'Enter as Rowan',exact:true}).click();
  await page.getByRole('button',{name:'View today’s workout',exact:true}).click();
  await page.getByRole('button',{name:'Begin workout',exact:true}).click();
  await page.getByRole('button',{name:'Start main workout',exact:true}).click();
  await page.getByText('Record exercise details',{exact:true}).click();
  const sets=page.getByLabel('Actual sets',{exact:true});
  const reps=page.getByLabel('Actual reps',{exact:true});
  const load=page.getByLabel('Actual load (kg)',{exact:true});
  const sessionLoad=page.getByLabel('Optional session load (kg)',{exact:true});
  await expect(sets).toHaveAttribute('max','50');
  await expect(reps).toHaveAttribute('max','1000');
  await expect(load).toHaveAttribute('max','500');
  await sets.fill('50');
  await reps.fill('1000');
  await load.fill('0');
  await sessionLoad.fill('500');
  await sets.fill('51');
  await sessionLoad.fill('500.1');
  await page.getByRole('button',{name:'Finish workout',exact:true}).click();
  await expect(page.getByRole('alert')).toContainText('0 to 500 kg');
  await sessionLoad.fill('500');
  await page.getByRole('button',{name:'Finish workout',exact:true}).click();
  await expect(page.getByRole('alert')).toContainText('0 to 50 sets');
  await sessionLoad.fill('500.1');
  const recovered=await reopen(page);
  await button(recovered,'Open saved workout').click();
  // A stop from the paused recovery screen must not require repairing the
  // draft, and must retain the valid values from before the rejected edits.
  await button(recovered,'Safety stop').click();
  await expect(recovered.getByText('Stop recorded.',{exact:true})).toBeVisible();
  await expect(recovered.getByText('Any invalid edits were not saved. Earlier valid entries were kept.',{exact:true})).toBeVisible();
  const rows=await records(recovered);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({outcome:'stopped',loadKg:500,exercises:[{sets:50,reps:1000,loadKg:0}]});
});

test('imported fictional workout retains authored phases and actuals across a closed tab',async({page})=>{
  await page.goto('/')
  await enter(page,'Rowan')
  await tab(page,'Fitness')
  await button(page,'Programme settings').click()
  await page.getByText('Try a fictional programme',{exact:true}).click()
  await button(page,'Load sample programme').click()
  await page.getByLabel('Preview start date').fill('2027-02-01')
  await button(page,'Review activation').click()
  await button(page,'Confirm fictional programme').click()
  await button(page,'Open imported training week').click()
  const week=page.getByRole('group',{name:'Choose a training day'})
  await week.getByRole('button',{name:/Mon 1 Feb, Planned/}).click()
  await button(page,'Begin workout').click()
  await expect(page.getByRole('heading',{name:'Warm-up',exact:true})).toBeVisible()
  await expect(page.getByText('Easy walking',{exact:true})).toBeVisible()
  await button(page,'Start main workout').click()
  await expect(page.getByRole('heading',{name:'Chair sit-to-stand',exact:true})).toBeVisible()
  await expect(page.getByText(/8 min planned · 2 sets · 6 reps · 45 s rest/)).toBeVisible()
  await page.getByText('Record exercise details',{exact:true}).click()
  await expect(page.getByLabel('Actual sets',{exact:true})).toHaveValue('')
  await page.getByLabel('Actual sets',{exact:true}).fill('3')
  await page.getByLabel('Actual load (kg)',{exact:true}).fill('0')
  const saved=await draft(page)
  expect(saved.anchor.importedOccurrenceId).toMatch(/2027-02-01:2027-02-01$/)
  expect(await records(page)).toHaveLength(0)
  const recovered=await reopen(page)
  await button(recovered,'Open saved workout').click()
  await expect(recovered.getByRole('heading',{name:'Workout paused.'})).toBeVisible()
  await button(recovered,'Resume workout').click()
  await expect(recovered.getByRole('heading',{name:'Chair sit-to-stand',exact:true})).toBeVisible()
  await recovered.getByText('Record exercise details',{exact:true}).click()
  await expect(recovered.getByLabel('Actual sets',{exact:true})).toHaveValue('3')
  await button(recovered,'Go to cooldown').click()
  await expect(recovered.getByText('Gentle calf stretch',{exact:true})).toBeVisible()
  await button(recovered,'Finish workout').click()
  await expect(recovered.getByRole('heading',{name:'Workout record'})).toBeVisible()
  expect(await records(recovered)).toMatchObject([{id:saved.anchor.id,date:'2027-02-01',outcome:'completed',exercises:[{name:'Chair sit-to-stand',sets:3,loadKg:0}]}])
  expect(await draft(recovered)).toBeNull()
})
