import {expect,test} from '@playwright/test';
import {nativeWorkout,nativeTabs} from '../src/data/macNativeQaFixtures';

const docId='fixture-fitness-dos-12345',sheetId='fixture-nutrition-sheet-12345';
const token='ya29.not-real-mac-link-synthetic';
const days=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
const fitness={schema:'ELUNIVA_SYNTHETIC_LINK_V1',startDate:'2026-12-07',programme:{
 schemaVersion:1,id:'fixture-harbor',revision:1,name:'Harbor test programme',sessionDurationCapMinutes:15,
 templates:[{id:'circuit',name:'Harbor test workout',steps:[{id:'walk',name:'Easy walking',phase:'training',durationMinutes:10}]}],
 weeks:[{days:[{kind:'session',templateId:'circuit'},...days.slice(1).map(()=>({kind:'rest'}))]}],
}};
const nutrition={rotation:{week:Object.fromEntries(days.map((d,i)=>[d,i===0?{kind:'menu',menuId:'harbor'}:{kind:'flexible'}])),
 menus:[{id:'harbor',name:'Harbor test menu',meals:{lunch:'fixture-bowl'}}],
 recipes:[{id:'fixture-bowl',name:'Test grain bowl',portion:'1 test bowl',method:'Combine cooked grains and greens.'}]},swaps:[]};

