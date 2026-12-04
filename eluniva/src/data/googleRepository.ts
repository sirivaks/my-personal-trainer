import type {Repository,RepositorySnapshot} from './repository';
import {allowedSheetsPlanRehearsal} from './googlePilotOrigin';
import {withImportedProgrammeDays,type ImportedProgrammeActivation} from './importedProgrammeLocal';
import {parseProgrammeImport} from '../domain/programmeImport';
import {isPlanScope, REHEARSAL_TOKEN, PLAN_ID, type PlanKind, type PlanRows} from './sheetsPlanRehearsal';
import {sameSheetsRow,SHEETS_HEADER,type SheetsSnapshot} from './sheetsCodec';
import {authorizeGoogle,bindNewTestSheet,createTestSheet,findTestSheet,preloadGoogle,REHEARSAL_WORKBOOK_TITLE,TEST_WORKBOOK_TITLE,WRITE_WORKBOOK_TITLE,verifyCreatedSheet,SheetsAccessError,safeId,type GrantSession,type BindingState} from './googleAuth';
import {makeGoogleSheetsStore,sheetsFixtureRows,type SheetsContext} from './googleSheets';
import type {Account} from '../domain/models';
export function openGoogleRepository(clientId:string,requestWrites=false,requestPlanRehearsal=false):Repository{
 // Production is not enabled by this flag. A supporting secure browser also has to
 // serialize mutations from overlapping tabs before any Google write can occur.
 const locks=globalThis.isSecureContext ? navigator.locks : undefined;
 const writeEnabled=requestWrites&&!!locks;
 const planRehearsal=requestPlanRehearsal&&writeEnabled&&allowedSheetsPlanRehearsal(window.location.origin,clientId,import.meta.env.DEV);
 const title=planRehearsal?REHEARSAL_WORKBOOK_TITLE:writeEnabled?WRITE_WORKBOOK_TITLE:TEST_WORKBOOK_TITLE;
 const prefix=planRehearsal?'eluniva:fixture-sheet:v1:':writeEnabled?'eluniva:owned-synthetic-write-workbook:v1:':'eluniva:owned-synthetic-workbook:v1:';
 const creationMarker=(id:string)=>prefix+'create-pending:'+id;
 const pinnedBinding=(id:string)=>prefix+'binding:'+id;
 const listeners=new Set<(a:Account|null)=>void>();
 let pending:AbortController|undefined, session:GrantSession|undefined, context:SheetsContext|null=null;
 let admittedBinding:BindingState|undefined;
 let timer:number|undefined, creationState:'ready'|'working'|'uncertain'='ready';
 const store=makeGoogleSheetsStore({getContext:()=>context,writeEnabled,
  ...(planRehearsal?{planRehearsalFetch:globalThis.fetch.bind(globalThis)}:{})});
 function toSnapshot({rehearsalPlans,...base}:SheetsSnapshot):RepositorySnapshot{
  if(!planRehearsal||!rehearsalPlans)return base;
  const loaded=rehearsalPlans.importedProgramme;
  const importedProgramme:ImportedProgrammeActivation|undefined=loaded?{
    schemaVersion:1,environment:'synthetic-sheets-rehearsal',accountId:loaded.owner,...loaded.plan
  }:undefined;
  return {...base,days:withImportedProgrammeDays(base.days,importedProgramme),
    importedProgramme,nutritionPlan:rehearsalPlans.nutritionPlan?.plan};
 }
 async function savePlan<K extends PlanKind>(account:string,kind:K,plan:PlanRows[K]['plan'],check?:((prior:SheetsSnapshot)=>boolean)):Promise<RepositorySnapshot>{
  const selected=context;
  if(!planRehearsal||!selected||selected.subject!==account||!isPlanScope(selected))throw new Error('The fixture workbook could not be verified.');
  return lockedWrite(account,async()=>{
   if(check&&!check(await store.read(account)))throw new Error('The plan changed in another browser. Reconnect before retrying.');
   const envelope={id:PLAN_ID[kind],version:1,environment:'synthetic-sheets-rehearsal',owner:account,workbook:selected.sheetId,plan} as PlanRows[K];
   await store.saveRehearsalPlan(account,kind,envelope);
   return toSnapshot(await store.read(account));
  });
 }
 const emit=(a:Account|null)=>listeners.forEach(fn=>fn(a));
 function disconnect(){
  pending?.abort();pending=undefined;session=undefined;context=null;admittedBinding=undefined;
  if(timer!==undefined)window.clearTimeout(timer);
  timer=undefined;
  window.removeEventListener('pageshow',expireGrantIfStale);
  document.removeEventListener('visibilitychange',expireGrantIfStale);
  emit(null);
 }
 // Backgrounded pages and the back-forward cache can suspend timers. Recheck
 // the wall clock on resume without acquiring a token or retaining a snapshot.
 function expireGrantIfStale(){
  if(session&&Date.now()>=session.expiresAt)disconnect();
 }
 const remembered=(id:string)=>{
  const value=localStorage.getItem(prefix+id);return safeId(value)?value:null;
 };
 async function discover(grant:GrantSession){
  const found=await findTestSheet(grant,title);
  if(planRehearsal&&found&&!isPlanScope({subject:grant.account.id,sheetId:found}))throw new Error('The fixture workbook could not be verified.');
  const known=remembered(grant.account.id);
  if(known&&known!==found)throw new Error('The existing private test workbook could not be verified. Reconnect after checking the synthetic test file in Google Drive.');
  return found;
 }
 async function activate(grant:GrantSession,id:string):Promise<Account>{
  const binding=await verifyCreatedSheet(grant,id,title,planRehearsal||localStorage.getItem(pinnedBinding(grant.account.id))===id);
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
  prepareSheets:()=>preloadGoogle(planRehearsal),
  account:async()=>{expireGrantIfStale();return context&&session?session.account:null;},
  authorizeSheets:async()=>{
   disconnect();creationState='ready';
   const controller=new AbortController();pending=controller;
   try{
    const grant=await authorizeGoogle(clientId,controller,planRehearsal);
    if(pending!==controller||controller.signal.aborted)throw new Error('Google session changed.');
    if(planRehearsal&&(grant.accessToken!==REHEARSAL_TOKEN||!isPlanScope({subject:grant.account.id,sheetId:'fixture-pending'})))throw new Error('The fixture account could not be verified.');
    session=grant;timer=window.setTimeout(()=>{if(session===grant)disconnect();},Math.max(0,grant.expiresAt-Date.now()));
    window.addEventListener('pageshow',expireGrantIfStale);
    document.addEventListener('visibilitychange',expireGrantIfStale);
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
     const id=await createTestSheet(grant,planRehearsal?[[...SHEETS_HEADER]]:sheetsFixtureRows(grant.account.id),title);
     if(planRehearsal&&!isPlanScope({subject:grant.account.id,sheetId:id}))throw new Error('The fixture workbook could not be verified.');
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
  read:account=>access(account,async()=>toSnapshot(await store.read(account))),
  ...(planRehearsal?{
   planRehearsal:true as const,
   activateImportedProgramme:(account:string,source:string,startDate:string)=>
      savePlan(account,'importedProgramme',{programme:parseProgrammeImport(source),startDate}),
   saveNutritionPlan:(account:string,previous:RepositorySnapshot['nutritionPlan']|null,plan:NonNullable<RepositorySnapshot['nutritionPlan']>)=>
      savePlan(account,'nutritionPlan',plan,next=>sameSheetsRow(next.rehearsalPlans?.nutritionPlan?.plan??null,previous??null)),
  }:{}),
  activateProgramme:writeEnabled&&!planRehearsal ? account=>lockedWrite(account,()=>store.activateProgramme(account)) : undefined,
  exportRecords:account=>access(account,()=>store.exportSnapshot(account)),
  save:async(account,kind,row)=>lockedWrite(account,()=>store.save(account,kind,row)),
  remove:async(account,kind,id)=>lockedWrite(account,()=>store.remove(account,kind,id))
 };
}
