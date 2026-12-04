import {isNativePlanDate,linkedNativeWorkout,nativePlanDate} from './nativeFitnessSchedule';
import type {Repository,RepositorySnapshot} from './repository';
import {allowedGooglePilotOrigin} from './googlePilotOrigin';
import {authorizeGoogle,preloadGoogle,safeId,type GrantSession} from './googleAuth';
import {pickMacPlanFile} from './macGooglePicker';
import type {LinkIds,SourceKind} from './macPlanLinkSources';
import {makePersonalPlanSources,type PersonalPlanRead} from './personalPlanSources';
import {makePersonalJournal} from './personalJournal';
import {makeLegacyPersonalJournal} from './legacyPersonalJournal';
import type {Collection} from '../domain/ports';
import {empty,type Snapshot,type Account} from '../domain/models';

type LinkState=Readonly<{kind:'empty'|'linked'|'unavailable';reason?:'approval-required'|'files-unavailable'|'files-changed'|'session-ended';message?:string;startDate?:string}>;
export type PersonalPlanPreview=Readonly<{fitness:string;nutrition:string;startDate:string;workout?:string;week?:readonly {date:string;label:string}[];meals?:readonly {name:string;portion?:string}[]}>;
export type PersonalPlanLink={
 previewAllowed:boolean;
 activationApproved:boolean;
 localKey(subject:string,kind:'safety'|'workout-draft'):string;
 status(subject:string):LinkState;
 pick(subject:string,kind:SourceKind):Promise<boolean>;
 preview(subject:string,startDate:string):Promise<PersonalPlanPreview>;
 confirm(subject:string):Promise<RepositorySnapshot>;
 cancel(subject:string):void;
};
export type PersonalJournalLink={
 enabled:boolean;
 choose(subject:string,kind:'current'|'archive'):Promise<RepositorySnapshot|null>;
 create(subject:string):Promise<RepositorySnapshot>;
};
type Versions=Readonly<Record<SourceKind,string>>;
type Saved=Readonly<{schema:1;ids:LinkIds;startDate:string;versions:Versions}>;
const prefix='eluniva:mac:private-plan-links:v1:';
const goodVersion=(v:unknown):v is string=>typeof v==='string'&&/^\d{1,25}$/.test(v);
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const same=(a:Versions,b:Versions)=>a.fitness===b.fitness&&a.nutrition===b.nutrition;
function decode(raw:string):Saved{
 if(raw.length>1024)throw new Error('Saved plan links are unavailable.');
 const v:unknown=JSON.parse(raw);
 if(!object(v)||Object.keys(v).sort().join(',')!=='ids,schema,startDate,versions'||v.schema!==1||!isNativePlanDate(v.startDate)||
  !object(v.ids)||Object.keys(v.ids).sort().join(',')!=='fitness,nutrition'||!safeId(v.ids.fitness)||!safeId(v.ids.nutrition)||v.ids.fitness===v.ids.nutrition||
  !object(v.versions)||Object.keys(v.versions).sort().join(',')!=='fitness,nutrition'||!goodVersion(v.versions.fitness)||!goodVersion(v.versions.nutrition))
  throw new Error('Saved plan links are unavailable.');
 return {schema:1,startDate:v.startDate,ids:{fitness:v.ids.fitness,nutrition:v.ids.nutrition},versions:{fitness:v.versions.fitness,nutrition:v.versions.nutrition}};
}
export function openPersonalPlanRepository(clientId:string,pickerKey:string,ownerEmail:string,activationAllowed:boolean,previewAllowed=activationAllowed):Repository & {authorizeSheets:()=>Promise<Account>;personalPlanLink:PersonalPlanLink}{
 const email=ownerEmail.trim().toLowerCase();
 if(!import.meta.env.DEV||location.origin!=='http://localhost:5173'||!allowedGooglePilotOrigin(location.origin,clientId,true)||
  !isSecureContext||!navigator.locks||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||
  !/^AIza[A-Za-z0-9_-]{20,70}$/.test(pickerKey))throw new Error('Private Mac plan linking is not configured.');
 const activationApproved=activationAllowed===true;
 const previewApproved=activationApproved||previewAllowed===true;
 const source=makePersonalPlanSources(()=>grant);
 const journal=makePersonalJournal(()=>grant,undefined,{allowCreate:activationApproved});
 const legacyJournal=makeLegacyPersonalJournal(()=>grant);
 const listeners=new Set<(account:Account|null)=>void>();
 let controller:AbortController|null=null,grant:GrantSession|null=null,timer:number|undefined,key:string|null=null;
 let selected:Partial<Record<SourceKind,string>>={};
 let busy:GrantSession|null=null;
 let ready:{binding:Saved;plans:PersonalPlanRead;previous:string|null}|null=null;
 const emptyState=():LinkState=>previewApproved?{kind:'empty'}:{kind:'empty',reason:'approval-required'};
 let state:LinkState=emptyState();
 function disconnect(){
  journal.clear();controller?.abort();controller=null;grant=null;key=null;busy=null;ready=null;selected={};state=emptyState();
  if(timer!==undefined)window.clearTimeout(timer);timer=undefined;
  listeners.forEach(callback=>callback(null));
 }
 function current(subject:string){
  if(!grant||grant.account.id!==subject||grant.controller.signal.aborted||Date.now()>=grant.expiresAt||!key)
   throw new Error('Sign in with the approved Google account again.');
  return {g:grant,storageKey:key};
 }
 function access(subject:string){
  if(!previewApproved)throw new Error('Private plan access is not cleared yet.');
  return current(subject);
 }
 function begin(g:GrantSession){if(busy)throw new Error('Wait for the current plan check.');busy=g;}
 function end(g:GrantSession){if(busy===g)busy=null;}
 const snapshot=(p:PersonalPlanRead):RepositorySnapshot=>({...empty,nativeLinkedPlans:{fitness:p.fitness,nutrition:p.nutrition}});
 const journalKey=(storageKey:string,kind:'current'|'archive')=>storageKey+':journal:'+kind;
 function journalId(storageKey:string,kind:'current'|'archive'){
  const id=localStorage.getItem(journalKey(storageKey,kind));
  if(id!==null&&!safeId(id))throw new Error('Your saved journal connection could not be verified. Choose it again.');
  return id;
 }
 async function readJournal(subject:string):Promise<RepositorySnapshot>{
  const {g,storageKey}=current(subject);
  if(!activationApproved)return {...empty,personalJournal:{writable:false,archive:false}};
  try{
   const id=journalId(storageKey,'current'),archiveId=journalId(storageKey,'archive');
   if(id&&id===archiveId)throw new Error('The same workbook cannot be connected twice.');
   const [modern,old]=await Promise.all([id?journal.read(g,id):null,archiveId?legacyJournal.read(g,archiveId):null]);
   if(current(subject).g!==g||journalId(storageKey,'current')!==id||journalId(storageKey,'archive')!==archiveId)
    throw new Error('Your journal connection changed. Sign in again.');
   const claimedSteps=new Set(modern?.steps.map(item=>item.date));
   return {...empty,...modern,days:[],meals:[...modern?.meals??[],...old?.meals??[]],
    steps:[...modern?.steps??[],...(old?.steps??[]).filter(item=>!claimedSteps.has(item.date))],
    legacyWorkouts:old?.legacyWorkouts,personalJournal:{writable:!!id,archive:!!archiveId}};
  }catch{
   if(current(subject).g!==g)throw new Error('Sign in again to recover your private journal.');
   journal.clear();
   return {...empty,personalJournal:{writable:false,archive:false,issue:'Your journal couldn’t be verified. Retry or reconnect the private workbook.'}};
  }
 }
 const merge=(plans:RepositorySnapshot,j:RepositorySnapshot):RepositorySnapshot=>({...plans,...j,nativeLinkedPlans:plans.nativeLinkedPlans});
 async function load(subject:string):Promise<RepositorySnapshot>{
  const {g}=current(subject);
  const [plans,records]=await Promise.all([loadPlans(subject),readJournal(subject)]);
  if(current(subject).g!==g)throw new Error('Sign in again to recover your records.');
  return merge(plans,records);
 }
 const requireJournal=(subject:string)=>{
  if(!activationApproved)throw new Error('Private journal access is not cleared yet.');
  return current(subject);
 };
 async function connectJournal(subject:string,kind:'current'|'archive',create=false){
  const {g,storageKey}=requireJournal(subject);
  begin(g);
  try{
   const k=journalKey(storageKey,kind),before=journalId(storageKey,kind);
   if(create&&before)throw new Error('A private journal is already connected. Choose it again instead of creating another.');
   return await navigator.locks.request(k,{signal:g.controller.signal},async()=>{
    if(current(subject).g!==g||journalId(storageKey,kind)!==before)throw new Error('The journal connection changed. Try again.');
    const id=create?await journal.create(g):await pickMacPlanFile('journal',clientId.split('-')[0],pickerKey,g.accessToken,g.controller.signal,'private');
    if(id===null)return null;
    if(!safeId(id)||id===journalId(storageKey,kind==='current'?'archive':'current'))throw new Error('Choose a different private journal workbook.');
    if(kind==='current')await journal.read(g,id);else await legacyJournal.read(g,id);
    if(current(subject).g!==g||journalId(storageKey,kind)!==before)throw new Error('The journal connection changed. Try again.');
    try{localStorage.setItem(k,id);}catch{throw new Error('Could not remember this journal. Allow local storage and try again.');}
    return await load(subject);
   });
  }finally{end(g);}
 }
 const personalJournalLink:PersonalJournalLink={
  enabled:activationApproved,
  choose:(subject,kind)=>connectJournal(subject,kind),
  async create(subject){
   const result=await connectJournal(subject,'current',true);
   if(!result)throw new Error('Your new private journal could not be verified.');
   return result;
  },
 };
 function writer(subject:string,kind:Collection,id:string){
  const {g,storageKey}=requireJournal(subject);
  if(kind==='scheduled'||id.startsWith('legacy-'))throw new Error('This entry is read-only.');
  const file=journalId(storageKey,'current');
  if(!file)throw new Error('Connect your private journal first. No changes were saved.');
  return {g,file,kind};
 }
 async function loadPlans(subject:string):Promise<RepositorySnapshot>{
  const {g,storageKey}=current(subject);
  if(!activationApproved){state=emptyState();return {...empty};}
  try{
   const raw=localStorage.getItem(storageKey);
   if(raw===null){state=emptyState();return {...empty};}
   const saved=decode(raw);
   const plans=await source.contents(g,saved.ids,saved.startDate);
   if(current(subject).g!==g||localStorage.getItem(storageKey)!==raw)throw new Error('Plan selection changed.');
   if(!same(saved.versions,plans.versions)){state={kind:'unavailable',reason:'files-changed',startDate:saved.startDate,message:'A linked file has changed. Review both files before you activate the updated plans.'};return {...empty};}
   state={kind:'linked',startDate:saved.startDate};return snapshot(plans);
  }catch(error){
   if(current(subject).g!==g)throw new Error('Sign in with the approved Google account again.');
   const safe=error instanceof Error&&/^(Google |A source changed|The (?:Fitness|Nutrition)|Choose the original|Saved plan links)/.test(error.message)?error.message:undefined;
   state={kind:'unavailable',reason:'files-unavailable',message:safe};return {...empty};
  }
 }
 const personalPlanLink:PersonalPlanLink={
  activationApproved,previewAllowed:previewApproved,
  localKey(subject,kind){return current(subject).storageKey+':'+kind+':v1';},
  status(subject){try{current(subject);return state;}catch{return {kind:'unavailable',reason:'session-ended'};}},
  cancel(subject){current(subject);ready=null;selected={};},
  async pick(subject,kind){
   const {g}=access(subject);begin(g);ready=null;
   try{
    const id=await pickMacPlanFile(kind,clientId.split('-')[0],pickerKey,g.accessToken,g.controller.signal,'private');
    if(current(subject).g!==g)throw new Error('Sign in with the approved Google account again.');
    if(id!==null){if(!safeId(id))throw new Error('The selected source could not be verified.');selected[kind]=id;}
    return id!==null;
   }finally{end(g);}
  },
  async preview(subject,startDate){
   const {g,storageKey}=access(subject);begin(g);ready=null;
   try{
    if(!isNativePlanDate(startDate))throw new Error('Choose a valid start date.');
    if(!safeId(selected.fitness)||!safeId(selected.nutrition)||selected.fitness===selected.nutrition)
     throw new Error('Choose both private files first.');
    const ids={fitness:selected.fitness,nutrition:selected.nutrition};
    const previous=activationApproved?localStorage.getItem(storageKey):null;
    const plans=await source.contents(g,ids,startDate);
    if(current(subject).g!==g||(activationApproved&&localStorage.getItem(storageKey)!==previous)||
     !goodVersion(plans.versions.fitness)||!goodVersion(plans.versions.nutrition))throw new Error('Plan access changed. Review again.');
    if(activationApproved)ready={binding:{schema:1,ids,startDate,versions:plans.versions},plans,previous};
    const day=linkedNativeWorkout(plans.fitness,startDate);
    const menuWeekday=new Intl.DateTimeFormat('en-GB',{weekday:'long',timeZone:'UTC'}).format(new Date(startDate+'T12:00Z')) as keyof typeof plans.nutrition.days;
    const menu=plans.nutrition.menus.find(item=>item.id===plans.nutrition.days[menuWeekday]?.menuId);
    const week=plans.fitness.days.map(({label},offset)=>({date:nativePlanDate(startDate,offset),label}));
    const meals=menu?.recipes.map(recipe=>({name:recipe.name,portion:recipe.ingredients.flatMap(item=>item.quantity!==null&&item.unit?[item.quantity+' '+item.unit+' '+item.id.replace(/[_-]+/g,' ')]:[]).join(', ')}));
    return {fitness:plans.fitness.name,nutrition:menuWeekday+'’s planned meals',startDate,workout:day?.label,week,meals};
   }finally{end(g);}
  },
  async confirm(subject){
   if(!activationApproved)throw new Error('Private plan activation is not cleared yet.');
   const {g,storageKey}=access(subject),candidate=ready;
   if(!candidate)throw new Error('Review both plans before activation.');
   begin(g);
   try{
    return await navigator.locks.request(storageKey,{signal:g.controller.signal},async()=>{
     if(current(subject).g!==g||ready!==candidate||localStorage.getItem(storageKey)!==candidate.previous)
      throw new Error('Linked files changed. Review both plans again.');
     const fresh=await source.contents(g,candidate.binding.ids,candidate.binding.startDate);
     if(current(subject).g!==g||ready!==candidate||localStorage.getItem(storageKey)!==candidate.previous||
      !same(candidate.binding.versions,fresh.versions)||JSON.stringify(candidate.plans)!==JSON.stringify(fresh))
      throw new Error('Linked files changed. Review both plans again.');
     try{localStorage.setItem(storageKey,JSON.stringify(candidate.binding));}catch{throw new Error('This browser could not save your file connections. Allow local storage, then review and try again.');}
     ready=null;selected={};state={kind:'linked',startDate:candidate.binding.startDate};return merge(snapshot(fresh),await readJournal(subject));
    });
   }finally{end(g);}
  },
 };
 function expire(){if(grant&&Date.now()>=grant.expiresAt)disconnect();}
 function storageChanged(e:StorageEvent){if(key&&e.storageArea===localStorage&&(e.key===key||e.key===null||e.key.startsWith(key+':journal:')))disconnect();}
 return {
  mode:'sheets',personalPlanLink,personalJournalLink,
  prepareSheets:()=>preloadGoogle(),
  account:async()=>{expire();return grant?.account??null;},
  async authorizeSheets(){
   disconnect();const c=new AbortController();controller=c;
   try{
    const g=await authorizeGoogle(clientId,c,false,true);
    if(c.signal.aborted||controller!==c||g.verifiedEmail!==email||!safeId(g.account.id))
     throw new Error('Sign in with the approved Google account.');
    const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(g.account.id)));
    if(c.signal.aborted||controller!==c||Date.now()>=g.expiresAt)throw new Error('Google sign-in expired. Sign in again.');
    key=prefix+Array.from(digest,n=>n.toString(16).padStart(2,'0')).join('');
    grant=g;timer=window.setTimeout(expire,Math.max(0,g.expiresAt-Date.now()));
    return g.account;
   }catch(e){if(controller===c)disconnect();throw e;}
  },
  read:load,
  signIn:async()=>{throw new Error('Sign in with Google to continue.');},
  signOut:async()=>{disconnect();},
  onSessionChange(listener){
   if(!listeners.size){window.addEventListener('pageshow',expire);document.addEventListener('visibilitychange',expire);window.addEventListener('storage',storageChanged);}
   listeners.add(listener);
   return ()=>{listeners.delete(listener);if(!listeners.size){window.removeEventListener('pageshow',expire);document.removeEventListener('visibilitychange',expire);window.removeEventListener('storage',storageChanged);}};
  },
  async save<K extends Collection>(subject:string,kind:K,row:Snapshot[K][number]){
   const w=writer(subject,kind,row.id);
   if(kind==='scheduled')throw new Error('This entry is read-only.');
   await journal.save(w.g,w.file,w.kind,row as Snapshot[typeof w.kind][number]);
  },
  async remove(subject,kind,id){
   const w=writer(subject,kind,id);
   await journal.remove(w.g,w.file,w.kind,id);
  },
 };
}
