import { createHash } from 'node:crypto'
import { expect,test,type BrowserContext,type Locator,type Page } from '@playwright/test'
import { SHEETS_HEADER } from '../src/data/sheetsCodec'

const owner='fixture-owner-ellen', other='fixture-owner-jules'
const token='fictional-plan-token', host='eluniva-fixtures.invalid'
const environment='synthetic-plans-rehearsal', title='Eluniva Synthetic Plans Rehearsal'
type Workbook = {id:string;binding?:Record<string,string>;rows:unknown[][]}
type Model={books: Map<string,Workbook>;appendCount:number;creationCount:number}
const newModel=():Model=>({books:new Map(),appendCount:0,creationCount:0})

async function fixture(browser:BrowserContext, state:Model, subject:string, options:{deny?:boolean;loseAppend?:boolean;misbound?:boolean;badToken?:boolean}={}){
 const unexpected:string[]=[]
 let lost=false
 const wanted=()=>state.books.get(subject)
 await browser.route('**/*',async route=>{
  const req=route.request(), url=new URL(req.url()), method=req.method()
  if(url.hostname==='127.0.0.1')return route.continue()
  if(url.hostname!==host){unexpected.push(url.origin);return route.abort()}
  expect((await req.allHeaders()).authorization).toBeUndefined()
  const json=(value:unknown,status=200)=>route.fulfill({status,contentType:'application/json',
   headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET,POST,PATCH,OPTIONS','Access-Control-Allow-Headers':'content-type'},body:JSON.stringify(value)})
  if(method==='OPTIONS')return json({},200)
  const path=url.pathname
  if(path==='/gsi/client')return route.fulfill({status:200,contentType:'application/javascript',body:
   `window.google={accounts:{oauth2:{initTokenClient(cfg){return {requestAccessToken(){queueMicrotask(()=>cfg.callback(${options.deny?' {error:"access_denied"}':`{access_token:${JSON.stringify(options.badToken?'not-a-fixture-token':token)},expires_in:3600,scope:cfg.scope}`}))}}}}}};`})
  if(path==='/v1/userinfo')return json({sub:subject})
  if(path==='/drive/v3/files'){
   expect(url.searchParams.get('q')).toContain(`value='${environment}'`)
   const b=wanted();return json({incompleteSearch:false,files:b?[{id:b.id}]:[]})
  }
  if(path==='/v4/spreadsheets'&&method==='POST'){
   expect(wanted()).toBeUndefined()
   const body=req.postDataJSON();
   expect(body.properties.title).toBe(title)
   const rows=body.sheets[0].data[0].rowData.map((r:{values:{userEnteredValue:{stringValue:string}}[]})=>r.values.map(c=>c.userEnteredValue.stringValue))
   expect(rows).toEqual([SHEETS_HEADER])
   const book={id:'fixture-workbook-'+subject.slice('fixture-owner-'.length),rows}
   state.books.set(subject,book);state.creationCount++
   return json({spreadsheetId:book.id})
  }
  const book=wanted();
  if(book&&path==='/drive/v3/files/'+book.id){
   if(method==='PATCH'){
    const binding=req.postDataJSON().appProperties
    expect(binding).toEqual({elunivaEnvironment:environment,elunivaSchema:'1',elunivaSubject:createHash('sha256').update(subject).digest('hex')})
    book.binding=binding
   }
   return json({id:book.id,mimeType:'application/vnd.google-apps.spreadsheet',name:title,ownedByMe:true,isAppAuthorized:true,
    shared:false,trashed:false,permissions:[{type:'user',role:'owner'}],
    appProperties:options.misbound?{...book.binding,elunivaSubject:'wrong'}:book.binding})
  }
  if(book&&path.startsWith('/v4/spreadsheets/'+book.id+'/values/')){
   if(method==='POST'){
    expect(url.searchParams.get('valueInputOption')).toBe('RAW')
    const [row]=req.postDataJSON().values
    const plan=JSON.parse(row[8])
    expect(row[2]).toBe(subject)
    expect(plan).toMatchObject({owner:subject,workbook:book.id,environment:'synthetic-sheets-rehearsal'})
    book.rows.push(row);state.appendCount++
    if(options.loseAppend&&!lost){lost=true;return route.abort()}
    return json({spreadsheetId:book.id,updatedCells:9,updatedRange:'Eluniva_v1!A1:I1'})
   }
   return json({values:book.rows})
  }
  unexpected.push(method+' '+path)
  return route.abort()
 })
 return unexpected
}
const action=(p:Page|Locator,name:string)=>p.getByRole('button',{name,exact:true})
const nav=(p:Page,name:string)=>p.getByRole('navigation').getByRole('button',{name,exact:true})
const details=(p:Page,name:string)=>p.locator('summary').filter({hasText:new RegExp('^'+name)})

test('one-time fictional plans load in a fresh browser for the same account but never the other owner',async({page,context,browser,baseURL})=>{
 const state=newModel(),one=await fixture(context,state,owner,{loseAppend:true})
 await page.goto('/')
 await action(page,'Connect Google').click()
 await action(page,'Create private test sheet').click()
 await expect(page.getByRole('heading',{name:'No workout planned',exact:true})).toBeVisible()
 await nav(page,'Fitness').click()
 await action(page,'Set up my plan').click()
 await details(page,'Try a fictional programme').click()
 await action(page,'Load sample programme').click()
 await action(page,'Review activation').click()
 await action(page,'Confirm fictional programme').click()
 await expect(page.getByText('Fictional programme active from', {exact:false})).toBeVisible()
 expect(state.appendCount).toBe(1)
 await action(page,'Back to Fitness').click()
 await expect(page.getByRole('heading',{name:'Foundations circuit',exact:true})).toBeVisible()
 await nav(page,'Nutrition').click()
 await action(page,'Planned meals View the menu for this day').click()
 await action(page,'Set up planned meals').click()
 await action(page,'Load fictional rotation').click()
 await expect(page.getByRole('heading',{name:'Garden menu'})).toBeVisible()
 await expect(page.getByText('Carrot soup',{exact:true}).first()).toBeVisible()
 expect(state.appendCount).toBe(2)
 await nav(page,'More').click()
 await action(page,'Disconnect Google Sheets').click()
 await expect(page.getByRole('navigation')).toHaveCount(0)
 const fresh=await browser.newContext({baseURL})
 const second=await browser.newContext({baseURL})
 try{
  const again=await fixture(fresh,state,owner),different=await fixture(second,state,other)
  const p=await fresh.newPage()
  await p.goto('/');await action(p,'Connect Google').click()
  await expect(p.getByRole('heading',{name:'Foundations circuit',exact:true})).toBeVisible()
  const homeMenu=p.getByRole('link',{name:/Garden menu.*View daily menu/})
  await expect(homeMenu).toContainText('Carrot soup')
  await expect(homeMenu).toContainText('1975 kcal')
  await expect(p.locator('.el-metrics > div').filter({hasText:'Calories eaten'})).toContainText('Not logged')
  await nav(p,'Fitness').click()
  await expect(p.getByRole('heading',{name:'Foundations circuit',exact:true})).toBeVisible()
  await nav(p,'Nutrition').click()
  await action(p,'Planned meals View the menu for this day').click()
  await expect(p.getByRole('heading',{name:'Garden menu'})).toBeVisible()
  await expect(p.getByText('Carrot soup',{exact:true}).first()).toBeVisible()
  const lunch=p.getByRole('region',{name:'Menu for the selected day'}).getByRole('region',{name:'Lunch'})
  await expect(lunch).toContainText('160 kcal planned')
  await expect(action(lunch,'Swap lunch')).toHaveCount(0)
  await lunch.locator('summary.my-menu-row-summary').click()
  await expect(action(lunch,'Swap lunch')).toBeVisible()
  await expect(lunch.getByText('Source: Fictional recipe fixture')).toBeVisible()
  await details(p,'Planned nutrition targets').click()
  await expect(p.getByText('1975 kcal',{exact:true})).toBeVisible()
  await expect(p.getByText('Source: Fictional QA plan',{exact:true})).toBeVisible()
  await p.getByLabel('Menu date').fill('2026-12-08')
  await expect(p.getByRole('heading',{name:/Flexible day/})).toBeVisible()
  await nav(p,'Home').click()
  await expect(p.getByRole('heading',{name:'Rest and recovery',exact:true})).toBeVisible()
  const n=await second.newPage()
  await n.goto('/');await action(n,'Connect Google').click();await action(n,'Create private test sheet').click()
  await expect(n.getByRole('heading',{name:'No workout planned',exact:true})).toBeVisible()
  await nav(n,'Nutrition').click();await action(n,'Planned meals View the menu for this day').click()
  await expect(action(n,'Set up planned meals')).toBeVisible()
  await expect(n.getByText('Carrot soup',{exact:true})).toHaveCount(0)
  expect(state.creationCount).toBe(2)
  expect(state.appendCount).toBe(2)
  expect([...one,...again,...different]).toEqual([])
 }finally{await fresh.close();await second.close()}
})

test('a denied grant and a misbound workbook show neither prior nor demo plans',async({page,context,browser,baseURL})=>{
 const state=newModel(), denied=await fixture(context,state,owner,{deny:true})
 await page.goto('/');await action(page,'Connect Google').click()
 await expect(page.getByRole('alert')).toContainText('Could not connect')
 await expect(page.getByRole('navigation')).toHaveCount(0)
 expect(denied).toEqual([])
 for(const failure of ['badToken','misbound'] as const){
  const c=await browser.newContext({baseURL})
  try{
   state.books.set(owner,{id:'fixture-workbook-ellen',rows:[[...SHEETS_HEADER]]})
   const seen=await fixture(c,state,owner,{[failure]:true})
   const p=await c.newPage();await p.goto('/');await action(p,'Connect Google').click()
   await expect(p.getByRole('alert')).toContainText('Could not connect')
   await expect(p.getByRole('navigation')).toHaveCount(0)
   await expect(action(p,'Create private test sheet')).toHaveCount(0)
   expect(seen).toEqual([])
  }finally{await c.close()}
 }
 expect(state.creationCount).toBe(0);expect(state.appendCount).toBe(0)
})

test('explicit file selection previews a different fictional schedule, writes once and reopens after reconnect',async({page,context,browser,baseURL})=>{
 const state=newModel(),seen=await fixture(context,state,owner)
 await page.goto('/')
 await action(page,'Connect Google').click()
 await action(page,'Create private test sheet').click()
 await nav(page,'Fitness').click()
 await action(page,'Set up my plan').click()
 await details(page,'Try a fictional programme').click()
 const chooser=page.getByLabel('Choose a fictional programme JSON file')
 await chooser.setInputFiles({name:'invalid.json',mimeType:'application/json',buffer:Buffer.from('{"schemaVersion":902}')})
 await expect(page.getByRole('alert')).toContainText('Nothing was saved')
 expect(state.appendCount).toBe(0)
 const name='Lighthouse practice'
 const program={name,id:'fixture-lighthouse',schemaVersion:1,revision:2,sessionDurationCapMinutes:18,
  templates:[{id:'step',name:'Lighthouse circuit',steps:[{id:'moves',name:'Gentle step practice',phase:'training',durationMinutes:4}]}],
  weeks:[{days:[{kind:'session',templateId:'step'},...Array.from({length:6},()=>({kind:'rest'}))]}]}
 await chooser.setInputFiles({name:'fictional-lighthouse.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(program))})
 await expect(page.getByRole('region',{name:'Fictional programme preview'})).toContainText(name+' · v2')
 expect(state.appendCount).toBe(0)
 await action(page,'Review activation').click()
 await action(page,'Cancel fictional activation').click()
 expect(state.appendCount).toBe(0)
 await action(page,'Review activation').click()
 await action(page,'Confirm fictional programme').click()
 await expect(page.getByText('Fictional programme active from',{exact:false})).toBeVisible()
 expect(state.appendCount).toBe(1)
 expect(JSON.stringify(state.books.get(owner)?.rows)).not.toContain('fictional-lighthouse.json')
 await nav(page,'More').click()
 await action(page,'Disconnect Google Sheets').click()
 const again=await browser.newContext({baseURL})
 try{
  const other=await fixture(again,state,owner),newPage=await again.newPage()
  await newPage.goto('/');await action(newPage,'Connect Google').click()
  await expect(newPage.getByRole('heading',{name:'Lighthouse circuit',exact:true})).toBeVisible()
  await nav(newPage,'Fitness').click()
  await expect(newPage.getByRole('heading',{name:'Lighthouse circuit',exact:true})).toBeVisible()
  await expect(newPage.getByRole('region',{name:'Training programme'})).toContainText(name)
  await expect(action(newPage,'Set up my plan')).toHaveCount(0)
  expect(state.appendCount).toBe(1)
  expect([...seen,...other]).toEqual([])
 }finally{await again.close()}
})
