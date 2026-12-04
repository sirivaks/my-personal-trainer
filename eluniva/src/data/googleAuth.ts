import type {Account} from '../domain/models';
import {REHEARSAL_TOKEN} from './sheetsPlanRehearsal';
import {allowedSheetsPlanRehearsal} from './googlePilotOrigin';
import {SHEETS_MAX_EVENTS} from './sheetsCodec';
export const TEST_WORKBOOK_TITLE='Eluniva Synthetic QA';
export const WRITE_WORKBOOK_TITLE='Eluniva Synthetic Write QA';
export const REHEARSAL_WORKBOOK_TITLE='Eluniva Synthetic Plans Rehearsal';
const rehearsalHost='https://eluniva-fixtures.invalid';
export const DRIVE_FILE_SCOPE='https://www.googleapis.com/auth/drive.file';
export const GIS_URL='https://accounts.google.com/gsi/client';
const API_DRIVE='https://www.googleapis.com/drive/v3/files/';
const API_SHEETS='https://sheets.googleapis.com/v4/spreadsheets';
const USERINFO='https://openidconnect.googleapis.com/v1/userinfo';
const WORKBOOK_FIELDS='id,name,mimeType,trashed,ownedByMe,isAppAuthorized,shared,permissions(type,role,deleted),appProperties';
const WORKBOOK_KEYS=['elunivaEnvironment','elunivaSchema','elunivaSubject'] as const;
type WorkbookBinding=Record<(typeof WORKBOOK_KEYS)[number],string>;
export type BindingState='legacy'|'bound';
const object=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);
function environmentFor(title:string) {
 if(title===TEST_WORKBOOK_TITLE)return 'synthetic-read';
 if(title===WRITE_WORKBOOK_TITLE)return 'synthetic-write';
 if(title===REHEARSAL_WORKBOOK_TITLE)return 'synthetic-plans-rehearsal';
 throw new Error('Invalid synthetic workbook title.');
}
export async function syntheticWorkbookBinding(subject:string,title:string):Promise<WorkbookBinding>{
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(subject));
 return {elunivaEnvironment:environmentFor(title),elunivaSchema:'1',
  elunivaSubject:Array.from(new Uint8Array(bytes),byte=>byte.toString(16).padStart(2,'0')).join('')};
}
export function workbookBindingState(appProperties:unknown,expected:WorkbookBinding):BindingState|null{
 if(appProperties===undefined)return 'legacy';
 if(!object(appProperties))return null;
 if(!WORKBOOK_KEYS.some(key=>Object.hasOwn(appProperties,key)))return 'legacy';
 return WORKBOOK_KEYS.every(key=>appProperties[key]===expected[key])?'bound':null;
}
type Grant={access_token?:string;scope?:string;expires_in?:string|number;error?:string};
type IdClient={initTokenClient(options:{
 client_id:string;scope:string;include_granted_scopes:boolean;
 callback:(grant:Grant)=>void;error_callback:()=>void;
 }):{requestAccessToken(options:{prompt:string}):void}};
