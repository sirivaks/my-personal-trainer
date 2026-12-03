import type {Repository} from './repository';
import {authorizeGoogle,createTestSheet,preloadGoogle,verifyCreatedSheet,SheetsAccessError,safeId,type GrantSession} from './googleAuth';
import {makeGoogleSheetsStore,sheetsFixtureRows,type SheetsContext} from './googleSheets';
import type {Account} from '../domain/models';
const prefix='eluniva:owned-synthetic-workbook:v1:';
export function openGoogleRepository(clientId:string):Repository{
 const listeners=new Set<(a:Account|null)=>void>();
 let pending:AbortController|undefined, session:GrantSession|undefined, context:SheetsContext|null=null;
 let timer:number|undefined, creationState:'ready'|'working'|'uncertain'='ready';
 const store=makeGoogleSheetsStore({getContext:()=>context,writeEnabled:false});
 const emit=(a:Account|null)=>listeners.forEach(fn=>fn(a));
 function disconnect(){
  pending?.abort();pending=undefined;session=undefined;context=null;
  if(timer!==undefined)window.clearTimeout(timer);timer=undefined;emit(null);
 }
 const remembered=(id:string)=>{
  const value=localStorage.getItem(prefix+id);return safeId(value)?value:null;
 };
 async function activate(grant:GrantSession,id:string):Promise<Account>{
  await verifyCreatedSheet(grant,id);
  if(grant.controller.signal.aborted||pending!==grant.controller)throw new Error('Google session changed.');
  const selected={accessToken:grant.accessToken,subject:grant.account.id,sheetId:id,expiresAt:grant.expiresAt,signal:grant.controller.signal};
  context=selected;
  try{await store.read(grant.account.id);}catch(e){if(context===selected)context=null;throw e;}
  if(grant.controller.signal.aborted||pending!==grant.controller)throw new Error('Google session changed.');
  grant.sheetId=id;localStorage.setItem(prefix+grant.account.id,id);
  return grant.account;
 }
 async function access<T>(account:string,run:()=>Promise<T>):Promise<T>{
  const s=session,selected=context;
  try{
   if(!s||selected?.subject!==account||!s.sheetId)throw new Error('Google session changed.');
   await verifyCreatedSheet(s,s.sheetId);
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
 return {
  mode:'sheets', readOnly:true,
  prepareSheets:()=>preloadGoogle(),
  account:async()=>context&&session?session.account:null,
  authorizeSheets:async()=>{
   disconnect();creationState='ready';
   const controller=new AbortController();pending=controller;
   try{
    const grant=await authorizeGoogle(clientId,controller);
    if(pending!==controller||controller.signal.aborted)throw new Error('Google session changed.');
    session=grant;timer=window.setTimeout(()=>{if(session===grant)disconnect();},Math.max(0,grant.expiresAt-Date.now()));
    const previous=remembered(grant.account.id);
    if(!previous)return null;
    return await activate(grant,previous);
   }catch(e){if(pending===controller)disconnect();throw e;}
  },
  createSheets:async()=>{
   const grant=session;
   if(!grant||context||creationState!=='ready')throw new Error('No workbook is ready to create. Check Google Drive before reconnecting.');
   creationState='working';
   try{
    const id=await createTestSheet(grant,sheetsFixtureRows(grant.account.id));
    if(grant!==session||grant.controller.signal.aborted)throw new Error('Google session changed.');
    // Record only the confirmed synthetic workbook ID. After readback failure, retry re-opening rather than creating duplicates.
    localStorage.setItem(prefix+grant.account.id,id);
    return await activate(grant,id);
   }catch(e){creationState='uncertain';if(grant===session)disconnect();if(e instanceof SheetsAccessError&&e.status===403)throw new Error('Google did not allow workbook creation. Check project APIs and consent.');throw new Error('Workbook creation or verification could not be confirmed. Check Google Drive before creating another sheet.');}
  },
  signIn:async()=>{throw new Error('Use Google authorization');},
  signOut:async()=>{disconnect();},
  onSessionChange(listener){listeners.add(listener);return ()=>listeners.delete(listener);},
  read:account=>access(account,()=>store.read(account)),
  exportRecords:account=>access(account,()=>store.exportSnapshot(account)),
  save:async()=>{throw new Error('This Google Sheets connection is read-only.');},
  remove:async()=>{throw new Error('This Google Sheets connection is read-only.');}
 };
}
