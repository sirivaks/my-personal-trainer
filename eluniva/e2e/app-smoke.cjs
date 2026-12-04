'use strict';
const assert = require('node:assert/strict');
const expectText = async (locator,re) => assert.match(await locator.innerText(), re);
const button = (p,name) => p.getByRole('button',{name,exact:typeof name==='string'});
const diaryEntry = (p) => p.locator('details.diary-entry');
async function openEntry(entry) {
  if ((await entry.getAttribute('open')) === null) await entry.locator('summary').click();
}
async function openTotals(page) {
  const totals=page.locator('details.diary-totals');
  if ((await totals.getAttribute('open')) === null) await totals.locator('summary').click();
  return totals.locator('.diary-nutrient-list');
}
async function upright(page) {
  const abnormal = await page.evaluate(() => Array.from(document.querySelectorAll('body *')).filter(el =>
    el.getClientRects().length && (el.matches('input,textarea,select,svg text') || Array.from(el.childNodes).some(n => n.nodeType === Node.TEXT_NODE && n.textContent.trim()))
      && getComputedStyle(el).fontStyle !== 'normal').map(el => [el.tagName,el.textContent.trim().slice(0,55),getComputedStyle(el).fontStyle]));
  assert.deepEqual(abnormal, [], 'Founder requires all rendered lettering upright');
}
async function reflow(page,width) {
  assert.equal(await page.evaluate(() => innerWidth),width,'CSS viewport mismatch');
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1),'Horizontal page overflow at '+width);
  await upright(page);
}

async function enter(page,name) {
  await button(page,'Enter as '+name).click();
  await button(page,'Home').waitFor();
}
async function tab(page,name) {
  await page.getByRole('navigation').getByRole('button',{name,exact:true}).click();
  await upright(page);
}
async function steps(page,value) {
  await tab(page,'More');
  const manual=page.getByText('Manual steps',{exact:true});
  await manual.click();
  const field=page.getByLabel(/^(Demo )?steps$/i);
  await field.fill(value);
  await button(page,'Save steps').click();
  await page.getByText('Manual steps saved.',{exact:true}).waitFor();
  await tab(page,'Home');
  await expectText(page.locator('main'), new RegExp(value.replace(/\B(?=(\d{3})+(?!\d))/g,',?')));
}
const mealName='Synthetic Rowan meal';
async function openMealDraft(page,slot='lunch') {
  await button(page,'Add food to '+slot).click();
  await button(page,'Enter food manually').click();
}
async function meals(page) {
  await tab(page,'Nutrition');
  await openMealDraft(page);
  const field=page.getByLabel('Meal name',{exact:true});
  await field.fill(mealName);
  await page.getByText('Optional nutrition values',{exact:true}).click();
  await page.getByLabel('Calories (kcal)',{exact:true}).fill('0');
  await button(page,'Log meal').click();
  const entry=diaryEntry(page).filter({hasText:mealName});
  await entry.waitFor();
  await expectText(entry,/0 kcal/);
  await openEntry(entry);
  await expectText(entry,/not recorded/i);
  await openMealDraft(page);
  await field.fill('Synthetic Rowan unknown meal');
  await button(page,'Log meal').click();
  await page.getByText('Synthetic Rowan unknown meal',{exact:true}).waitFor();
  await expectText(await openTotals(page),/partial/i);
  await openEntry(entry);
  await button(entry,'Edit').click();
  await page.getByLabel('Portion (optional)',{exact:true}).fill('1.5 bowls');
  await page.getByLabel('These nutrition values apply to the edited portion.').check();
  await button(page,'Save edit').click();
  await page.getByText('Meal updated.',{exact:true}).waitFor();
  assert.equal(await entry.count(),1);
  await expectText(entry,/1\.5 bowls/);
  await openEntry(entry);
  await button(entry,'Repeat as draft').click();
  assert.equal(await entry.count(),1);
  await button(page,'Save repeat').click();
  await page.getByText('Meal logged.',{exact:true}).waitFor();
  assert.equal(await entry.count(),2);
  const repeated=entry.last();
  await openEntry(repeated);
  await button(repeated,'Delete').click();
  await button(repeated,'Keep entry').click();
  assert.equal(await entry.count(),2);
  await button(repeated,'Delete').click();
  await button(repeated,'Confirm delete').click();
  await page.getByText('Meal deleted.',{exact:true}).waitFor();
  assert.equal(await entry.count(),1);
}
async function signOut(page, nextLabel='Enter as Rowan') {
  await tab(page,'More');
  await button(page,/^sign out$/i).click();
  await button(page,nextLabel).waitFor();
  assert.equal(await page.getByText(mealName,{exact:true}).count(),0);
}
async function layout(page) {
  for(const width of [320,390]){
    await page.setViewportSize({width,height:844});
    for(const route of ['Home','Fitness','Nutrition','Progress','More']){
      await tab(page,route);
      await reflow(page,width);
      if(route==='Fitness'){await button(page,'Training calendar').click();await reflow(page,width);}
    }
  }
  await page.setViewportSize({width:320,height:844});
  await page.addStyleTag({content:'html { font-size: 200% !important; }'});
  for(const route of ['Home','Fitness','Nutrition','Progress','More']){
    await tab(page,route);
    await reflow(page,320);
    if(route==='Fitness'){await button(page,'Training calendar').click();await reflow(page,320);}
  }
  await page.evaluate(()=>[...document.querySelectorAll('style')].find(el=>el.textContent.includes('font-size: 200%'))?.remove());
}

module.exports = {assert, expectText, button, upright, reflow, enter, tab, steps, meals, signOut, layout, mealName, openMealDraft, diaryEntry, openEntry, openTotals};
