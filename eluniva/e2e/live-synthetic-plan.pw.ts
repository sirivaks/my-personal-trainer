import {createHash} from 'node:crypto';
import {expect,test,type BrowserContext,type Page} from '@playwright/test';
import {
  LIVE_SYNTHETIC_PLAN_ENV as environment,LIVE_SYNTHETIC_PLAN_HEADER as header,
  LIVE_SYNTHETIC_PLAN_RANGE as range,LIVE_SYNTHETIC_PLAN_TAB as tab,LIVE_SYNTHETIC_PLAN_TITLE as title,
} from '../src/data/liveSyntheticPlanPreflight';

const token='ya29.fake-deterministic-not-real';
const client='111111111111-fictionalclientid.apps.googleusercontent.com';
const first='owner-synthetic-alpha',second='owner-synthetic-beta';
const digest=(text:string)=>createHash('sha256').update(text).digest('hex');
type Book={id:string;rows:unknown[][];mark?:Record<string,string>};
type Model=Map<string,Book>;
type Failure={deny?:boolean;shared?:boolean;copied?:boolean;unmarked?:boolean;duplicate?:boolean;wrongRows?:boolean;loseCreate?:boolean; expiresIn?:number; emptyProperties?:boolean};

async function fixture(context:BrowserContext, books:Model, subject:string,fail:Failure={}){
 const outbound:{method:string;path:string}[]=[],unexpected:string[]=[];
 await context.route('**/*',async route=>{
  const r=route.request(), url=new URL(r.url()),method=r.method();
  if(url.origin==='http://localhost:5173')return route.continue();
  if(!['accounts.google.com','openidconnect.googleapis.com','www.googleapis.com','sheets.googleapis.com'].includes(url.hostname)){
    unexpected.push(url.origin);return route.abort();
  }
  if(method==='OPTIONS')return route.fulfill({status:204,headers:{'Access-Control-Allow-Origin':'*',
    'Access-Control-Allow-Methods':'GET,POST,PATCH,PUT,OPTIONS','Access-Control-Allow-Headers':'authorization,accept,content-type'}});
  if(url.hostname==='accounts.google.com'&&url.pathname==='/gsi/client')return route.fulfill({status:200,contentType:'application/javascript',body:
   `window.google={accounts:{oauth2:{initTokenClient(c){
    if(c.client_id!==${JSON.stringify(client)} || c.include_granted_scopes!==false || c.scope!=='openid https://www.googleapis.com/auth/drive.file')throw Error('Unexpected test scope');
    return {requestAccessToken(){queueMicrotask(()=>c.callback(${JSON.stringify(fail.deny?{error:'access_denied'}:{access_token:token,expires_in:fail.expiresIn??3600,scope:'openid https://www.googleapis.com/auth/drive.file'})}))}}
   }}}};`});
  const path=decodeURIComponent(url.pathname);
  outbound.push({method,path});
  expect((await r.allHeaders()).authorization).toBe('Bearer '+token);
  expect(r.url()).not.toContain(token);
  const json=(value:unknown,status=200)=>route.fulfill({status,contentType:'application/json',
    headers:{'Access-Control-Allow-Origin':'*'},body:JSON.stringify(value)});
  if(url.hostname==='openidconnect.googleapis.com'&&path==='/v1/userinfo')return json({sub:subject});
  const book=books.get(subject);
  if(url.hostname==='www.googleapis.com'&&path==='/drive/v3/files'&&method==='GET'){
    const q=url.searchParams.get('q');expect(q).toContain("'me' in owners");expect(q).toContain(title);expect(q).toContain(environment);
    const files=fail.duplicate?[{id:'duplicate-qa-fixture-a'},{id:'duplicate-qa-fixture-b'}]:book?[{id:book.id}]:[];
    return json({files,incompleteSearch:false});
  }
  if(url.hostname==='sheets.googleapis.com'&&path==='/v4/spreadsheets'&&method==='POST'){
    const payload=r.postDataJSON();
    expect(payload).toEqual({properties:{title,locale:'en_US',timeZone:'Etc/UTC'},
      sheets:[{properties:{title:tab,gridProperties:{rowCount:4,columnCount:7,frozenRowCount:1}}}]});
    expect(book).toBeUndefined();
    const id='fictional-existing-sheet-'+subject;
    books.set(subject,{id,rows:[]});
    return fail.loseCreate?route.abort():json({spreadsheetId:id});
  }
  if(book&&url.hostname==='www.googleapis.com'&&path==='/drive/v3/files/'+book.id){
    if(method==='PATCH'){
      expect(fail.shared).not.toBe(true);
      expect(book.mark).toBeUndefined();
      const mark=r.postDataJSON().appProperties;
      expect(mark).toEqual({elunivaEnvironment:environment,elunivaSchema:'1',elunivaSubject:digest(subject),elunivaPlanWorkbook:digest(book.id)});
      book.mark=mark;
    }
    const appProperties=fail.unmarked?undefined:fail.copied?{...book.mark,elunivaPlanWorkbook:'copied'}:book.mark??(fail.emptyProperties?{}:undefined);
    return json({id:book.id,name:title,mimeType:'application/vnd.google-apps.spreadsheet',trashed:false,ownedByMe:true,
      isAppAuthorized:true,shared:!!fail.shared,permissions:fail.shared?[{type:'anyone',role:'reader'}]:[{type:'user',role:'owner'}],appProperties});
  }
  if(book&&url.hostname==='sheets.googleapis.com'&&path.startsWith('/v4/spreadsheets/'+book.id+'/values/')){
    if(method==='PUT'){
      expect(path).toContain(tab+'!A1:G3');expect(url.searchParams.get('valueInputOption')).toBe('RAW');
      expect(book.rows).toEqual([]);
      const data=r.postDataJSON();
      expect(data.range).toBe(tab+'!A1:G3');expect(data.majorDimension).toBe('ROWS');
      expect(data.values[0]).toEqual(header);
      expect(data.values).toHaveLength(3);
      const [programme,nutrition]=data.values.slice(1);
      expect(programme.slice(0,6)).toEqual([1,environment,subject,book.id,'importedProgramme','imported-programme']);
      expect(nutrition.slice(0,6)).toEqual([1,environment,subject,book.id,'nutritionPlan','nutrition-plan']);
      expect(JSON.parse(programme[6]).programme.name).toBe('Lantern QA programme');
      expect(JSON.parse(nutrition[6]).rotation.menus[0].name).toBe('Orchard QA menu');
      book.rows=data.values;
      return json({spreadsheetId:book.id,updatedRange:tab+'!A1:G3',updatedRows:3,updatedColumns:7,updatedCells:21});
    }
    expect(path).toContain(range);expect(url.searchParams.get('valueRenderOption')).toBe('FORMULA');
    expect(url.searchParams.get('majorDimension')).toBe('ROWS');expect(book.mark).toBeDefined();
    const values=fail.wrongRows?book.rows.map((row,i)=>i===1?row.map((cell,n)=>n===2?second:cell):row):book.rows;
    return json({range,majorDimension:'ROWS',values});
  }
  unexpected.push(method+' '+url.origin+path);
  return route.abort();
 });
 return {outbound,unexpected};
}