for(const native of [false,true])
test((native?'Native layouts':'Legacy layout')+': linked files restore only for their owner and fail closed',async({page,context})=>{
 if(native)await page.setViewportSize({width:390,height:844});
 let subject='owner-synthetic-alpha', revoked=false, unmarked=false, changing=false, revision=1, contentReads=0, creates=0;
 const unexpected:string[]=[];
 const evidence=process.env.ELUNIVA_RENDER_EVIDENCE;
 await context.route('**/*',async route=>{
  const u=new URL(route.request().url());const path=decodeURIComponent(u.pathname);
  const reply=(value:unknown,status=200)=>route.fulfill({status,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:JSON.stringify(value)});
  if(u.origin==='http://localhost:5173')return route.continue();
  if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Allow-Headers':'Authorization,Accept,Content-Type'}});
  if(u.hostname==='accounts.google.com'&&path==='/gsi/client')return route.fulfill({status:200,contentType:'application/javascript',body:
   `window.google={accounts:{oauth2:{initTokenClient(c){
   if(c.scope!=='openid https://www.googleapis.com/auth/drive.file'||c.include_granted_scopes!==false)throw Error('Bad scope');
   return {requestAccessToken(){queueMicrotask(()=>c.callback({access_token:${JSON.stringify(token)},expires_in:3600,scope:c.scope}));}};}}}};`});
  if(u.hostname==='apis.google.com'&&path==='/js/api.js')return route.fulfill({status:200,contentType:'application/javascript',body:`
   window.gapi={load(name,opts){if(name!=='picker')throw Error('wrong Google API');opts.callback();}};
   window.google.picker={DocsView:class{setMimeTypes(type){this.type=type;return this;}},PickerBuilder:class{
    addView(v){this.mime=v.type;return this;}
    setAppId(id){if(id!=='111111111111')throw Error('wrong app id');return this;}
    setDeveloperKey(k){if(!k.startsWith('AIza'))throw Error('wrong key');return this;}
    setOAuthToken(t){if(t!==${JSON.stringify(token)})throw Error('wrong token');return this;}
    setOrigin(o){if(o!==location.origin)throw Error('wrong origin');return this;}
    setTitle(){return this;}
    setCallback(cb){this.cb=cb;return this;}
    build(){return {setVisible:shown=>{if(shown)queueMicrotask(()=>this.cb({action:'picked',docs:[{
      id:this.mime.endsWith('document')?${JSON.stringify(docId)}:${JSON.stringify(sheetId)},mimeType:this.mime
    }]}));}};}
   }};`});
  expect((await route.request().allHeaders()).authorization).toBe('Bearer '+token);
  expect(u.href).not.toContain(token);
  if(native&&route.request().method()==='POST'){
   const data=route.request().postData()??'';expect(data).not.toContain(token);
   if(u.host==='www.googleapis.com'&&path==='/upload/drive/v3/files'){
    expect(creates++).toBe(0);expect(u.searchParams.get('uploadType')).toBe('multipart');
    expect(data).toContain('Eluniva QA Fitness Source');expect(data).toContain('Harbor test programme');
    expect(data).toContain('Eluniva native-layout synthetic fixture v1. No personal data.');
    return reply({id:docId});
   }
   if(u.host==='www.googleapis.com'&&path==='/drive/v3/files'){
    expect(creates++).toBe(1);
    expect(route.request().postDataJSON()).toEqual({
     name:'Eluniva QA Nutrition Source',mimeType:'application/vnd.google-apps.spreadsheet',
     description:'Eluniva native-layout synthetic fixture v1. No personal data.',
    });
    return reply({id:sheetId});
   }
   if(u.host==='sheets.googleapis.com'&&path==='/v4/spreadsheets/'+sheetId+':batchUpdate'){
    expect(creates++).toBe(2);const {requests}=route.request().postDataJSON();
    expect(requests).toHaveLength(Object.keys(nativeTabs).length*2);
    expect(requests.filter((item:{addSheet?:unknown})=>item.addSheet).map((item:{addSheet:{properties:{title:string}}})=>item.addSheet.properties.title)).toEqual(Object.keys(nativeTabs));
    expect(data).not.toContain('formulaValue');
    return reply({spreadsheetId:sheetId});
   }
  }
  expect(route.request().method()).toBe('GET');
  if(u.hostname==='openidconnect.googleapis.com'&&path==='/v1/userinfo')return reply({sub:subject});
  if(u.hostname==='www.googleapis.com'&&path.startsWith('/drive/v3/files/')&&!path.endsWith('/export')){
   const id=path.split('/').pop(),isDoc=id===docId;
   expect([docId,sheetId]).toContain(id);
   return reply({id,name:isDoc?'Eluniva QA Fitness Source':'Eluniva QA Nutrition Source',
    description:unmarked?'': native?'Eluniva native-layout synthetic fixture v1. No personal data.':'Eluniva synthetic plan linking fixture v1. No personal data.',version:String(revision+(changing&&isDoc?contentReads:0)),
    mimeType:'application/vnd.google-apps.'+(isDoc?'document':'spreadsheet'),trashed:false,
    ownedByMe:subject==='owner-synthetic-alpha',isAppAuthorized:!revoked,shared:revoked,permissions:revoked?
      [{type:'user',role:'owner'},{type:'anyone',role:'reader'}]:[{type:'user',role:'owner'}]});
  }
  if(u.hostname==='www.googleapis.com'&&path==='/drive/v3/files/'+docId+'/export'){
   contentReads++;expect(u.searchParams.get('mimeType')).toBe('text/plain');
   return route.fulfill({status:200,contentType:'text/plain',headers:{'Access-Control-Allow-Origin':'*'},body:native?nativeWorkout(revision>1):JSON.stringify({...fitness,programme:{...fitness.programme,revision,name:revision===1?fitness.programme.name:'Updated Harbor test programme'}})});
  }
  if(u.hostname==='sheets.googleapis.com'&&path==='/v4/spreadsheets/'+sheetId+'/values/Eluniva_Link_QA!A1:A2'){
   contentReads++;expect(u.searchParams.get('valueRenderOption')).toBe('FORMULA');
   return reply({values:[['ELUNIVA_SYNTHETIC_LINK_V1'],[JSON.stringify(nutrition)]]});
  }
  if(native&&u.hostname==='sheets.googleapis.com'&&path==='/v4/spreadsheets/'+sheetId+'/values:batchGet'){
   contentReads++;
   expect(u.searchParams.get('valueRenderOption')).toBe('UNFORMATTED_VALUE');
   const ranges=u.searchParams.getAll('ranges');
   expect(ranges.map(r=>r.split('!')[0])).toEqual(Object.keys(nativeTabs));
   return reply({spreadsheetId:sheetId,valueRanges:ranges.map(range=>({range,values:nativeTabs[range.split('!')[0]]}))});
  }
  unexpected.push(u.origin+path);return route.abort();
 });
 await page.clock.setFixedTime(new Date('2026-12-07T13:00:00'));
 await page.goto('/');
 const button=(name:string)=>page.getByRole('button',{name,exact:true});
 const signIn=()=>button('Connect Google').click();
 const signOut=async()=>{
  await page.getByRole('navigation').getByRole('button',{name:'More',exact:true}).click();
  await button('Disconnect Google Sheets').click();
 };
 await signIn();
 await button('Link my plans').click();
 if(native){
  if(evidence)await page.screenshot({path:evidence+'/link.png',fullPage:true});
  expect(creates).toBe(0);
  await button('Create two private test files').click();
  await expect(page.getByRole('status').filter({hasText:'Test files are ready'})).toBeVisible();
  expect(creates).toBe(3);
  expect(await page.evaluate(()=>localStorage.length)).toBe(0);
  await expect(button('Review both test plans')).toBeDisabled();
  contentReads=0;
 }
 await button('Choose Fitness test document').click();
 await button('Choose Nutrition test spreadsheet').click();
 unmarked=true;
 await button('Review both test plans').click();
 await expect(page.getByRole('alert')).toContainText('No links were saved');
 expect(contentReads).toBe(0);
 unmarked=false;
 if(native){
  changing=true;
  await button('Review both test plans').click();
  await expect(page.getByRole('alert')).toContainText('No links were saved');
  expect(await page.evaluate(()=>localStorage.length)).toBe(0);
  changing=false;
 }
 await button('Review both test plans').click();
 await expect(page.getByRole('region',{name:'Plan preview'})).toContainText(native?'Daily menus and recipes':'Harbor test menu');
 expect(await page.evaluate(()=>localStorage.length)).toBe(0);
 if(native&&evidence)await page.screenshot({path:evidence+'/review.png',fullPage:true});
 await button('Confirm test links').click();
 await expect(page.getByRole('heading',{name:'Harbor test workout',exact:true})).toBeVisible();
 if(native){
  await expect(page.getByRole('link',{name:'View daily menu'})).toBeVisible();
  if(evidence)await page.screenshot({path:evidence+'/home.png',fullPage:true});
 }
 else await expect(page.getByRole('link',{name:/Harbor test menu/})).toContainText('Test grain bowl');
 const stored=await page.evaluate(()=>JSON.stringify(Object.entries(localStorage)));
 expect(stored).toContain(docId);expect(stored).not.toContain(token);expect(stored).not.toContain('Harbor');expect(stored).not.toContain(subject);
 await page.getByRole('navigation').getByRole('button',{name:'Fitness',exact:true}).click();
 if(native){
  await expect(page.getByRole('heading',{name:'Harbor test programme',exact:true})).toBeVisible();
  await page.getByText('Test squat',{exact:true}).click();
  await expect(page.getByText(/2 × 8–10 · Rest 45 sec/)).toBeVisible();
  if(evidence)await page.screenshot({path:evidence+'/fitness.png',fullPage:true});
 }else await expect(page.getByRole('region',{name:'Training programme'})).toContainText('Harbor test programme');
 await page.getByRole('navigation').getByRole('button',{name:'Nutrition',exact:true}).click();
 await page.getByRole('button',{name:/Planned meals/}).click();
 await expect(page.getByText('Test grain bowl',{exact:true})).toBeVisible();
 if(native){
  await page.getByText('Test grain bowl',{exact:true}).click();
  await expect(page.getByText('200 g example grain',{exact:true})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  if(evidence)await page.screenshot({path:evidence+'/nutrition.png',fullPage:true});
 }
 await signOut();await page.reload();revision=2;await signIn();
 await expect(page.getByRole('heading',{name:'Harbor test workout',exact:true})).toBeVisible();
 if(native)await expect(page.getByRole('link',{name:'View daily menu'})).toBeVisible();
 else await expect(page.getByRole('link',{name:/Harbor test menu/})).toContainText('Test grain bowl');
 await page.getByRole('navigation').getByRole('button',{name:'Fitness',exact:true}).click();
 if(native)await expect(page.getByRole('heading',{name:'Updated Harbor test programme',exact:true})).toBeVisible();
 else await expect(page.getByRole('region',{name:'Training programme'})).toContainText('Updated Harbor test programme');
 await signOut();subject='owner-synthetic-beta';
 const initialReads=contentReads;await signIn();
 await expect(button('Link my plans')).toBeVisible();
 await expect(page.getByText('Harbor test workout')).toHaveCount(0);expect(contentReads).toBe(initialReads);
 await signOut();subject='owner-synthetic-alpha';revoked=true;
 await signIn();
 await expect(page.getByRole('heading',{name:'Linked plans aren’t available'})).toBeVisible();
 await expect(page.getByText('Harbor test workout')).toHaveCount(0);expect(contentReads).toBe(initialReads);
 expect(unexpected).toEqual([]);
});
