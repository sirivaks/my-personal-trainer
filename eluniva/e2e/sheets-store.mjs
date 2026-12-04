import assert from 'node:assert/strict'
import { createServer } from 'vite'

const vite = await createServer({
  configFile:false,
  optimizeDeps:{noDiscovery:true,include:[]},
  server:{middlewareMode:true,ws:false},
  appType:'custom',
})
try {
  const { makeGoogleSheetsStore }=await vite.ssrLoadModule('/src/data/googleSheets.ts')
  const { SHEETS_HEADER, SHEETS_TAB }=await vite.ssrLoadModule('/src/data/sheetsCodec.ts')
  const picked='OnlySyntheticSelectedSheet_0123456789'
  const alternate='SyntheticSecondSelectedSheet_012345678'
  const token='fixture-memory-access-only-123'
  const subject='fixture-subject-one'
  const controller=new AbortController()
  const valid={accessToken:token,subject,sheetId:picked,expiresAt:Date.now()+90_000,signal:controller.signal}
  const requests=[]
  let current=valid
  let response=()=>new Response(JSON.stringify({range:`${SHEETS_TAB}!A1:I3`,values:[SHEETS_HEADER]}))
  const fake=async (url,init={})=>{
    requests.push({url:new URL(String(url)),method:init.method||'GET',headers:new Headers(init.headers),signal:init.signal})
    return response()
  }
  const store=makeGoogleSheetsStore({getContext:()=>current,fetch:fake,writeEnabled:false})
  const snapshot=await store.read(subject)
  assert.deepEqual(snapshot.meals,[])
  assert.equal(requests.length,1)
  const first=requests[0]
  assert.equal(first.url.origin,'https://sheets.googleapis.com')
  assert.match(first.url.pathname,new RegExp('^/v4/spreadsheets/'+picked+'/values/'))
  assert.equal(first.method,'GET')
  assert.equal(first.headers.get('Authorization'),'Bearer '+token)
  assert(!first.url.href.includes(token))
  assert.equal(first.url.searchParams.get('valueRenderOption'),'FORMULA')
  assert.match(decodeURIComponent(first.url.pathname),new RegExp(SHEETS_TAB))
  console.log('PASS selected-file-only bounded read; bearer header not URL; no writes')

  const before=requests.length
  await assert.rejects(store.read('fixture-subject-two'))
  current={...valid,expiresAt:Date.now()-100}
  await assert.rejects(store.read(subject))
  assert.equal(requests.length,before,'wrong account and expired grants must be denied before HTTP')
  console.log('PASS wrong subject and expired grants barred before HTTP')

  for(const status of [401,403]){
    current={...valid}
    response=()=>new Response('{}',{status})
    const called=requests.length
    await assert.rejects(store.read(subject), undefined, 'Google HTTP '+status+' must not yield a successful snapshot')
    assert.equal(requests.length,called+1)
    if(status===401){await assert.rejects(store.read(subject));assert.equal(requests.length,called+1,'invalid bearer context not retried')}
  }
  console.log('PASS mocked Google 401 and 403 are rejected, not empty-success')

  let release
  let ready
  const began=new Promise(r=>{ready=r})
  response=()=>new Promise(r=>{release=r;ready()})
  current={...valid}
  const pending=store.read(subject)
  // Attach a rejection handler before the async request is settled.
  const verdict=assert.rejects(pending)
  await Promise.race([began,new Promise((_,reject)=>{const t=setTimeout(()=>reject(Error('Mock GET never began')),1200);t.unref()})])
  current={...valid,subject:'fixture-subject-two',sheetId:alternate}
  controller.abort()
  release(new Response(JSON.stringify({range:`${SHEETS_TAB}!A1:I2`,values:[SHEETS_HEADER]})))
  await verdict
  assert.equal(requests.filter(r=>r.url.pathname.includes(alternate)).length,0)
  console.log('PASS transport ignored abort but displaced request was still rejected on account/file change')

  current={...valid,signal:new AbortController().signal}
  const beforeWrites=requests.length
  await assert.rejects(store.save(subject,'steps',{id:'fake-step',date:'2026-12-07',steps:0}))
  await assert.rejects(store.remove(subject,'steps','fake-step'))
  assert.equal(requests.length,beforeWrites)
  console.log('PASS default read-only store performs no transport request for saves/deletes')
} finally {
  await vite.close()
}
