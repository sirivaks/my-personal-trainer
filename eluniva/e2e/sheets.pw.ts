import { test, expect, type BrowserContext, type Page } from '@playwright/test'
import { createHash } from 'node:crypto'
const token = 'fake-token-never-persist-012345678'
const tokenTwo = 'fake-second-token-never-persist-876543210'
const picked = 'synthetic-user-selected-file-0123456789'
const otherFile = 'synthetic-unselected-file-9876543210'
const title = 'Eluniva Synthetic QA'
const scope = 'https://www.googleapis.com/auth/drive.file'
const subject = 'synthetic-owner-111'
const header = ['schema_version','operation_id','subject','kind','entity_id','base_version','action','timestamp','payload']

type Options={empty?:boolean;oauth?:'allow'|'deny';sheetStatus?:200|401|403;shared?:boolean;writes?:boolean;loseFirstAppendResponse?:boolean;loseCreateResponse?:boolean;commitThenLoseCreateResponse?:boolean;expiresIn?:number;ambiguousFiles?:boolean;overrideBinding?:Record<string,string>|null;lookupIncomplete?:boolean;wrongLedgerSubject?:boolean}
type MockLedger = {appendRows:unknown[][];createdFiles:Set<string>;bindings:Map<string,Record<string,string>>}
async function setup(context:BrowserContext,options:Options={},ledger?:MockLedger) {
  const external: {url:URL,auth:string|undefined,method:string}[]=[]
  const unexpected:string[]=[]
  const state=ledger??{appendRows:[],createdFiles:new Set<string>(),bindings:new Map<string,Record<string,string>>()};
  const {appendRows,createdFiles,bindings}=state;
  const workbookTitle=options.writes?'Eluniva Synthetic Write QA':title;
  const fakeSdk=`
  (() => {
    const opt=${JSON.stringify(options)}, token=${JSON.stringify(token)}, picked=${JSON.stringify(picked)}, title=${JSON.stringify(title)};
    window.google=window.google||{};
    window.google.accounts={oauth2:{
      initTokenClient(config){
        window.__fixtureOAuthScope=config.scope;
        window.__fixtureIncludesGrantedScopes=config.include_granted_scopes;
        return {requestAccessToken(){
          queueMicrotask(()=>opt.oauth==='deny' ? config.callback({error:'access_denied'}) : config.callback({access_token:window.__sheetsSecondAuthorization?${JSON.stringify(tokenTwo)}:token,token_type:'Bearer',expires_in:opt.expiresIn??3600,scope:config.scope}))
        }}
      },
      hasGrantedAllScopes:()=>true,
      hasGrantedAnyScope:()=>true,
      revoke:(_,callback)=>callback?.()
    }};
  })();
  `;
  await context.route('**/*',async route=>{
    const req=route.request();
    const url=new URL(req.url());
    if(['127.0.0.1','localhost'].includes(url.hostname))return route.continue();
    if(req.method()==='OPTIONS'&&url.hostname.endsWith('.googleapis.com'))return route.fulfill({status:204,headers:{
      'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET,POST,PUT,PATCH,OPTIONS','Access-Control-Allow-Headers':'authorization,content-type'}});
    const auth=(await req.allHeaders()).authorization;
    external.push({url,auth,method:req.method()});
    if(url.hostname==='accounts.google.com'&&url.pathname.includes('/gsi/client')||/^(apis|www)\.google\.com$/.test(url.hostname)&&/(\/js\/api\.js|\/picker)/.test(url.pathname)){
      return route.fulfill({status:200,contentType:'application/javascript',body:fakeSdk});
    }
    const json=(value:unknown,status=200)=>route.fulfill({status,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(value)});
    const second=auth==='Bearer '+tokenTwo;
    const currentFile=second?otherFile:picked;
    const owner=second?'synthetic-owner-222':subject;
    const environment=options.writes?'synthetic-write':'synthetic-read';
    if(url.hostname==='sheets.googleapis.com'&&url.pathname==='/v4/spreadsheets'&&req.method()==='POST'){
      if(options.loseCreateResponse)return route.abort();
      expect(req.postDataJSON().properties.title).toBe(workbookTitle);
      createdFiles.add(currentFile);
      if(options.commitThenLoseCreateResponse)return route.abort();
      return json({spreadsheetId:currentFile,properties:{title:workbookTitle},sheets:[{properties:{title:'Eluniva_v1'}}]});
    }
    if(url.pathname.includes('userinfo')&&url.hostname.endsWith('.googleapis.com'))return json({sub:second?'synthetic-owner-222':subject,email:'synthetic@example.invalid',id:second?'synthetic-owner-222':subject});
    if(url.hostname==='www.googleapis.com'&&url.pathname==='/drive/v3/files'){
      expect(url.searchParams.get('q')).toContain("name = '"+workbookTitle+"'");
      expect(url.searchParams.get('q')).toContain("'me' in owners");
      expect(url.searchParams.get('q')).toContain("appProperties has { key='elunivaEnvironment' and value='"+environment+"' }");
      expect(url.searchParams.get('fields')).toBe('nextPageToken,incompleteSearch,files(id)');
      return json({incompleteSearch:!!options.lookupIncomplete,files:options.ambiguousFiles?[{id:picked},{id:otherFile}]:createdFiles.has(currentFile)?[{id:currentFile}]:[]});
    }
    if(url.hostname.endsWith('.googleapis.com')&&url.pathname.includes('/drive/')&&url.pathname.includes('/files/'+currentFile)){
      if(url.pathname.includes('/permissions'))return json({permissions:options.shared?[{id:'any',type:'anyone',role:'reader'}]:[{id:'owner',type:'user',emailAddress:'synthetic@example.invalid',role:'owner'}]});
      if(req.method()==='PATCH'){
        expect(url.searchParams.get('fields')).toContain('appProperties');
        const next=req.postDataJSON().appProperties;
        expect(next).toEqual({elunivaEnvironment:environment,elunivaSchema:'1',
          elunivaSubject:createHash('sha256').update(owner).digest('hex')});
        bindings.set(currentFile,next);
      }
      const binding=options.overrideBinding===null?undefined:options.overrideBinding??bindings.get(currentFile);
      return json({appProperties:binding,id:currentFile,name:workbookTitle,mimeType:'application/vnd.google-apps.spreadsheet',ownedByMe:true,isAppAuthorized:true,owners:[{me:true,emailAddress:'synthetic@example.invalid'}],permissions:options.shared?[{role:'reader',type:'anyone'}]:[{type:'user',role:'owner'}],shared:!!options.shared,capabilities:{canEdit:true},trashed:false});
    }
    if(url.hostname==='sheets.googleapis.com'&&url.pathname.startsWith('/v4/spreadsheets/'+currentFile+'/values/')){
      if(req.method()==='PUT'||req.method()==='POST'){
        if(!options.writes||req.method()!=='POST'||url.searchParams.get('valueInputOption')!=='RAW')return json({error:'unexpected mutation'},400);
        appendRows.push(...req.postDataJSON().values);
        if(options.loseFirstAppendResponse&&appendRows.length===1)return route.abort();
        return json({spreadsheetId:currentFile,updatedCells:9,updatedRange:"'Eluniva_v1'!A1:I1"});
      }
      if(options.sheetStatus&&options.sheetStatus!==200)return json({error:{status:options.sheetStatus===401?'UNAUTHENTICATED':'PERMISSION_DENIED'}},options.sheetStatus);
      if(options.empty)return json({range:"'Eluniva_v1'!A1:I1",values:[header]});
      const day='2026-12-07';
      const sampleMeal=second?'Synthetic second account lunch':'Synthetic first account lunch';
      return json({range:"'Eluniva_v1'!A1:I2",values:[header,[1,'fixture-day-2026-12-07',options.wrongLedgerSubject?'synthetic-owner-999':owner,'days',day,0,'save','2026-12-03T00:00:00.000Z',JSON.stringify({date:day,workout:'Lower body strength',meal:sampleMeal})],...appendRows.filter(row=>row[2]===owner)]});
    }
    unexpected.push(url.origin+url.pathname);
    return route.abort();
  });
  return {external,unexpected,appendRows,state};
}

