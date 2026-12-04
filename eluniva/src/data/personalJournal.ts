import type {Snapshot} from '../domain/models';
import {safeId,type GrantSession} from './googleAuth';
import {makeGoogleSheetsStore,type SheetsContext} from './googleSheets';
import {SHEETS_HEADER,SHEETS_MAX_EVENTS,SHEETS_TAB,validSheetsSubject} from './sheetsCodec';
import {boundedJson} from './liveSyntheticPlanTransport';

export type PersonalJournalKind='meals'|'steps'|'workouts'|'custom';
const dataKinds=new Set(['meals','steps','workouts','custom','scheduled']);
const writeKinds=new Set<string>(['meals','steps','workouts','custom']);
const drive='https://www.googleapis.com/drive/v3/files',sheets='https://sheets.googleapis.com/v4/spreadsheets';
const title='Eluniva Personal Journal';
const metadata='id,name,description,mimeType,trashed,ownedByMe,isAppAuthorized,shared,permissions(type,role,deleted),appProperties';
const safeObject=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const denied=()=>new Error('Google did not verify this as your private Eluniva journal. No journal was connected.');
const changed=()=>new Error('The Google journal connection changed. Reconnect and review your entries.');
const notReady=()=>new Error('This journal is read-only or does not support this change.');
async function binding(subject:string){
 const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(subject)));
 return {elunivaEnvironment:'personal-journal',elunivaSchema:'1',elunivaSubject:Array.from(digest,n=>n.toString(16).padStart(2,'0')).join('')};
}
function validateLedger(payload:unknown){
 if(!safeObject(payload)||!Array.isArray(payload.values)||payload.values.length<1||payload.values.length>SHEETS_MAX_EVENTS+1)throw denied();
 const [header,...rows]=payload.values;
 if(!Array.isArray(header)||header.length!==SHEETS_HEADER.length||SHEETS_HEADER.some((key,i)=>header[i]!==key)||
  rows.some(row=>!Array.isArray(row)||!dataKinds.has(row[3])||typeof row[1]!=='string'||/^(fixture|synthetic|rehearsal)[_-]/i.test(row[1])))throw denied();
}

