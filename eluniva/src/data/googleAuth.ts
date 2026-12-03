import type {Account} from '../domain/models';
import {SHEETS_MAX_EVENTS} from './sheetsCodec';
export const TEST_WORKBOOK_TITLE='Eluniva Synthetic QA';
export const WRITE_WORKBOOK_TITLE='Eluniva Synthetic Write QA';
export const DRIVE_FILE_SCOPE='https://www.googleapis.com/auth/drive.file';
export const GIS_URL='https://accounts.google.com/gsi/client';
const API_DRIVE='https://www.googleapis.com/drive/v3/files/';
const API_SHEETS='https://sheets.googleapis.com/v4/spreadsheets';
const USERINFO='https://openidconnect.googleapis.com/v1/userinfo';
type Grant={access_token?:string;scope?:string;expires_in?:string|number;error?:string};
type IdClient={initTokenClient(options:{
 client_id:string;scope:string;include_granted_scopes:boolean;
 callback:(grant:Grant)=>void;error_callback:()=>void;
 }):{requestAccessToken(options:{prompt:string}):void}};
declare global{interface Window{google?:{accounts?:{oauth2?:IdClient}}}}
export type GrantSession={account:Account;accessToken:string;expiresAt:number;controller:AbortController;sheetId?:string;};
const scopeIsExact=(scope='')=>{
 const list=new Set(scope.split(/\s+/).filter(Boolean));
 return list.has(DRIVE_FILE_SCOPE)&&list.has('openid')&&[...list].every(s=>s===DRIVE_FILE_SCOPE||s==='openid');
};
export const safeId=(value:unknown):value is string=>typeof value==='string'&&/^[A-Za-z0-9_-]{10,160}$/.test(value);
export function ownerOnly(file:unknown,id:string,title=TEST_WORKBOOK_TITLE) {
 if(typeof file!=='object'||!file)return false;
 const row=file as Record<string,unknown>;
 if(row.id!==id||row.name!==title||row.mimeType!=='application/vnd.google-apps.spreadsheet'||row.trashed!==false||row.ownedByMe!==true||row.isAppAuthorized!==true||!Array.isArray(row.permissions)||row.permissions.length!==1)return false;
 const p=row.permissions[0];
 return p?.type==='user'&&p.role==='owner'&&p.deleted!==true;
}
export class SheetsAccessError extends Error {
 constructor(public readonly status:number, message:string){super(message);}
}
async function json(url:string,session:Pick<GrantSession,'accessToken'|'controller'|'expiresAt'>,data?:unknown):Promise<unknown>{
 if(session.controller.signal.aborted||Date.now()>=session.expiresAt)throw new SheetsAccessError(401,'Google authorization expired.');
 const response=await fetch(url,{method:data?'POST':'GET',credentials:'omit',cache:'no-store',redirect:'error',
  headers:{Authorization:'Bearer '+session.accessToken,...(data?{'Content-Type':'application/json'}:{})},
  signal:AbortSignal.any([session.controller.signal,AbortSignal.timeout(15000)]),...(data?{body:JSON.stringify(data)}:{})});
 if(session.controller.signal.aborted||Date.now()>=session.expiresAt)throw new SheetsAccessError(401,'Google authorization expired.');
 if(!response.ok)throw new SheetsAccessError(response.status,'Google denied the request.');
 return response.json();
}
let gisLoading:Promise<IdClient>|undefined;
function loadGis():Promise<IdClient>{
 const have=window.google?.accounts?.oauth2;
 if(have)return Promise.resolve(have);
 if(!gisLoading){
  gisLoading=new Promise<IdClient>((resolve,reject)=>{
   const script=document.createElement('script');script.src=GIS_URL;script.async=true;
   const timer=window.setTimeout(()=>{script.remove();reject(new Error('Google sign-in did not load.'));},12000);
   script.onerror=()=>{window.clearTimeout(timer);script.remove();reject(new Error('Google sign-in did not load.'));};
   script.onload=()=>{window.clearTimeout(timer);const client=window.google?.accounts?.oauth2;if(client)resolve(client);else reject(new Error('Google sign-in is unavailable.'));};
   document.head.append(script);
  }).catch(e=>{gisLoading=undefined;throw e;});
 }
 return gisLoading;
}
export function preloadGoogle():Promise<void>{return loadGis().then(()=>undefined);}
export async function authorizeGoogle(clientId:string,controller:AbortController):Promise<GrantSession>{
 const gis=window.google?.accounts?.oauth2;
 if(!gis)throw new Error('Google sign-in is still loading. Try again in a moment.');
 const granted=await new Promise<Grant>((resolve,reject)=>{
  const timer=window.setTimeout(fail,120000);
  function fail(){cleanup();reject(new Error('Google sign-in did not finish.')); }
  function cleanup(){window.clearTimeout(timer);controller.signal.removeEventListener('abort',fail);}
  controller.signal.addEventListener('abort',fail,{once:true});
  if(controller.signal.aborted){fail();return;}
  try{
   const client=gis.initTokenClient({client_id:clientId,scope:'openid '+DRIVE_FILE_SCOPE,include_granted_scopes:false,
    callback:g=>{cleanup();if(controller.signal.aborted||g.error)reject(new Error('Google access was not granted.'));else resolve(g);},
    error_callback:fail});
   client.requestAccessToken({prompt:'select_account'});
  }catch{fail();}
 });
 const seconds=Number(granted.expires_in);
 if(controller.signal.aborted||!granted.access_token||!scopeIsExact(granted.scope)||!Number.isFinite(seconds)||seconds<30||seconds>7200)throw new Error('Google granted an unexpected permission or session; no data was read.');
 const grant={accessToken:granted.access_token,controller,expiresAt:Date.now()+(seconds-15)*1000};
 const identity=await json(USERINFO,grant);
 const sub=(identity as {sub?:unknown}|null)?.sub;
 if(!safeId(sub)||controller.signal.aborted)throw new Error('Google account could not be verified.');
 return {...grant,account:{id:sub,name:'Google test account'}};
}
export async function verifyCreatedSheet(session:GrantSession,id:string,title=TEST_WORKBOOK_TITLE):Promise<void>{
 if(!safeId(id))throw new Error('Invalid test workbook identity.');
 const f='id,name,mimeType,trashed,ownedByMe,isAppAuthorized,permissions(type,role,deleted)';
 const file=await json(API_DRIVE+encodeURIComponent(id)+'?fields='+encodeURIComponent(f),session);
 if(!ownerOnly(file,id,title))throw new Error('This workbook is not a verified owner-only Eluniva test spreadsheet.');
}
/**
 * Bounded cross-device lookup for the two named synthetic workbooks only.
 * The caller separately verifies owner-only permissions and validates the
 * subject-bound synthetic ledger before admitting the selected file.
 */
export async function findTestSheet(session:GrantSession,title:string):Promise<string|null>{
 if(title!==TEST_WORKBOOK_TITLE&&title!==WRITE_WORKBOOK_TITLE)throw new Error('Invalid synthetic workbook title.');
 const query=new URLSearchParams({
  q:"trashed = false and 'me' in owners and mimeType = 'application/vnd.google-apps.spreadsheet' and name = '"+title+"'",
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