function connect(page:Page){return page.getByRole('button',{name:'Connect Google',exact:true});}
const create=(page:Page)=>page.getByRole('button',{name:'Create private test sheet',exact:true});
const collection=['localStorage','sessionStorage'] as const
async function tokenIsAbsent(page:Page){
  const saved=await page.evaluate(async collection=>{
    const request=<T>(r:IDBRequest<T>)=>new Promise<T>((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
    const contents=[];
    for(const descriptor of await indexedDB.databases()){
      if(!descriptor.name)continue;
      const db=await request(indexedDB.open(descriptor.name));
      try{
        for(const name of Array.from(db.objectStoreNames)){
          const store=db.transaction(name).objectStore(name);
          const [keys,values]=await Promise.all([request(store.getAllKeys()),request(store.getAll())]);
          contents.push([descriptor.name,name,keys,values]);
        }
      }finally{db.close()}
    }
    return {values:collection.flatMap(key=>Object.entries(window[key])),
      cookie:document.cookie,contents,href:location.href,text:document.body.innerText};
  },collection);
  expect(JSON.stringify(saved)).not.toContain(token);
  expect(JSON.stringify(saved)).not.toContain(tokenTwo);
}

async function openHomeDailyMenu(page:Page) {
  await page.getByRole('link',{name:'View daily menu',exact:true}).click();
  await expect(page.getByRole('heading',{name:'My menu',exact:true})).toBeVisible();
}

test('setup explicitly creates only one private synthetic sheet and never persists the token',async({page,context})=>{
  const mock=await setup(context);
  await page.goto('/');
  await connect(page).click();
  await create(page).waitFor();
  expect(mock.external.filter(r=>r.url.host==='sheets.googleapis.com')).toHaveLength(0);
  const requested = String(await page.evaluate(()=>Reflect.get(window,'__fixtureOAuthScope'))).split(/\s+/);
  expect(requested).toContain(scope);
  expect(await page.evaluate(()=>Reflect.get(window,'__fixtureIncludesGrantedScopes'))).toBe(false);
  expect(requested.filter(value=>/auth\/(drive|spreadsheets)/.test(value))).toEqual([scope]);
  await create(page).click();
  await page.getByRole('navigation',{name:'Main navigation'}).waitFor();
  await openHomeDailyMenu(page);
  await expect(page.getByText('Synthetic first account lunch',{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Quick log',exact:true})).toBeHidden();
  await page.getByRole('navigation').getByRole('button',{name:'Nutrition',exact:true}).click();
  await expect(page.getByRole('button',{name:'Save',exact:true})).toBeHidden();
  const requests=mock.external.filter(r=>r.url.host==='sheets.googleapis.com');
  expect(requests.filter(r=>r.url.pathname==='/v4/spreadsheets'&&r.method==='POST')).toHaveLength(1);
  expect(requests.some(r=>r.method==='GET'&&r.url.pathname.includes(picked))).toBeTruthy();
  expect(requests.every(r=>r.url.pathname==='/v4/spreadsheets'||r.url.pathname.startsWith('/v4/spreadsheets/'+picked+'/'))).toBeTruthy();
  expect(requests.some(r=>r.url.pathname.includes(otherFile))).toBeFalsy();
  expect(requests.every(r=>r.auth==='Bearer '+token&&!r.url.href.includes(token))).toBeTruthy();
  await tokenIsAbsent(page);
  await page.reload();
  await connect(page).waitFor();
  await expect(page.getByText('Synthetic first account lunch',{exact:true})).toBeHidden();
  await tokenIsAbsent(page);
  await connect(page).click();
  await openHomeDailyMenu(page);
  await expect(page.getByText('Synthetic first account lunch',{exact:true})).toBeVisible();
  expect(mock.external.filter(r=>r.method==='POST'&&r.url.hostname==='sheets.googleapis.com')).toHaveLength(1);
  await tokenIsAbsent(page);
  expect(mock.unexpected).toEqual([]);
});

test('an authenticated empty workbook shows first-time guidance without sample plans',async({page,context})=>{
  const mock=await setup(context,{empty:true});
  await page.goto('/');
  await connect(page).click();
  await create(page).click();
  await expect(page.getByText('Getting started',{exact:true})).toBeVisible();
  await expect(page.getByRole('heading',{name:'No workout planned',exact:true})).toBeVisible();
  await page.getByRole('navigation').getByRole('button',{name:'Fitness',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Make Fitness yours'})).toBeVisible();
  await page.getByRole('navigation').getByRole('button',{name:'Nutrition',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Start your nutrition diary'})).toBeVisible();
  await page.getByRole('button',{name:/Planned meals/}).click();
  await expect(page.getByRole('heading',{name:'No meal plan linked'})).toBeVisible();
  await expect(page.getByText(/Garden menu|Dal and jeera rice|Synthetic first account lunch/)).toHaveCount(0);
  expect(mock.unexpected).toEqual([]);
});

test('denied consent does not contact the Sheets API or show records',async({page,context})=>{
  const mock=await setup(context,{oauth:'deny'});
  await page.goto('/');
  await connect(page).click();
  await expect(page.getByRole('alert')).toContainText(/denied|declined|not granted|could not|not connected|cancel/i);
  await expect(create(page)).toBeHidden();
  expect(mock.external.filter(r=>r.url.host==='sheets.googleapis.com')).toHaveLength(0);
  await tokenIsAbsent(page);
  expect(mock.unexpected).toEqual([]);
});

test('a synthetic sheet with sharing permissions is rejected before reading cells',async({page,context})=>{
  const mock=await setup(context,{shared:true});
  await page.goto('/');
  await connect(page).click();
  await create(page).click();
  await expect(page.getByRole('alert')).toContainText(/private|sharing|permissions|could not|not connected/i);
  await expect(page.getByRole('navigation',{name:'Main navigation'})).toBeHidden();
  expect(mock.external.some(r=>r.method==='GET'&&r.url.host==='sheets.googleapis.com'&&r.url.pathname.includes('/values/'))).toBeFalsy();
  await tokenIsAbsent(page);
  expect(mock.unexpected).toEqual([]);
});

for(const status of [401,403] as const) {
  test('backend '+status+' never becomes a successful Sheets connection',async({page,context})=>{
    const mock=await setup(context,{sheetStatus:status});
    await page.goto('/');
    await connect(page).click();
    await create(page).click();
    await expect(page.getByRole('alert')).toContainText(/expired|permission|denied|could not|connect|access|authoriz/i);
    expect(mock.external.some(r=>r.method==='GET'&&r.url.host==='sheets.googleapis.com')).toBeTruthy();
    await tokenIsAbsent(page);
    expect(mock.unexpected).toEqual([]);
  });
}

test('disconnect and sign in with a different synthetic Google account',async({page,context})=>{
  const mock=await setup(context);
  await page.goto('/');
  await connect(page).click();
  await create(page).click();
  const nav=page.getByRole('navigation',{name:'Main navigation'});
  await nav.waitFor();
  await openHomeDailyMenu(page);
  await expect(page.getByText('Synthetic first account lunch',{exact:true})).toBeVisible();
  await nav.getByRole('button',{name:'More',exact:true}).click();
  await page.getByRole('button',{name:'Disconnect Google Sheets',exact:true}).click();
  await expect(nav).toBeHidden();
  await expect(page.getByText('Synthetic first account lunch',{exact:true})).toBeHidden();
  await page.evaluate(()=>{Reflect.set(window,'__sheetsSecondAuthorization',true)});
  const start=mock.external.length;
  await connect(page).click();
  await create(page).waitFor();
  expect(mock.external.slice(start).some(r=>r.url.pathname.includes(picked))).toBeFalsy();
  await create(page).click();
  await nav.waitFor().catch(async e=>{
    console.log('second-account diagnostic',mock.external.slice(start).map(r=>[r.method,r.url.origin,r.url.pathname,r.auth==='Bearer '+tokenTwo?'second':r.auth==='Bearer '+token?'first':null]),'unexpected',mock.unexpected,'alert',await page.getByRole('alert').allTextContents());
    throw e;
  });
  await openHomeDailyMenu(page);
  await expect(page.getByText('Synthetic second account lunch',{exact:true})).toBeVisible();
  await expect(page.getByText('Synthetic first account lunch',{exact:true})).toBeHidden();
  await page.getByLabel('Menu date',{exact:true}).fill('2026-12-08');
  await expect(page.getByText('No menu has been set for this day.',{exact:true})).toBeVisible();
  await expect(page.getByText('Synthetic second account lunch',{exact:true})).toBeHidden();
  await expect(page.getByText('Garden menu',{exact:true})).toHaveCount(0);
  const accesses=mock.external.slice(start).filter(r=>r.method==='GET'&&r.url.host==='sheets.googleapis.com');
  expect(accesses.length).toBeGreaterThan(0);
  expect(accesses.every(r=>r.url.pathname.includes(otherFile)&&r.auth==='Bearer '+tokenTwo)).toBeTruthy();
  await tokenIsAbsent(page);
  expect(mock.unexpected).toEqual([]);
});

const goNutrition=(page:Page)=>page.getByRole('navigation').getByRole('button',{name:'Nutrition',exact:true}).click();
const act=(page:Page,name:string)=>page.getByRole('button',{name,exact:true});
async function openMealDraft(page: Page) {
 await act(page,'Add food to lunch').click();
}
test('@writes saves, edits and deletes across reconnects, without duplicating an ambiguous append',async({page,context})=>{
 const mock=await setup(context,{writes:true,loseFirstAppendResponse:true});
 await page.goto('/');
 await connect(page).click();
 await create(page).click();
 await expect(page.getByRole('navigation',{name:'Main navigation'})).toBeVisible();
 await expect(page.getByRole('button',{name:'Quick log',exact:true})).toHaveCount(0);
 await goNutrition(page);
 await openMealDraft(page);
 await page.getByLabel('Food name',{exact:true}).fill('Fictional lentil bowl');
 await act(page,'Save').click();
 const entry=page.locator('details.diary-entry').filter({hasText:'Fictional lentil bowl'});
 await expect(entry).toHaveCount(1);
 expect(mock.appendRows).toHaveLength(1);
 expect(JSON.parse(mock.appendRows[0][8])).toMatchObject({mealSlot:'lunch',name:'Fictional lentil bowl'});
 await page.reload();
 await connect(page).click();
 await expect(page.getByRole('navigation',{name:'Main navigation'})).toBeVisible();
 await goNutrition(page);
 await expect(entry).toHaveCount(1);
 await expect(page.getByRole('region',{name:'Lunch',exact:true}).getByText('Fictional lentil bowl',{exact:true})).toBeVisible();
 if ((await entry.getAttribute('open')) === null) await entry.locator('summary').click();
 await entry.getByRole('button',{name:'Edit',exact:true}).click();
 await page.getByLabel('Calories (kcal)',{exact:true}).fill('240');
 await act(page,'Save').click();
 await expect(entry).toContainText('240 kcal');
 if ((await entry.getAttribute('open')) === null) await entry.locator('summary').click();
 await entry.getByRole('button',{name:'Delete',exact:true}).click();
 await entry.getByRole('button',{name:'Confirm delete',exact:true}).click();
 await expect(entry).toHaveCount(0);
 await page.reload();
 await connect(page).click();
 await expect(page.getByRole('navigation',{name:'Main navigation'})).toBeVisible();
 await goNutrition(page);
 await expect(entry).toHaveCount(0);
 expect(mock.appendRows.map(row=>[row[4],row[5],row[6]])).toEqual([
   [mock.appendRows[0][4],0,'save'],[mock.appendRows[0][4],1,'save'],[mock.appendRows[0][4],2,'delete']
 ]);
 expect(new Set(mock.appendRows.map(row=>row[1])).size).toBe(3);
 expect(mock.external.filter(r=>r.url.pathname==='/v4/spreadsheets'&&r.method==='POST')).toHaveLength(1);
 await tokenIsAbsent(page);
 expect(mock.unexpected).toEqual([]);
});

test('@writes a stale second tab disconnects rather than appending a competing write',async({page,context})=>{
 const mock=await setup(context,{writes:true});
 await page.goto('/');
 await connect(page).click();
 await create(page).click();
 await expect(page.getByRole('navigation',{name:'Main navigation'})).toBeVisible();
 await goNutrition(page);
 const other=await context.newPage();
 await other.goto('/');
 await connect(other).click();
 await expect(other.getByRole('navigation',{name:'Main navigation'})).toBeVisible();
 await goNutrition(other);
 await openMealDraft(page);
 await page.getByLabel('Food name',{exact:true}).fill('First fictional entry');
 await act(page,'Save').click();
 await expect(page.getByText('First fictional entry',{exact:true})).toBeVisible();
 await openMealDraft(other);
 await other.getByLabel('Food name',{exact:true}).fill('Stale fictional entry');
 await act(other,'Save').click();
 await expect(connect(other)).toBeVisible();
 expect(mock.appendRows).toHaveLength(1);
 await tokenIsAbsent(other);
});

test('@writes uncertain workbook creation survives a reload without sending a second create',async({page,context})=>{
 const mock=await setup(context,{writes:true,loseCreateResponse:true});
 await page.goto('/');
 await connect(page).click();
 await create(page).click();
 await expect(page.getByRole('alert')).toContainText('before creating another sheet');
 await page.reload();
 await connect(page).click();
 await create(page).click();
 await expect(page.getByRole('alert')).toContainText('before creating another sheet');
 expect(mock.external.filter(r=>r.url.pathname==='/v4/spreadsheets'&&r.method==='POST')).toHaveLength(1);
});

test('@writes an expired grant clears records and never accepts a subsequent mutation',async({page,context})=>{
 const mock=await setup(context,{writes:true,expiresIn:30});
 await page.clock.install();
 await page.goto('/');
 await connect(page).click();
 await create(page).click();
 await expect(page.getByRole('navigation',{name:'Main navigation'})).toBeVisible();
 await page.clock.fastForward(16000);
 await expect(connect(page)).toBeVisible();
 await expect(page.getByRole('navigation',{name:'Main navigation'})).toHaveCount(0);
 expect(mock.appendRows).toHaveLength(0);
 await tokenIsAbsent(page);
});

for(const resumeEvent of ['pageshow','visibilitychange'] as const) {
 test('@writes hides an expired journal on '+resumeEvent+' even if the timer was suspended',async({page,context})=>{
  const mock=await setup(context,{writes:true,expiresIn:30});
  const now=new Date('2026-12-04T12:00:00Z');
  await page.clock.install({time:now});
  await page.goto('/');
  await connect(page).click();
  await create(page).click();
  const nav=page.getByRole('navigation',{name:'Main navigation'});
  await expect(nav).toBeVisible();

  // A fresh resume notification must not disconnect a current session either.
  const resume=()=>page.evaluate((type)=>{
   if(type==='pageshow')window.dispatchEvent(new PageTransitionEvent(type,{persisted:true}));
   else document.dispatchEvent(new Event(type));
  },resumeEvent);
  await resume();
  await expect(nav).toBeVisible();

  // setSystemTime advances the wall clock without firing scheduled timers.
  await page.clock.setSystemTime(new Date(+now+20_000));
  await expect(nav).toBeVisible();
  const before=mock.external.length;
  await resume();
  await expect(nav).toHaveCount(0);
  await expect(connect(page)).toBeVisible();
  await expect(page.getByText('Synthetic first account lunch',{exact:true})).toHaveCount(0);
  expect(mock.external).toHaveLength(before);
  expect(mock.appendRows).toHaveLength(0);
  await tokenIsAbsent(page);
 });
}

test('@writes blocks saving when a previously private workbook is shared',async({page,context})=>{
 const permissions:Options={writes:true,shared:false};
 const mock=await setup(context,permissions);
 await page.goto('/');
 await connect(page).click();
 await create(page).click();
 await expect(page.getByRole('navigation',{name:'Main navigation'})).toBeVisible();
 await goNutrition(page);
 await openMealDraft(page);
 await page.getByLabel('Food name',{exact:true}).fill('Unsaved fictional lunch');
 permissions.shared=true;
 const beforeSave=mock.external.length;
 await act(page,'Save').click();
 await expect(connect(page)).toBeVisible();
 await expect(page.getByRole('navigation',{name:'Main navigation'})).toHaveCount(0);
 const attempts=mock.external.slice(beforeSave);
 expect(attempts.some(r=>r.url.host==='www.googleapis.com'&&r.url.pathname.includes('/drive/v3/files/'))).toBe(true);
 expect(attempts.some(r=>r.url.host==='sheets.googleapis.com')).toBe(false);
 expect(mock.appendRows).toHaveLength(0);
 await tokenIsAbsent(page);
});

test('More describes the connected synthetic workbook, not browser-only storage',async({page,context})=>{
 const mock=await setup(context);
 await page.goto('/');
 await connect(page).click();
 await create(page).click();
 await expect(page.getByRole('button',{name:'Demo: data and storage',exact:true})).toHaveCount(0);
 await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'More',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Data & storage',exact:true})).toBeVisible();
 await expect(page.getByText('Private Google Sheets is connected for fictional test records.',{exact:false})).toBeVisible();
 await expect(page.getByText('These fictional entries are stored only in this browser.',{exact:true})).toHaveCount(0);
 const nav=page.getByRole('navigation',{name:'Main navigation'});
 await expect(nav.getByRole('button',{name:'More',exact:true})).toHaveAttribute('aria-current','page');
 expect(mock.appendRows).toHaveLength(0);
 await tokenIsAbsent(page);
});

test('ambiguous synthetic workbook discovery fails before reading or creating a sheet',async({page,context})=>{
 const mock=await setup(context,{ambiguousFiles:true});
 await page.goto('/');
 await connect(page).click();
 await expect(page.getByRole('alert')).toContainText(/unambiguously/i);
 await expect(create(page)).toBeHidden();
 expect(mock.external.filter(r=>r.url.host==='sheets.googleapis.com')).toHaveLength(0);
});

test('@writes reconnect recovers an already-created synthetic workbook after a lost reply',async({page,context})=>{
 const mock=await setup(context,{writes:true,commitThenLoseCreateResponse:true});
 await page.goto('/');
 await connect(page).click();
 await create(page).click();
 await expect(page.getByRole('alert')).toContainText(/could not be confirmed/i);
 await expect(page.getByRole('navigation')).toBeHidden();
 await page.reload();
 await connect(page).click();
 await expect(page.getByRole('navigation',{name:'Main navigation'})).toBeVisible();
 await expect(create(page)).toBeHidden();
 expect(mock.external.filter(r=>r.method==='POST'&&r.url.pathname==='/v4/spreadsheets')).toHaveLength(1);
 expect(mock.appendRows).toHaveLength(0);
 await tokenIsAbsent(page);
});

test('@writes a new browser restores one fixed programme from the same owner-only sheet', async ({page,context,browser,baseURL})=>{
 const mock=await setup(context,{writes:true,loseFirstAppendResponse:true});
 await page.goto('/');
 await connect(page).click();
 await create(page).click();
 await page.getByRole('navigation').getByRole('button',{name:'Fitness',exact:true}).click();
 await act(page,'Programme settings').click();
 await act(page,'Review Studio Foundations').click();
 await act(page,'Confirm activation').click();
 await expect(page.getByRole('region',{name:'Training programme'})).toContainText(/Studio Foundations · Starts/);
 expect(mock.appendRows).toHaveLength(1);
 expect(mock.appendRows[0].slice(3,7)).toEqual(['programme','active-programme',0,'save']);
 const second=await browser.newContext({baseURL});
 try {
   const fresh=await setup(second,{writes:true},mock.state);
   const other=await second.newPage();
   await other.goto('/');
   await connect(other).click();
   const nav=other.getByRole('navigation',{name:'Main navigation'});
   await expect(nav).toBeVisible();
   await expect(create(other)).toBeHidden();
   await nav.getByRole('button',{name:'Fitness',exact:true}).click();
   await expect(other.getByRole('region',{name:'Training programme'})).toContainText(/Studio Foundations · Starts/);
   expect(fresh.external.filter(r=>r.method==='POST'&&r.url.pathname==='/v4/spreadsheets')).toHaveLength(0);
   expect(fresh.external.filter(r=>r.url.host==='sheets.googleapis.com'&&r.method==='GET').every(r=>r.url.pathname.includes(picked))).toBeTruthy();
   await tokenIsAbsent(other);
   expect(fresh.unexpected).toEqual([]);
 } finally { await second.close(); }
 expect(mock.appendRows).toHaveLength(1);
 expect(mock.unexpected).toEqual([]);
});

test('marked synthetic workbook rejects environment, schema and subject mismatches before Sheets access',async({page,context})=>{
 const opts:Options={};
 const mock=await setup(context,opts);
 mock.state.createdFiles.add(picked);
 const expected={elunivaEnvironment:'synthetic-read',elunivaSchema:'1',
  elunivaSubject:createHash('sha256').update(subject).digest('hex')};
 for(const bad of [
  {...expected,elunivaEnvironment:'personal-fixture'},
  {...expected,elunivaSchema:'2'},
  {...expected,elunivaSubject:'wrong-subject'},
  {elunivaEnvironment:expected.elunivaEnvironment},
 ]) {
  opts.overrideBinding=bad;
  await page.goto('/');
  await connect(page).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(create(page)).toBeHidden();
 }
 expect(mock.external.filter(r=>r.url.host==='sheets.googleapis.com')).toHaveLength(0);
});

test('legacy candidate still has to pass the subject-bound journal check',async({page,context})=>{
 const mock=await setup(context,{wrongLedgerSubject:true});
 mock.state.createdFiles.add(picked);
 await page.goto('/');
 await connect(page).click();
 await expect(page.getByRole('alert')).toBeVisible();
 await expect(page.getByRole('navigation')).toBeHidden();
 expect(mock.external.some(r=>r.method==='GET'&&r.url.host==='sheets.googleapis.com')).toBe(true);
 expect(mock.external.some(r=>r.method==='PATCH')).toBe(false);
});

test('@writes cached workbook ID never bypasses duplicate detection or binding downgrade',async({page,context})=>{
 const opts:Options={writes:true};
 const mock=await setup(context,opts);
 await page.goto('/');
 await connect(page).click();
 await create(page).click();
 await expect(page.getByRole('navigation')).toBeVisible();
 expect(mock.external.filter(r=>r.method==='PATCH')).toHaveLength(1);
 await page.reload();
 opts.ambiguousFiles=true;
 const before=mock.external.length;
 await connect(page).click();
 await expect(page.getByRole('alert')).toContainText(/unambiguously/i);
 expect(mock.external.slice(before).some(r=>r.url.host==='sheets.googleapis.com')).toBe(false);
 opts.ambiguousFiles=false;
 opts.overrideBinding=null;
 await page.reload();
 await connect(page).click();
 await expect(page.getByRole('alert')).toBeVisible();
 await expect(page.getByRole('navigation')).toBeHidden();
 expect(mock.external.slice(before).some(r=>r.url.host==='sheets.googleapis.com')).toBe(false);
});