const button=(p:Page,name:string)=>p.getByRole('button',{name,exact:true});
const nav=(p:Page,name:string)=>p.getByRole('navigation').getByRole('button',{name,exact:true});
const connect=async(p:Page)=>{await p.goto('/');await button(p,'Connect Google').click();};
const create=(p:Page)=>button(p,'Create fictional plan workbook');
async function readOnlyJourney(p:Page) {
 await expect(p.getByRole('heading',{name:'Lantern circuit',exact:true})).toBeVisible();
 await expect(p.getByRole('link',{name:/Orchard QA menu.*View Nutrition diary/})).toContainText('Fictional grain bowl');
 await nav(p,'Fitness').click();
 await expect(p.getByRole('region',{name:'Training programme'})).toContainText('Lantern QA programme');
 await expect(p.locator('input[type=file]')).toHaveCount(0);
 await expect(button(p,'Create workout')).toHaveCount(0);
 await nav(p,'Nutrition').click();
 await p.getByText('Planned meals',{exact:true}).click();
 await expect(p.getByRole('region',{name:'Read-only fictional menu'})).toContainText('1 sample bowl');
 await expect(p.getByRole('button',{name:/Add food|Swap|Draft log|Edit meal plan/})).toHaveCount(0);
 await p.getByText('Fictional plan targets',{exact:true}).click();
 await expect(p.getByText('2020 kcal',{exact:true})).toBeVisible();
 expect(await p.evaluate(()=>JSON.stringify({stores:[...Object.entries(localStorage),...Object.entries(sessionStorage)],href:location.href,cookie:document.cookie}))).not.toContain(token);
}