export function makePersonalJournal(current:()=>GrantSession|null,fetcher:typeof fetch=globalThis.fetch.bind(globalThis),options:{allowCreate?:boolean}={}){
 let active:{grant:GrantSession;context:SheetsContext;controller:AbortController;store:ReturnType<typeof makeGoogleSheetsStore>}|null=null;
 function session(g:GrantSession){
  if(current()!==g||g.rehearsal||g.controller.signal.aborted||Date.now()>=g.expiresAt||!g.verifiedEmail||
     !safeId(g.account.id)||!validSheetsSubject(g.account.id)||!/^[A-Za-z0-9._~+/-]{8,4096}={0,2}$/.test(g.accessToken))throw changed();
 }
 async function request(g:GrantSession,url:URL,method='GET',body?:unknown){
  session(g);
  const response=await fetcher(url,{method,headers:{Authorization:'Bearer '+g.accessToken,Accept:'application/json',...(body!==undefined?{'Content-Type':'application/json'}:{})},
   credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.any([g.controller.signal,AbortSignal.timeout(15000)]),
   ...(body!==undefined?{body:JSON.stringify(body)}:{})});
  session(g);return response;
 }
 function metaUrl(id:string){if(!safeId(id))throw denied();const url=new URL(drive+'/'+encodeURIComponent(id));url.searchParams.set('fields',metadata);return url;}
 function checkOwner(body:unknown,id:string){
  if(!safeObject(body)||body.id!==id||body.mimeType!=='application/vnd.google-apps.spreadsheet'||body.trashed!==false||
    body.ownedByMe!==true||body.isAppAuthorized!==true||body.shared!==false||typeof body.name!=='string'||
    /^Eluniva (?:QA |Synthetic |Fictional |Test )/i.test(body.name)||
    (typeof body.description==='string'&&/^Eluniva (?:native-layout )?synthetic /i.test(body.description))||
    !Array.isArray(body.permissions)||body.permissions.length!==1)throw denied();
  const p:unknown=body.permissions[0];
  if(!safeObject(p)||p.type!=='user'||p.role!=='owner'||p.deleted===true)throw denied();
  return body;
 }
 async function verify(g:GrantSession,id:string){
  const expected=await binding(g.account.id);
  const body=checkOwner(await boundedJson(await request(g,metaUrl(id)),16000),id);
  const props=body.appProperties;
  if(!safeObject(props)||Object.entries(expected).some(([k,v])=>props[k]!==v))throw denied();
  session(g);
 }
 const locks=()=>globalThis.isSecureContext?navigator.locks:undefined;
 function select(g:GrantSession,id:string){
  session(g);if(!safeId(id))throw denied();
  if(active?.grant===g&&active.context.sheetId===id)return active;
  active?.controller.abort();
  const controller=new AbortController();
  const context:SheetsContext={accessToken:g.accessToken,subject:g.account.id,sheetId:id,expiresAt:g.expiresAt,
   signal:AbortSignal.any([g.controller.signal,controller.signal])};
  const base=sheets+'/'+encodeURIComponent(id)+'/values/';
  const getUrl=base+encodeURIComponent("'"+SHEETS_TAB+"'!A1:I"+(SHEETS_MAX_EVENTS+2))+'?valueRenderOption=FORMULA';
  const postUrl=base+encodeURIComponent("'"+SHEETS_TAB+"'!A:I")+':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS&includeValuesInResponse=false';
  const assert=()=>{session(g);if(active?.context!==context||context.signal.aborted)throw changed();};
  const guardedFetch:typeof fetch=async(input,init)=>{
   assert();
   const method=init?.method;
   if(typeof input!=='string'||(method==='GET'?input!==getUrl:method!=='POST'||input!==postUrl||!locks()))throw denied();
   await verify(g,id);assert();
   const response=await fetcher(input,init);assert();
   if(!response.ok)return response;
   if(method==='GET'){
    const payload=await boundedJson(response,2_000_000);validateLedger(payload);
    await verify(g,id);assert();
    return new Response(JSON.stringify(payload),{status:200,headers:{'Content-Type':'application/json'}});
   }
   await verify(g,id);assert();return response;
  };
  const store=makeGoogleSheetsStore({getContext:()=>active?.context===context&&current()===g?context:null,fetch:guardedFetch,writeEnabled:!!locks()});
  return active={grant:g,context,controller,store};
 }
 function clear(){
  active?.controller.abort();active=null;
 }
 async function read(g:GrantSession,id:string):Promise<Snapshot>{
  const record=select(g,id);
  try{
   const data=await record.store.read(g.account.id);session(g);
   if(active!==record)throw changed();
   const {days,workouts,meals,steps,custom,scheduled}=data;
   return {days,workouts,meals,steps,custom,scheduled};
  }catch(e){if(active===record)clear();throw e;}
 }
 async function mutate(g:GrantSession,id:string,kind:PersonalJournalKind,run:(record:NonNullable<typeof active>)=>Promise<void>){
  session(g);const lock=locks(),record=active;
  if(!lock||!writeKinds.has(kind)||!record||record.grant!==g||record.context.sheetId!==id)throw notReady();
  await lock.request('eluniva:private-journal:write:v1:'+id,{signal:record.context.signal},async()=>{
   session(g);if(active!==record)throw changed();
   await verify(g,id);session(g);if(active!==record)throw changed();
   await run(record);session(g);if(active!==record)throw changed();
  });
 }
 async function create(g:GrantSession){
  session(g);const lock=locks();if(options.allowCreate!==true||!lock)throw notReady();
  const props=await binding(g.account.id),marker='eluniva:private-journal:create-pending:v1:'+props.elunivaSubject;
  return lock.request(marker,{signal:g.controller.signal},async()=>{
   session(g);
   const find=new URL(drive);
   find.search=new URLSearchParams({q:"trashed = false and 'me' in owners and mimeType = 'application/vnd.google-apps.spreadsheet' and (name = '"+title+"' or appProperties has { key='elunivaEnvironment' and value='personal-journal' })",spaces:'drive',corpora:'user',pageSize:'2',fields:'nextPageToken,incompleteSearch,files(id)'}).toString();
   const found=await boundedJson(await request(g,find),16000);session(g);
   if(!safeObject(found)||!Array.isArray(found.files)||found.files.length>0||found.nextPageToken||found.incompleteSearch||localStorage.getItem(marker)!==null)
    throw new Error('A journal may already exist. Choose it in Drive or check Drive before creating another.');
   localStorage.setItem(marker,'pending');
   // Never repeat uncertain creation or mark a pre-existing file.
   const grid={rowCount:SHEETS_MAX_EVENTS+2,columnCount:9,frozenRowCount:1};
   const url=new URL(sheets);url.searchParams.set('fields','spreadsheetId');
   const created=await boundedJson(await request(g,url,'POST',{properties:{title},sheets:[{properties:{title:SHEETS_TAB,gridProperties:grid},
    data:[{startRow:0,startColumn:0,rowData:[{values:SHEETS_HEADER.map(stringValue=>({userEnteredValue:{stringValue}}))}]}]}]}),16000);
   if(!safeObject(created)||!safeId(created.spreadsheetId))throw denied();
   const id=created.spreadsheetId,fileUrl=metaUrl(id);
   const before=checkOwner(await boundedJson(await request(g,fileUrl),16000),id);
   if(before.name!==title||(before.appProperties!==undefined&&(!safeObject(before.appProperties)||Object.keys(before.appProperties).length)))throw denied();
   await boundedJson(await request(g,fileUrl,'PATCH',{appProperties:props}),16000);
   await verify(g,id);await read(g,id);session(g);
   localStorage.removeItem(marker);
   return id;
  });
 }
 return {read,create,verify,clear,
  save:<K extends PersonalJournalKind>(g:GrantSession,id:string,kind:K,row:Snapshot[K][number])=>mutate(g,id,kind,record=>record.store.save(g.account.id,kind,row)),
  remove:(g:GrantSession,id:string,kind:PersonalJournalKind,rowId:string)=>mutate(g,id,kind,record=>record.store.remove(g.account.id,kind,rowId)),
 };
}
