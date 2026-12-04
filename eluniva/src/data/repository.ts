import type {LegacyWorkout} from './legacyPersonalJournal';
import type {PersonalPlanLink,PersonalJournalLink} from './personalPlanRepository';
import type {NativeLinkedPlans} from './macPlanLinkSources';
import {openMacPlanLinkRepository,type MacPlanLink} from './macPlanLinkRepository';
import {openLiveSyntheticPlanRepository} from './liveSyntheticPlanRepository';
import {openGoogleRepository} from './googleRepository';
import type {MealRotationPlan} from './localMealRotation';
import {allowedGooglePilotOrigin,allowedSheetsPlanRehearsal,allowedLiveSyntheticPlanOrigin} from './googlePilotOrigin';
import {confirmImportedProgramme, localImportedProgrammeKey, readImportedProgramme, withImportedProgrammeDays, type ImportedProgrammeActivation} from './importedProgrammeLocal';
import {projectProgrammeImport} from '../domain/programmeImport';
import {createClient} from '@supabase/supabase-js';
import {demoDays,empty,DEMO_ACCOUNTS,EMPTY_PREVIEW_ACCOUNT,type Account,type Day,type WorkoutLog,type MealLog,type StepLog,type CustomWorkout,type ScheduledWorkout,type Snapshot} from '../domain/models';
import type {RecordStore, SessionAccess} from '../domain/ports';
import {datedProgramme,readProgrammeActivation,syntheticActivation,withProgrammeDays,type ProgrammeActivation} from '../domain/programmes';
type Entity = WorkoutLog | MealLog | StepLog | CustomWorkout;
export type RepositorySnapshot = Snapshot & {programme?: ProgrammeActivation; importedProgramme?: ImportedProgrammeActivation; nutritionPlan?: MealRotationPlan; nativeLinkedPlans?: NativeLinkedPlans; legacyWorkouts?:readonly LegacyWorkout[]; personalJournal?:{writable:boolean;archive:boolean;issue?:string}};
export interface Repository extends RecordStore, SessionAccess {
 read(account:string):Promise<RepositorySnapshot>;
 activateProgramme?:(account:string)=>Promise<RepositorySnapshot>;
 activateImportedProgramme?:(account:string,source:string,startDate:string)=>Promise<RepositorySnapshot>;
 saveNutritionPlan?:(account:string,previous:MealRotationPlan|null,next:MealRotationPlan)=>Promise<RepositorySnapshot>;
 planRehearsal?:true;
 macPlanLink?:MacPlanLink;
 personalPlanLink?:PersonalPlanLink;
 personalJournalLink?:PersonalJournalLink;
 liveSyntheticPlanQa?:true;
 mode:'local'|'supabase'|'sheets';
 readOnly?:boolean;
 prepareSheets?:()=>Promise<void>;
 authorizeSheets?:()=>Promise<Account|null>;
 createSheets?:()=>Promise<Account>;
 exportRecords?:(account:string)=>Promise<unknown>;
 signIn(emailOrId:string,password:string):Promise<Account>;
}
const sessionKey='eluniva:synthetic:active:v1';
const programmeKey=(id:string)=>'eluniva:synthetic:programme:v1:'+id;
const dataKey=(id:string)=>'eluniva:synthetic:data:v1:'+id;
const replace=(rows:Entity[],row:Entity)=>rows.some(r=>r.id===row.id)?rows.map(r=>r.id===row.id?row:r):[...rows,row];
export function makeLocal(storage:Pick<Storage,'getItem'|'setItem'|'removeItem'>):Repository {
 const localAccounts=[EMPTY_PREVIEW_ACCOUNT,...DEMO_ACCOUNTS];
 const signed=()=>localAccounts.find(a=>a.id===storage.getItem(sessionKey))??null;
 const owned=(id:string)=>{if(signed()?.id!==id)throw new Error('Session changed');};
 const getBase=(id:string):Snapshot=>{owned(id);const raw=storage.getItem(dataKey(id));return {...empty,days:id===EMPTY_PREVIEW_ACCOUNT.id?[]:demoDays(id),...(raw?JSON.parse(raw):{})};};
 const get=(id:string):RepositorySnapshot=>{
  const base=getBase(id);
  const raw=storage.getItem(programmeKey(id));
  const importedRaw=storage.getItem(localImportedProgrammeKey(id));
  // Keep malformed activations isolated from existing journal records. Import writes fail closed.
  let programme:ProgrammeActivation|undefined, importedProgramme:ImportedProgrammeActivation|undefined;
  try{if(raw!==null)programme=readProgrammeActivation(JSON.parse(raw));}catch{/* Keep existing journal usable. */}
  try{if(importedRaw!==null)importedProgramme=readImportedProgramme(importedRaw,id);}catch{/* Keep existing journal usable. */}
  return {...base,days:withImportedProgrammeDays(withProgrammeDays(base.days,programme),importedProgramme),programme,importedProgramme};
 };
 const mutate=async <T>(id:string,action:()=>T,requireLock=false):Promise<T>=>{
  owned(id);
  const locking=typeof navigator==='undefined'?undefined:navigator.locks;
  if(!locking){
   if(requireLock||storage.getItem(localImportedProgrammeKey(id))!==null)
    throw new Error('A verified single-writer lock is unavailable on this browser.');
   return action();
  }
  return locking.request('eluniva:synthetic:local-mutation:v1:'+id,()=>{owned(id);return action();});
 };
 const safetyDates=(id:string):string[]=>{
  const storageKey='eluniva:synthetic:safety:v1:'+id;
  const read=(from:Pick<Storage,'getItem'>)=>{
   const raw=from.getItem(storageKey);if(raw===null)return [];
   const list:unknown=JSON.parse(raw);
   if(!Array.isArray(list)||list.some(day=>typeof day!=='string'||!/^20\d\d-\d\d-\d\d$/.test(day)))throw new Error('Safety dates could not be verified.');
   return list as string[];
  };
  return [...read(storage),...(typeof sessionStorage!=='undefined'?read(sessionStorage):[])];
 };
 const pendingWorkoutDate=(id:string):string[]=>{
  const raw=storage.getItem('eluniva:synthetic:workout-draft:v1:'+id);if(raw===null)return [];
  const draft:unknown=JSON.parse(raw);
  const date=(draft as {anchor?:{date?:unknown}}|null)?.anchor?.date;
  if(typeof date!=='string'||!/^20\d\d-\d\d-\d\d$/.test(date))throw new Error('An unfinished workout could not be verified.');
  return [date];
 };
 return {
  mode:'local',
  account:async()=>signed(),
  signIn:async(id)=>{const a=localAccounts.find(a=>a.id===id);if(!a)throw new Error('Unknown synthetic account');storage.setItem(sessionKey,id);return a;},
  signOut:async()=>{storage.removeItem(sessionKey);},
  onSessionChange(listener){const cb=(e:StorageEvent)=>{if(e.key===sessionKey)listener(signed());};window.addEventListener('storage',cb);return ()=>window.removeEventListener('storage',cb);},
  read:async id=>get(id),
  activateProgramme:async id=>mutate(id,()=>{
   const before=get(id);
   if(before.programme)return before;
   if(storage.getItem(programmeKey(id))!==null)throw new Error('Existing programme could not be verified');
   const occupied=new Set([...before.days,...before.workouts,...before.scheduled].map(row=>row.date));
   if(datedProgramme(syntheticActivation).some(day=>occupied.has(day.date)))throw new Error('Programme dates already have workout records');
   storage.setItem(programmeKey(id),JSON.stringify(syntheticActivation));
   return get(id);
  }),
  activateImportedProgramme:async(id,source,startDate)=>mutate(id,()=>{
   confirmImportedProgramme(storage,id,source,startDate,()=>{
    const before=get(id);
    if(storage.getItem(programmeKey(id))!==null&&!before.programme)throw new Error('Existing programme could not be verified.');
    return new Set([...before.days,...before.workouts,...before.scheduled].map(row=>row.date).concat(safetyDates(id),pendingWorkoutDate(id)));
   });
   const result=get(id);if(!result.importedProgramme)throw new Error('Programme activation could not be verified. Reload and check before retrying.');
   return result;
  },true),
  save:async(id,kind,row)=>mutate(id,()=>{const before=getBase(id);if(kind==='scheduled'){
   const r=row as ScheduledWorkout,snapshot=get(id),activated=snapshot.importedProgramme;
   if(r.date<='2026-12-07'||!snapshot.days.some(d=>d.date===r.date)||before.workouts.some(w=>w.date===r.date)||before.scheduled.some(w=>w.date===r.date&&w.id!==r.id)||
       (activated&&projectProgrammeImport(activated.programme,activated.startDate).some(day=>day.date===r.date)))throw new Error('Date no longer eligible');
   }storage.setItem(dataKey(id),JSON.stringify({...before,[kind]:replace(before[kind],row)}));}),
  remove:async(id,kind,row)=>mutate(id,()=>{const before=getBase(id);storage.setItem(dataKey(id),JSON.stringify({...before,[kind]:before[kind].filter(r=>r.id!==row)}));}),
 };
}
type BackendRow=Record<string,unknown>;
const accountFrom=(u:{id:string;email?:string})=>({id:u.id,name:u.email?.split('@')[0]??'Member'});
const table={workouts:'workout_logs',meals:'meal_logs',steps:'steps_logs',custom:'workout_templates',scheduled:'scheduled_workouts'} as const;
const str=(v:unknown)=>typeof v==='string'?v:'';
const num=(v:unknown)=>typeof v==='number'?v:null;
const obj=(v:unknown):BackendRow=>typeof v==='object'&&v!==null?v as BackendRow:{};
function makeSupabase(url:string,key:string):Repository {
 const client=createClient(url,key,{auth:{autoRefreshToken:true,persistSession:true,detectSessionInUrl:false,storageKey:'eluniva-isolated-local-auth-v1'}});
 const getAccount=async()=>{const {data,error}=await client.auth.getUser();if(error&&error.name!=='AuthSessionMissingError')throw error;return data.user?accountFrom(data.user):null;};
 const assertAccount=async(id:string)=>{if((await getAccount())?.id!==id)throw new Error('Session changed');};
 const readRows=async(name:string,owner:string)=>{const {data,error}=await client.from(name).select().eq('owner_id',owner);if(error)throw error;return (data??[]) as BackendRow[];};
 return {
  mode:'supabase',account:getAccount,
  signIn:async(email,password)=>{const {data,error}=await client.auth.signInWithPassword({email,password});if(error||!data.user)throw new Error('Unable to sign in');return accountFrom(data.user);},
  signOut:async()=>{const {error}=await client.auth.signOut({scope:'local'});if(error)throw error;},
  onSessionChange(listener){const {data}=client.auth.onAuthStateChange((event,session)=>{if(event==='SIGNED_IN'||event==='SIGNED_OUT')listener(session?accountFrom(session.user):null);});return ()=>data.subscription.unsubscribe();},
  read:async(id)=>{
   await assertAccount(id);
   const [plans,w,m,s,c,copies]=await Promise.all(['weekly_plans',table.workouts,table.meals,table.steps,table.custom,table.scheduled].map(t=>readRows(t,id)));
   return {
    days:plans.filter(p=>p.status==='active').flatMap(p=>Array.isArray(p.days)?p.days.map((item:unknown):Day=>{const d=obj(item);return {date:str(d.date??d.local_date),workout:str(d.workout)||null,meal:str(d.meal)||null};}):[]),
    workouts:w.map(r=>({id:str(r.id),date:str(r.local_date),name:str(r.workout_name),outcome:r.outcome as WorkoutLog['outcome'],loadKg:num(r.load_kg),exercises:Array.isArray(r.exercises)?r.exercises as WorkoutLog['exercises']:[]})),
    meals:m.map(r=>({id:str(r.id),date:str(r.local_date),name:str(r.meal_name),portion:str(r.portion)||null,calories:num(r.calories),protein:num(r.protein_g),carbs:num(r.carbs_g),fat:num(r.fat_g),fibre:num(r.fibre_g)})),
    steps:s.map(r=>({id:str(r.id),date:str(r.local_date),steps:num(r.steps)??0})),
    scheduled:copies.map(r=>({id:str(r.id),name:str(r.name),templateId:str(r.template_id),date:str(r.local_date),exercises:Array.isArray(r.exercises)?r.exercises.filter((e):e is string=>typeof e==='string'):[]})),
    custom:c.map(r=>({id:str(r.id),name:str(r.name),exercises:Array.isArray(r.exercises)?r.exercises.filter((e):e is string=>typeof e==='string'):[]})),
   };
  },
  save:async(id,kind,row)=>{
   await assertAccount(id);
   let fields:BackendRow;
   switch(kind){
   case 'workouts':{const r=row as WorkoutLog;fields={local_date:r.date,workout_name:r.name,outcome:r.outcome,load_kg:r.loadKg,exercises:r.exercises??[]};break;}
   case 'meals':{const r=row as MealLog;if(r.mealSlot!==undefined||r.nutrientDetails!==undefined)throw new Error('Meal categories and nutrient sources are not supported in the local Supabase adapter.');fields={local_date:r.date,meal_name:r.name,portion:r.portion,calories:r.calories,protein_g:r.protein,carbs_g:r.carbs,fat_g:r.fat,fibre_g:r.fibre};break;}
   case 'steps':{const r=row as StepLog;fields={local_date:r.date,steps:r.steps};break;}
   case 'scheduled':{const r=row as ScheduledWorkout;const {error}=await client.from(table.scheduled).upsert({owner_id:id,id:r.id,template_id:r.templateId,local_date:r.date,name:r.name,exercises:r.exercises},{onConflict:'id',ignoreDuplicates:true});if(error)throw error;return;}
   case 'custom':{const r=row as CustomWorkout;fields={name:r.name,exercises:r.exercises};break;}
   }
   const db=client.from(table[kind]);
   const read=kind==='steps'?db.select('id').eq('owner_id',id).eq('local_date',(row as StepLog).date):db.select('id').eq('owner_id',id).eq('id',row.id);
   const {data:present,error:readError}=await read.maybeSingle();
   if(readError)throw readError;
   if(present){
    const mutable={...fields};delete mutable.local_date;
    const {error}=await db.update(mutable).eq('owner_id',id).eq('id',present.id).select('id').single();
    if(error)throw error;
    return;
   }
   const {error}=await db.upsert({owner_id:id,id:row.id,...fields},{onConflict:'id',ignoreDuplicates:true});
   if(error)throw error;
  },
  remove:async(id,kind,row)=>{await assertAccount(id);const {error}=await client.from(table[kind]).delete().eq('id',row).eq('owner_id',id);if(error)throw error;},
 };
}
export function openRepository():Repository {
 const mode=import.meta.env.VITE_ELUNIVA_BACKEND?.trim();
 if(import.meta.env.VITE_ELUNIVA_MAC_PLAN_LINK_QA==='true'){
  const id=import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim(),key=import.meta.env.VITE_ELUNIVA_PICKER_BROWSER_KEY?.trim();
  if(mode!=='google-sheets'||!id||!key||import.meta.env.VITE_ELUNIVA_SYNTHETIC_WRITES==='true'||
    import.meta.env.VITE_ELUNIVA_PLAN_REHEARSAL==='true'||import.meta.env.VITE_ELUNIVA_LIVE_SYNTHETIC_PLAN_QA==='true')
   throw new Error('Mac plan linking test is not configured.');
  return openMacPlanLinkRepository(id,key);
 }
 if(import.meta.env.VITE_ELUNIVA_LIVE_SYNTHETIC_PLAN_QA==='true'){
  const id=import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim();
  if(mode!=='google-sheets'||!id||!allowedLiveSyntheticPlanOrigin(window.location.origin,id,import.meta.env.DEV)||
     import.meta.env.VITE_ELUNIVA_SYNTHETIC_WRITES==='true'||import.meta.env.VITE_ELUNIVA_PLAN_REHEARSAL==='true')
    throw new Error('The live fictional plan QA session is not configured.');
  return openLiveSyntheticPlanRepository(id);
 }
 if(mode==='google-sheets'){
  const id=import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim();
  if(!id||!allowedGooglePilotOrigin(window.location.origin,id,import.meta.env.DEV))throw new Error('Google synthetic QA is only enabled on its verified local origin.');
  const rehearsal=import.meta.env.VITE_ELUNIVA_PLAN_REHEARSAL==='true';
  if(rehearsal&&(!allowedSheetsPlanRehearsal(window.location.origin,id,import.meta.env.DEV)||import.meta.env.VITE_ELUNIVA_SYNTHETIC_WRITES!=='true'))throw new Error('The planning fixture requires its dedicated simulation.');
  return openGoogleRepository(id,import.meta.env.VITE_ELUNIVA_SYNTHETIC_WRITES==='true',rehearsal);
 }
 if(mode&&mode!=='supabase'&&mode!=='local')throw new Error('Unknown backend selection.');
 if(mode==='local')return makeLocal(window.localStorage);
 const url=import.meta.env.VITE_SUPABASE_URL?.trim(),key=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
 if(!url&&!key)return makeLocal(window.localStorage);
 if(!url||!key||!key.startsWith('sb_publishable_'))throw new Error('Set a loopback Supabase URL and publishable key');
 const endpoint=new URL(url);
 if(endpoint.protocol!=='http:'||!['localhost','127.0.0.1','[::1]'].includes(endpoint.hostname))throw new Error('Only local Supabase is enabled before privacy approval');
 return makeSupabase(endpoint.origin,key);
}