test('explicit fresh bootstrap and fresh-browser restore through real-shaped Google routes',async({page,context,browser,baseURL})=>{
 const books:Model=new Map(),actual=await fixture(context,books,first,{emptyProperties:true});
 await connect(page);
 await expect(create(page)).toBeVisible();
 expect(actual.outbound.every(r=>r.method==='GET')).toBe(true);
 await create(page).click();
 await readOnlyJourney(page);
 expect(actual.outbound.filter(r=>r.method!=='GET').map(r=>r.method)).toEqual(['POST','PUT','PATCH']);
 expect(actual.unexpected).toEqual([]);
 await nav(page,'More').click();await button(page,'Disconnect Google Sheets').click();
 await expect(page.getByRole('navigation')).toHaveCount(0);
 const fresh=await browser.newContext({baseURL}),different=await browser.newContext({baseURL});
 try{
   const reconnect=await fixture(fresh,books,first),foreign=await fixture(different,books,second);
   const same=await fresh.newPage();await connect(same);await readOnlyJourney(same);
   expect(reconnect.outbound.every(r=>r.method==='GET')).toBe(true);expect(reconnect.unexpected).toEqual([]);
   const stranger=await different.newPage();await connect(stranger);await expect(create(stranger)).toBeVisible();
   await expect(stranger.getByRole('navigation')).toHaveCount(0);
   expect(foreign.outbound.every(r=>!r.path.includes(books.get(first)!.id))).toBe(true);
   expect(foreign.unexpected).toEqual([]);
 }finally{await fresh.close();await different.close();}
});

test('shared, copied, ambiguous and foreign rows never restore a fictional or demo plan',async({page,context,browser,baseURL})=>{
 const books:Model=new Map();await fixture(context,books,first);
 await connect(page);await create(page).click();await readOnlyJourney(page);
 for(const failure of [{deny:true},{shared:true},{copied:true},{unmarked:true},{duplicate:true},{wrongRows:true}]){
   const browserContext=await browser.newContext({baseURL});
   try{
     const log=await fixture(browserContext,books,first,failure),p=await browserContext.newPage();
     await connect(p);
     await expect(p.getByRole('alert')).toContainText('Could not connect');
     await expect(p.getByRole('navigation')).toHaveCount(0);
     await expect(create(p)).toHaveCount(0);
     expect(log.outbound.every(r=>r.method==='GET')).toBe(true);
     if(!failure.wrongRows)expect(log.outbound.some(r=>r.path.includes('/values/'))).toBe(false);
   }finally{await browserContext.close();}
 }
});

test('uncertain creation never repeats or writes to a pre-existing unbound workbook',async({page,context})=>{
 const books:Model=new Map(),calls=await fixture(context,books,first,{loseCreate:true});
 await connect(page);await create(page).click();
 await expect(page.getByRole('alert')).toContainText('before creating another sheet');
 await connect(page);
 await expect(page.getByRole('alert')).toContainText('Could not connect');
 await expect(create(page)).toHaveCount(0);
 expect(calls.outbound.filter(r=>r.method!=='GET').map(r=>r.method)).toEqual(['POST']);
 expect(books.get(first)?.rows).toEqual([]);
});

test('on resume expired plans clear without retaining token or falling back to a demo',async({page,context})=>{
 const books:Model=new Map();await fixture(context,books,first,{expiresIn:31});
 const start=new Date('2026-12-07T10:00:00Z');
 await page.clock.install({time:start});await connect(page);await create(page).click();
 await expect(page.getByRole('heading',{name:'Lantern circuit',exact:true})).toBeVisible();
 await page.clock.setSystemTime(new Date(start.getTime()+25_000));
 await page.evaluate(()=>window.dispatchEvent(new Event('pageshow')));
 await expect(page.getByRole('navigation')).toHaveCount(0);
 await expect(button(page,'Connect Google')).toBeVisible();
 await expect(page.getByRole('heading',{name:'Lantern circuit',exact:true})).toHaveCount(0);
 expect(await page.evaluate(()=>JSON.stringify(Object.entries(localStorage)))).not.toContain(token);
});
