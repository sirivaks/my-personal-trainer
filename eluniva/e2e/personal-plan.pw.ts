import {expect,test} from '@playwright/test';
import {nativeTabs,nativeWorkout} from '../src/data/macNativeQaFixtures';

const docId='example-automated-document',sheetId='example-automated-workbook';
const access='ya29.automated-pilot-value-not-real';
const gaps=/Create (two )?private test files|Start with an empty journal|Enter as Rowan|Enter as Jules|Try a fictional programme|Back to demo day|Demo only/i;
test('the normal Mac app has no demo entry and restores only the authorized owner plans',async({page,context})=>{
 let account='owner@example.test',subject='subject-automated-owner',shared=false,reads=0;
 await context.route('**/*',async route=>{
  const u=new URL(route.request().url()),path=decodeURIComponent(u.pathname);
  const headers={'Access-Control-Allow-Origin':'*'};
  const reply=(v:unknown)=>route.fulfill({contentType:'application/json',headers,body:JSON.stringify(v)});
  if(u.origin==='http://localhost:5173')return route.continue();
  if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{...headers,'Access-Control-Allow-Methods':'GET,OPTIONS','Access-Control-Allow-Headers':'Authorization,Accept'}});
  if(u.host==='accounts.google.com'&&path==='/gsi/client')return route.fulfill({contentType:'application/javascript',body:`
   window.google={accounts:{oauth2:{initTokenClient(c){if(c.scope!=='openid email https://www.googleapis.com/auth/drive.file'||c.include_granted_scopes!==false)throw Error('scope');
    return {requestAccessToken(){queueMicrotask(()=>c.callback({access_token:${JSON.stringify(access)},expires_in:3600,scope:c.scope}));}};}}}};`});
  if(u.host==='apis.google.com'&&path==='/js/api.js')return route.fulfill({contentType:'application/javascript',body:`
   window.gapi={load(name,cb){cb.callback();}};window.google.picker={DocsView:class{setMimeTypes(m){this.m=m;return this;}},PickerBuilder:class{
    addView(v){this.m=v.m;return this;}setAppId(){return this;}setDeveloperKey(){return this;}setOAuthToken(){return this;}setOrigin(){return this;}setTitle(){return this;}
    setCallback(fn){this.fn=fn;return this;}
    build(){return {setVisible:on=>{if(on)queueMicrotask(()=>this.fn({action:'picked',docs:[{id:this.m.endsWith('document')?${JSON.stringify(docId)}:${JSON.stringify(sheetId)},mimeType:this.m}]}));}};}
   }};`});
  expect(route.request().method()).toBe('GET');
  expect((await route.request().allHeaders()).authorization).toBe('Bearer '+access);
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
  if(u.host==='sheets.googleapis.com'&&path==='/v4/spreadsheets/'+sheetId+'/values:batchGet'){
   reads++;const ranges=u.searchParams.getAll('ranges');
   return reply({spreadsheetId:sheetId,valueRanges:ranges.map(range=>({range,values:nativeTabs[range.split('!')[0]]}))});
  }
  return route.abort();
 });
 const button=(name:string)=>page.getByRole('button',{name,exact:true});
 const signIn=()=>button('Sign in with Google').click();
 const signOut=async()=>{await page.getByRole('navigation').getByRole('button',{name:'More',exact:true}).click();await button('Sign out').click();};
 await page.clock.setFixedTime(new Date('2026-12-07T13:00:00'));
 await page.goto('/');
 await expect(page.getByText(gaps)).toHaveCount(0);
 await signIn();
 await expect(page.getByRole('heading',{name:'Link your plans'})).toBeVisible();
 await expect(page.getByRole('heading',{name:'No workout planned'})).toBeVisible();
 expect(reads).toBe(0);
 await button('Choose your files').click();
 await button('Choose Fitness document').click();
 await button('Choose Nutrition spreadsheet').click();
 await button('Review both plans').click();
 await expect(page.getByRole('region',{name:'Private plan preview'})).toContainText('Test grain bowl');
 expect(await page.evaluate(()=>localStorage.length)).toBe(0);
 await button('Activate plans').click();
 await expect(page.getByRole('heading',{name:'Harbor test workout',exact:true})).toBeVisible();
 await page.getByRole('link',{name:/View daily menu/}).click();
 await expect(page.getByText('Test grain bowl',{exact:true})).toBeVisible();
 await expect(page.getByText(gaps)).toHaveCount(0);
 const storage=await page.evaluate(()=>JSON.stringify(Object.entries(localStorage)));
 expect(storage).toContain(docId);expect(storage).not.toContain('Harbor');expect(storage).not.toContain(access);
 await signOut();await page.reload();await signIn();
 await expect(page.getByRole('heading',{name:'Harbor test workout',exact:true})).toBeVisible();
 await signOut();account='second@example.test';subject='subject-automated-secondary';
 const before=reads;await signIn();
 await expect(page.getByRole('alert')).toContainText('approved Google account');
 expect(reads).toBe(before);
 account='owner@example.test';subject='subject-automated-owner';shared=true;
 await signIn();await expect(page.getByRole('heading',{name:'Your plans couldn’t be opened'})).toBeVisible();
 await expect(page.getByRole('heading',{name:'Harbor test workout'})).toHaveCount(0);expect(reads).toBe(before);
});