declare global{interface Window{google?:{accounts?:{oauth2?:IdClient}}}}
export type GrantSession={account:Account;accessToken:string;expiresAt:number;controller:AbortController;sheetId?:string;rehearsal?:boolean;verifiedEmail?:string;};
const scopeIsExact=(scope='',personal=false)=>{
 const list=new Set(scope.split(/\s+/).filter(Boolean));
 const email=['email','https://www.googleapis.com/auth/userinfo.email'];
 return list.has(DRIVE_FILE_SCOPE)&&list.has('openid')&&(!personal||email.some(s=>list.has(s)))&&
  [...list].every(s=>s===DRIVE_FILE_SCOPE||s==='openid'||(personal&&email.includes(s)));
};
export const safeId=(value:unknown):value is string=>typeof value==='string'&&/^[A-Za-z0-9_-]{10,160}$/.test(value);
export function ownerOnly(file:unknown,id:string,title=TEST_WORKBOOK_TITLE) {
 if(typeof file!=='object'||!file)return false;
 const row=file as Record<string,unknown>;
 if(row.id!==id||row.name!==title||row.mimeType!=='application/vnd.google-apps.spreadsheet'||row.trashed!==false||row.ownedByMe!==true||row.isAppAuthorized!==true||row.shared===true||!Array.isArray(row.permissions)||row.permissions.length!==1)return false;
 const p=row.permissions[0];
 return p?.type==='user'&&p.role==='owner'&&p.deleted!==true;
}
export class SheetsAccessError extends Error {
 constructor(public readonly status:number, message:string){super(message);}
}
async function json(url:string,session:Pick<GrantSession,'accessToken'|'controller'|'expiresAt'|'rehearsal'>,data?:unknown,method=data?'POST':'GET'):Promise<unknown>{
 if(session.controller.signal.aborted||Date.now()>=session.expiresAt)throw new SheetsAccessError(401,'Google authorization expired.');
 const requestUrl=session.rehearsal?rehearsalHost+new URL(url).pathname+new URL(url).search:url;
 const response=await fetch(requestUrl,{method,credentials:'omit',cache:'no-store',redirect:'error',
  headers:{...(session.rehearsal?{}:{Authorization:'Bearer '+session.accessToken}),...(data?{'Content-Type':'application/json'}:{})},
  signal:AbortSignal.any([session.controller.signal,AbortSignal.timeout(15000)]),...(data?{body:JSON.stringify(data)}:{})});
 if(session.controller.signal.aborted||Date.now()>=session.expiresAt)throw new SheetsAccessError(401,'Google authorization expired.');
 if(!response.ok)throw new SheetsAccessError(response.status,'Google denied the request.');
 return response.json();
}
let gisLoading:Promise<IdClient>|undefined;
function loadGis(rehearsal:boolean):Promise<IdClient>{
 const have=window.google?.accounts?.oauth2;
 if(have)return Promise.resolve(have);
 if(!gisLoading){
  gisLoading=new Promise<IdClient>((resolve,reject)=>{
   const script=document.createElement('script');script.src=rehearsal?rehearsalHost+'/gsi/client':GIS_URL;script.async=true;
   const timer=window.setTimeout(()=>{script.remove();reject(new Error('Google sign-in did not load.'));},12000);
   script.onerror=()=>{window.clearTimeout(timer);script.remove();reject(new Error('Google sign-in did not load.'));};
   script.onload=()=>{window.clearTimeout(timer);const client=window.google?.accounts?.oauth2;if(client)resolve(client);else reject(new Error('Google sign-in is unavailable.'));};
   document.head.append(script);
  }).catch(e=>{gisLoading=undefined;throw e;});
 }
 return gisLoading;
}
export function preloadGoogle(rehearsal=false):Promise<void>{return loadGis(rehearsal).then(()=>undefined);}
export async function authorizeGoogle(clientId:string,controller:AbortController,rehearsal=false,personal=false):Promise<GrantSession>{
 if(personal&&rehearsal)throw new Error('Invalid Google account configuration.');
 if(rehearsal&&!allowedSheetsPlanRehearsal(window.location.origin,clientId,import.meta.env.DEV))throw new Error('Rehearsal is not available.');
 const gis=window.google?.accounts?.oauth2;
 if(!gis)throw new Error('Google sign-in is still loading. Try again in a moment.');
 const granted=await new Promise<Grant>((resolve,reject)=>{
  const timer=window.setTimeout(fail,120000);
  function fail(){cleanup();reject(new Error('Google sign-in did not finish.')); }
  function cleanup(){window.clearTimeout(timer);controller.signal.removeEventListener('abort',fail);}
  controller.signal.addEventListener('abort',fail,{once:true});
  if(controller.signal.aborted){fail();return;}
  try{
   const client=gis.initTokenClient({client_id:clientId,scope:'openid '+(personal?'email ':'')+DRIVE_FILE_SCOPE,include_granted_scopes:false,
    callback:g=>{cleanup();if(controller.signal.aborted||g.error)reject(new Error('Google access was not granted.'));else resolve(g);},
    error_callback:fail});
   client.requestAccessToken({prompt:'select_account'});
  }catch{fail();}
 });
 const seconds=Number(granted.expires_in);
 if(controller.signal.aborted||!granted.access_token||!scopeIsExact(granted.scope,personal)||!Number.isFinite(seconds)||seconds<30||seconds>7200)throw new Error('Google granted an unexpected permission or session; no data was read.');
 if(rehearsal&&granted.access_token!==REHEARSAL_TOKEN)throw new Error('The fixture session could not be verified.');
 const grant={accessToken:granted.access_token,controller,expiresAt:Date.now()+(seconds-15)*1000,rehearsal};
 const identity=await json(USERINFO,grant);
 const user=identity as {sub?:unknown;email?:unknown;email_verified?:unknown}|null;
 const sub=user?.sub;
 if(!safeId(sub)||controller.signal.aborted)throw new Error('Google account could not be verified.');
 if(personal){
  const email=user?.email;
  if(user?.email_verified!==true||typeof email!=='string'||email.length>254||!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))
   throw new Error('Google did not confirm the owner’s email.');
  return {...grant,verifiedEmail:email.toLowerCase(),account:{id:sub,name:''}};
 }
 return {...grant,account:{id:sub,name:'Google test account'}};
}
export async function verifyCreatedSheet(session:GrantSession,id:string,title=TEST_WORKBOOK_TITLE,requireBound=false):Promise<BindingState>{
 if(!safeId(id))throw new Error('Invalid test workbook identity.');
 const file=await json(API_DRIVE+encodeURIComponent(id)+'?fields='+encodeURIComponent(WORKBOOK_FIELDS),session);
 const expected=await syntheticWorkbookBinding(session.account.id,title);
 const binding=object(file)?workbookBindingState(file.appProperties,expected):null;
 if(!ownerOnly(file,id,title)||!binding||(requireBound&&binding!=='bound'))
  throw new Error('This workbook is not a verified owner-only Eluniva test spreadsheet.');
 return binding;
}
/** Mark only a newly created and owner-verified synthetic workbook; never migrate an existing file. */
export async function bindNewTestSheet(session:GrantSession,id:string,title:string):Promise<void>{
 const state=await verifyCreatedSheet(session,id,title);
 if(state==='bound')return;
 const appProperties=await syntheticWorkbookBinding(session.account.id,title);
 const file=await json(API_DRIVE+encodeURIComponent(id)+'?fields='+encodeURIComponent(WORKBOOK_FIELDS),session,{appProperties},'PATCH');
 if(!ownerOnly(file,id,title)||!object(file)||workbookBindingState(file.appProperties,appProperties)!=='bound')
  throw new Error('The private workbook identity could not be confirmed.');
}
/** Bounded lookup of this account's app-authorized synthetic QA workbooks under drive.file. */
export async function findTestSheet(session:GrantSession,title:string):Promise<string|null>{
 const environment=environmentFor(title);
 const query=new URLSearchParams({
  q:"trashed = false and 'me' in owners and mimeType = 'application/vnd.google-apps.spreadsheet' and (name = '"+title+
    "' or appProperties has { key='elunivaEnvironment' and value='"+environment+"' })",
  spaces:'drive',corpora:'user',pageSize:'2',fields:'nextPageToken,incompleteSearch,files(id)',
 });
 const body=await json(API_DRIVE.slice(0,-1)+'?'+query,session) as
  {files?: unknown;nextPageToken?:unknown;incompleteSearch?:unknown}|null;
 if(!body||!Array.isArray(body.files)||body.nextPageToken||body.incompleteSearch||body.files.length>1)
  throw new Error('The private synthetic workbook could not be located unambiguously. Check Google Drive before creating another sheet.');
 if(!body.files.length)return null;
 const id=(body.files[0] as {id?:unknown}|null)?.id;
 if(!safeId(id))throw new Error('Google did not confirm the workbook identity.');
 return id;
}
export async function createTestSheet(session:GrantSession,rows:(string|number)[][],title=TEST_WORKBOOK_TITLE):Promise<string>{
 const payload={properties:{title,locale:'en_US',timeZone:'Etc/UTC'},sheets:[{
  properties:{title:'Eluniva_v1',gridProperties:{rowCount:SHEETS_MAX_EVENTS+2,columnCount:Math.max(12,rows[0]?.length??0),frozenRowCount:1}},
  data:[{startRow:0,startColumn:0,rowData:rows.map(row=>({values:row.map(cell=>({userEnteredValue:typeof cell==='number'?{numberValue:cell}:{stringValue:cell}}))}))}]}]};
 const body=await json(API_SHEETS+'?fields=spreadsheetId',session,payload);
 const id=(body as {spreadsheetId?:unknown}|null)?.spreadsheetId;
 if(!safeId(id))throw new Error('Google did not confirm the workbook ID. Check Drive before trying again.');
 return id;
}
