import {createHash} from 'node:crypto';
import {SHEETS_HEADER} from '../src/data/sheetsCodec';
import {expect,test} from '@playwright/test';
import {nativeTabs,nativeWorkout} from '../src/data/macNativeQaFixtures';

const docId='example-automated-document',sheetId='example-automated-workbook';
const journalId='example-private-journal-id';
const originalOwner='subject-automated-owner';
const previewOnly=process.env.ELUNIVA_AUTOMATED_LEVEL==='preview';
const access='ya29.automated-pilot-value-not-real';
const gaps=/Create (two )?private test files|Start with an empty journal|Enter as Rowan|Enter as Jules|Try a fictional programme|Back to demo day|Demo only/i;
test('the normal Mac app has no demo entry and restores only the authorized owner plans',async({page,context})=>{
 let account='owner@example.test',subject=originalOwner,shared=false,reads=0,journalReads=0,saves=0,metadataReads=0;
 let denyFirstRead=true,releaseReview:()=>void=()=>{};
 const firstReview=new Promise<void>(resolve=>{releaseReview=resolve;});
 const originalRow={id:'prior-record-id',date:'2026-12-08',name:'Earlier recorded meal',portion:null,calories:110,protein:null,carbs:null,fat:null,fibre:null,mealSlot:'breakfast'};
 const rows:unknown[][]=[[...SHEETS_HEADER],[1,'prior-operation',originalOwner,'meals',originalRow.id,0,'save','2026-12-07T02:00:00.000Z',JSON.stringify(originalRow)]];
 await context.route('**/*',async route=>{
  const u=new URL(route.request().url()),path=decodeURIComponent(u.pathname);
  const headers={'Access-Control-Allow-Origin':'*'};
  const reply=(v:unknown)=>route.fulfill({contentType:'application/json',headers,body:JSON.stringify(v)});
  if(u.origin==='http://localhost:5173')return route.continue();
  if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{...headers,'Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Allow-Headers':'Authorization,Accept,Content-Type'}});
  if(u.host==='accounts.google.com'&&path==='/gsi/client')return route.fulfill({contentType:'application/javascript',body:`
   window.google={accounts:{oauth2:{initTokenClient(c){if(c.scope!=='openid email https://www.googleapis.com/auth/drive.file'||c.include_granted_scopes!==false)throw Error('scope');
    return {requestAccessToken(){queueMicrotask(()=>c.callback({access_token:${JSON.stringify(access)},expires_in:3600,scope:c.scope}));}};}}}};`});
  if(u.host==='apis.google.com'&&path==='/js/api.js')return route.fulfill({contentType:'application/javascript',body:`
   window.gapi={load(name,cb){cb.callback();}};window.google.picker={DocsView:class{setMimeTypes(m){this.m=m;return this;}},PickerBuilder:class{
    addView(v){this.m=v.m;return this;}setAppId(){return this;}setDeveloperKey(){return this;}setOAuthToken(){return this;}setOrigin(){return this;}setTitle(t){this.title=t;return this;}
    setCallback(fn){this.fn=fn;return this;}
    build(){return {setVisible:on=>{if(on)queueMicrotask(()=>this.fn({action:'picked',docs:[{id:this.m.endsWith('document')?${JSON.stringify(docId)} :this.title.includes('journal')?${JSON.stringify(journalId)}:${JSON.stringify(sheetId)},mimeType:this.m}]}));}};}
   }};`});
  expect((await route.request().allHeaders()).authorization).toBe('Bearer '+access);
  if(u.host==='sheets.googleapis.com'&&path.includes('/'+journalId+'/values/')){
   if(route.request().method()==='POST'){
    expect(previewOnly).toBe(false);expect(u.searchParams.get('valueInputOption')).toBe('RAW');
    rows.push(...route.request().postDataJSON().values);saves++;return reply({});
   }
   journalReads++;return reply({values:rows});
  }
  if(u.host==='www.googleapis.com'&&path==='/drive/v3/files/'+journalId){
   return reply({id:journalId,name:'My Eluniva journal',mimeType:'application/vnd.google-apps.spreadsheet',trashed:false,
    isAppAuthorized:true,ownedByMe:true,shared:false,permissions:[{type:'user',role:'owner'}],appProperties:{
      elunivaEnvironment:'personal-journal',elunivaSchema:'1',elunivaSubject:createHash('sha256').update(originalOwner).digest('hex'),
    }});
  }
  expect(route.request().method()).toBe('GET');
  if(u.host==='openidconnect.googleapis.com'&&path==='/v1/userinfo')return reply({sub:subject,email:account,email_verified:true});
  if(u.host==='www.googleapis.com'&&path==='/drive/v3/files/'+docId+'/export'){
   reads++;return route.fulfill({contentType:'text/plain',headers,body:nativeWorkout(false)});
  }
  if(u.host==='www.googleapis.com'&&[docId,sheetId].some(id=>path==='/drive/v3/files/'+id)){
   const id=path.split('/').at(-1),isDoc=id===docId;
   return reply({id,name:isDoc?'My existing training plan':'My existing meal schedule',
    mimeType:'application/vnd.google-apps.'+(isDoc?'document':'spreadsheet'),version:'17',
    trashed:false,isAppAuthorized:true,ownedByMe:true,shared,permissions:shared?[{type:'user',role:'owner'},{type:'anyone',role:'reader'}]:[{type:'user',role:'owner'}]});
  }
  if(u.host==='sheets.googleapis.com'&&path==='/v4/spreadsheets/'+sheetId){
   metadataReads++;
   expect(u.searchParams.get('fields')).toContain('gridProperties');
   return reply({spreadsheetId:sheetId,sheets:Object.keys(nativeTabs).map((title,sheetId)=>({properties:{title,sheetId,sheetType:'GRID',gridProperties:{rowCount:100,columnCount:12}}}))});
  }
  if(u.host==='sheets.googleapis.com'&&path==='/v4/spreadsheets/'+sheetId+'/values:batchGet'){
   reads++;
   expect(metadataReads).toBeGreaterThan(0);
   const ranges=u.searchParams.getAll('ranges').map(range=>range.replaceAll("'",''));
   expect(ranges).toEqual(['Programme!A1:B100','Rotation!A1:B16','Recipes!A1:J100','Ingredients!A1:I100','Daily_totals!A1:F65','Coffee!A1:E100']);
   if(denyFirstRead){
    denyFirstRead=false;await firstReview;
    return route.fulfill({status:403,contentType:'application/json',headers,body:JSON.stringify({error:{message:'private provider detail must not be displayed'}})});
   }
   return reply({spreadsheetId:sheetId,valueRanges:ranges.map(range=>{const [name,cells]=range.split('!');return {range:"'"+name+"'!"+cells,values:nativeTabs[name]};})});
  }
  return route.abort();
 });
 const button=(name:string)=>page.getByRole('button',{name,exact:true});
 const signIn=()=>button('Sign in with Google').click();
 const signOut=async()=>{await page.getByRole('navigation').getByRole('button',{name:'More',exact:true}).click();await button('Sign out').click();};
 await page.clock.setFixedTime(new Date('2026-12-08T13:00:00'));
 await page.goto('/');
 await expect(page.getByText(gaps)).toHaveCount(0);
 await signIn();
 await expect(page.getByRole('heading',{name:'Link your plans'})).toBeVisible();
 await expect(page.getByRole('heading',{name:'No workout planned'})).toBeVisible();
 expect(reads).toBe(0);
 await button('Choose your files').click();
 await expect(page.getByLabel('Programme start date')).toHaveValue('2026-12-08');
 await button('Choose Fitness document').click();
 await button('Choose Nutrition spreadsheet').click();
 const review=button('Review both plans');
 await review.click();
 try{
  await expect(page.getByRole('status').filter({hasText:'Opening both plans'})).toBeVisible();
  await expect(review).toBeDisabled();
  await expect(button('Activate plans')).toHaveCount(0);
 }finally{releaseReview();}
 await expect(page.getByRole('alert')).toContainText(/Google|Drive|spreadsheet/i);
 await expect(page.getByText('private provider detail must not be displayed')).toHaveCount(0);
 await expect(review).toBeEnabled();
 await review.click();
 await expect(page.getByRole('region',{name:'Private plan preview'})).toContainText('Test grain bowl');
 await expect(page.getByRole('region',{name:'Private plan preview'})).toContainText('Tuesday’s planned meals');
 await page.getByText('See the first training week',{exact:true}).click();
 await expect(page.locator('time[datetime="2026-12-09"]')).toBeVisible();
 expect(await page.evaluate(()=>localStorage.length)).toBe(0);
 if(previewOnly){
  await expect(button('Activate plans')).toHaveCount(0);
  await expect(page.getByRole('status').filter({hasText:'No plan was activated'})).toBeVisible();
  await signOut();await signIn();
  await expect(page.getByRole('heading',{name:'Link your plans'})).toBeVisible();
  expect(await page.evaluate(()=>localStorage.length)).toBe(0);
  expect(journalReads).toBe(0);expect(saves).toBe(0);
  return;
 }
 await button('Activate plans').click();
 await expect(page.getByRole('heading',{name:'Harbor test workout',exact:true})).toBeVisible();
 const hero=page.locator('.el-home .el-image img');
 await page.setViewportSize({width:1440,height:960});
 await expect(hero).toHaveCSS('object-fit','contain');
 await expect.poll(()=>hero.evaluate((img:HTMLImageElement)=>img.naturalWidth)).toBeGreaterThan(0);
 expect(await hero.evaluate((img:HTMLImageElement)=>Math.abs(img.width/img.height-img.naturalWidth/img.naturalHeight))).toBeLessThan(0.015);
 await page.setViewportSize({width:390,height:844});
 await expect(hero).toHaveCSS('object-fit','cover');
 await page.getByRole('link',{name:/View daily menu/}).click();
 await expect(page.getByText('Test grain bowl',{exact:true})).toBeVisible();
 await expect(page.getByText(gaps)).toHaveCount(0);
 const storage=await page.evaluate(()=>JSON.stringify(Object.entries(localStorage)));
 expect(storage).toContain(docId);expect(storage).not.toContain('Harbor');expect(storage).not.toContain(access);
 const nav=(name:string)=>page.getByRole('navigation').getByRole('button',{name,exact:true}).click();
 await nav('Nutrition');
 await button('Add food to breakfast').click();
 await expect(page.getByRole('heading',{name:'Connect your journal to log food'})).toBeVisible();
 await button('Choose existing Eluniva journal').click();
 await expect(page.locator('.diary-entry-title').filter({hasText:'Earlier recorded meal'})).toBeVisible();
 await expect(page.getByLabel('Food name')).toBeFocused();
 const mealSlots=[['breakfast','breakfast'],['lunch','lunch'],['dinner','dinner'],['snacks','snack']] as const;
 for(const [label,slot] of mealSlots){
  if(slot!=='breakfast')await button('Add food to '+label).click();
  await page.getByLabel('Food name').fill('New '+slot+' entry');
  await page.getByLabel('Calories (kcal)').fill('240');
  await button('Save').click();
  await expect(page.getByText('New '+slot+' entry',{exact:true})).toBeVisible();
  expect(rows.at(-1)?.at(-1)).toContain('"mealSlot":"'+slot+'"');
 }
 await nav('Fitness');
 await expect(page.getByRole('group',{name:'Choose a training day'})).toBeVisible();
 await page.getByRole('button',{name:/Wed.*9 Dec.*Rest/}).click();
 await expect(page.getByText('No workout is scheduled for this day.',{exact:true})).toBeVisible();
 await button('Back to week').click();
 await button('Open calendar picker').click();
 await expect(page.getByRole('group',{name:'Choose a calendar date'})).toBeVisible();
 await page.keyboard.press('Escape');
 await nav('Fitness');
 await nav('Home');
 await button('View today’s workout').click();
 await button('Begin workout').click();
 await expect(page.getByText('Gentle treadmill walk.',{exact:true})).toBeVisible();
 await button('Start main workout').click();
 await expect(page.getByRole('heading',{name:'Test squat',exact:true})).toBeVisible();
 await button('Pause workout').click();
 await button('Resume workout').click();
 await page.getByText('Record exercise details',{exact:true}).click();
 await page.getByLabel('Actual load (kg)').fill('4');
 await button('Check off exercise').click();
 await page.reload();await signIn();
 await nav('Fitness');
 await button('Open saved workout').click();
 await button('Resume workout').click();
 await expect(page.getByRole('status').filter({hasText:'Exercise checked off.'})).toBeVisible();
 await button('Go to cooldown').click();
 await expect(page.getByText('Easy breathing.',{exact:true})).toBeVisible();
 await button('Finish workout').click();
 await expect(page.getByRole('heading',{name:'Workout record'})).toBeVisible();
 expect(rows.at(-1)?.at(-1)).toContain('"loadKg":4');
 expect(saves).toBe(5);
 expect(JSON.stringify(rows)).toContain('Earlier recorded meal');
 await signOut();await page.reload();await signIn();
 await expect(page.getByText('Harbor test workout',{exact:false}).first()).toBeVisible();
 await nav('Nutrition');
 await expect(page.locator('.diary-entry-title').filter({hasText:'Earlier recorded meal'})).toBeVisible();
 for(const [,slot] of mealSlots) await expect(page.getByText('New '+slot+' entry',{exact:true})).toBeVisible();
 await signOut();account='second@example.test';subject='subject-automated-secondary';
 const before=reads;await signIn();
 await expect(page.getByRole('alert')).toContainText('approved Google account');
 expect(reads).toBe(before);
 account='owner@example.test';subject='subject-automated-owner';shared=true;
 await signIn();await expect(page.getByRole('heading',{name:'Your plans couldn’t be opened'})).toBeVisible();
 await nav('Fitness');
 await expect(page.getByRole('heading',{name:'Harbor test programme'})).toHaveCount(0);
 await nav('Nutrition');
 await expect(page.locator('.diary-entry-title').filter({hasText:'Earlier recorded meal'})).toBeVisible();
 expect(reads).toBe(before);
});
