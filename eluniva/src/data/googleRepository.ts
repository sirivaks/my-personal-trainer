import type {Repository} from './repository';
import {authorizeGoogle,bindNewTestSheet,createTestSheet,findTestSheet,preloadGoogle,TEST_WORKBOOK_TITLE,WRITE_WORKBOOK_TITLE,verifyCreatedSheet,SheetsAccessError,safeId,type GrantSession,type BindingState} from './googleAuth';
import {makeGoogleSheetsStore,sheetsFixtureRows,type SheetsContext} from './googleSheets';
import type {Account} from '../domain/models';
export function openGoogleRepository(clientId:string,requestWrites=false):Repository{
 // Production is not enabled by this flag. A supporting secure browser also has to
 // serialize mutations from overlapping tabs before any Google write can occur.
 const locks=globalThis.isSecureContext ? navigator.locks : undefined;
 const writeEnabled=requestWrites&&!!locks;
 const title=writeEnabled?WRITE_WORKBOOK_TITLE:TEST_WORKBOOK_TITLE;
 const prefix=writeEnabled?'eluniva:owned-synthetic-write-workbook:v1:':'eluniva:owned-synthetic-workbook:v1:';
 const creationMarker=(id:string)=>prefix+'create-pending:'+id;
 const pinnedBinding=(id:string)=>prefix+'binding:'+id;
 const listeners=new Set<(a:Account|null)=>void>();
 let pending:AbortController|undefined, session:GrantSession|undefined, context:SheetsContext|null=null;
 let admittedBinding:BindingState|undefined;
 let timer:number|undefined, creationState:'ready'|'working'|'uncertain'='ready';
 const store=makeGoogleSheetsStore({getContext:()=>context,writeEnabled});
 const emit=(a:Account|null)=>listeners.forEach(fn=>fn(a));
 function disconnect(){
  pending?.abort();pending=undefined;session=undefined;context=null;admittedBinding=undefined;
  if(timer!==undefined)window.clearTimeout(timer);timer=undefined;emit(null);
 }
 const remembered=(id:string)=>{
  const value=localStorage.getItem(prefix+id);return safeId(value)?value:null;
 };
 async function discover(grant:GrantSession){
  const found=await findTestSheet(grant,title);
  const known=remembered(grant.account.id);
  if(known&&known!==found)throw new Error('The existing private test workbook could not be verified. Reconnect after checking the synthetic test file in Google Drive.');
  return found;
 }
 async function activate(grant:GrantSession,id:string):Promise<Account>{
  const binding=await verifyCreatedSheet(grant,id,title,localStorage.getItem(pinnedBinding(grant.account.id))===id);
  if(grant.controller.signal.aborted||pending!==grant.controller)throw new Error('Google session changed.');
  const selected={accessToken:grant.accessToken,subject:grant.account.id,sheetId:id,expiresAt:grant.expiresAt,signal:grant.controller.signal};
  context=selected;
  try{await store.read(grant.account.id);}catch(e){if(context===selected)context=null;throw e;}
  if(grant.controller.signal.aborted||pending!==grant.controller)throw new Error('Google session changed.');
  grant.sheetId=id;admittedBinding=binding;localStorage.setItem(prefix+grant.account.id,id);
  if(binding==='bound')localStorage.setItem(pinnedBinding(grant.account.id),id);
  localStorage.removeItem(creationMarker(grant.account.id));
  return grant.account;
 }
 async function access<T>(account:string,run:()=>Promise<T>):Promise<T>{
  const s=session,selected=context;
  try{
   if(!s||selected?.subject!==account||!s.sheetId)throw new Error('Google session changed.');
   await verifyCreatedSheet(s,s.sheetId,title,admittedBinding==='bound');
   if(s!==session||s.controller.signal.aborted)throw new Error('Google session changed.');
   const data=await run();
   if(s!==session||selected!==context||s.controller.signal.aborted)throw new Error('Google session changed.');
   return data;
  }catch(e){
   // Failure to prove privacy or maintain a fresh session always clears visible data.
   if(s&&s===session&&selected===context){disconnect();}
   throw e;
  }
 }
 async function lockedWrite<T>(account:string,run:()=>Promise<T>):Promise<T>{
  if(!writeEnabled||!locks)throw new Error('This Google Sheets connection is read-only.');
  const active=session,selected=context;
  if(!active||!selected||selected.subject!==account||active.sheetId!==selected.sheetId)throw new Error('Google session changed.');
  return locks.request(prefix+selected.sheetId,{signal:active.controller.signal},()=>{
   if(active!==session||selected!==context)throw new Error('Google session changed.');
   return access(account,async()=>{
    if(await discover(active)!==selected.sheetId)throw new Error('The private workbook identity changed. Reconnect before retrying.');
    if(active!==session||selected!==context)throw new Error('Google session changed.');
    return run();
   });
  });
 }
 return {
  mode:'sheets', readOnly:!writeEnabled,
  prepareSheets:()=>preloadGoogle(),
  account:async()=>context&&session?session.account:null,
  authorizeSheets:async()=>{
   disconnect();creationState='ready';
   const controller=new AbortController();pending=controller;
   try{
    const grant=await authorizeGoogle(clientId,controller);
    if(pending!==controller||controller.signal.aborted)throw new Error('Google session changed.');
    session=grant;timer=window.setTimeout(()=>{if(session===grant)disconnect();},Math.max(0,grant.expiresAt-Date.now()));
    const previous=await discover(grant);
    if(!previous)return null;
    return await activate(grant,previous);
   }catch(e){if(pending===controller)disconnect();throw e;}
  },
  createSheets:async()=>{
   const grant=session;
   if(!grant||context||creationState!=='ready')throw new Error('No workbook is ready to create. Check Google Drive before reconnecting.');
   creationState='working';
   try{
    const create=async()=>{
     if(grant!==session||grant.controller.signal.aborted)throw new Error('Google session changed.');
     const previous=await discover(grant);
     if(previous)return previous;
     const marker=creationMarker(grant.account.id);
     if(localStorage.getItem(marker))throw new Error('Earlier workbook creation could not be confirmed. Check Google Drive before creating another sheet.');
     // If Google commits but a response is lost, rediscovery must find the one
     // owner-only candidate or fail closed. Never resend create automatically.
     localStorage.setItem(marker,'pending');
     const id=await createTestSheet(grant,sheetsFixtureRows(grant.account.id),title);
     await bindNewTestSheet(grant,id,title);
     localStorage.setItem(pinnedBinding(grant.account.id),id);
     if(await discover(grant)!==id)throw new Error('The private workbook identity changed; do not create another file.');
     return id;
    };
    const id=locks?await locks.request(prefix+'create:'+grant.account.id,{signal:grant.controller.signal},create):await create();
    if(grant!==session||grant.controller.signal.aborted)throw new Error('Google session changed.');
    return await activate(grant,id);
   }catch(e){creationState='uncertain';if(grant===session)disconnect();if(e instanceof SheetsAccessError&&e.status===403)throw new Error('Google did not allow workbook creation. Check project APIs and consent.');throw new Error('Workbook creation or verification could not be confirmed. Check Google Drive before creating another sheet.');}
  },
  signIn:async()=>{throw new Error('Use Google authorization');},
  signOut:async()=>{disconnect();},
  onSessionChange(listener){listeners.add(listener);return ()=>listeners.delete(listener);},
  read:account=>access(account,()=>store.read(account)),
  activateProgramme:writeEnabled ? account=>lockedWrite(account,()=>store.activateProgramme(account)) : undefined,
  exportRecords:account=>access(account,()=>store.exportSnapshot(account)),
  save:async(account,kind,row)=>lockedWrite(account,()=>store.save(account,kind,row)),
  remove:async(account,kind,id)=>lockedWrite(account,()=>store.remove(account,kind,id))
 };
}
