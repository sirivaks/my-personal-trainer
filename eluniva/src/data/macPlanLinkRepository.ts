import type {Repository,RepositorySnapshot} from './repository';
import {allowMacPlanLinkOrigin} from './googlePilotOrigin';
import {authorizeGoogle,preloadGoogle,safeId,type GrantSession} from './googleAuth';
import {pickMacPlanFile} from './macGooglePicker';
import {makeMacLinkSources,type LinkIds,type SourceKind} from './macPlanLinkSources';
import {withImportedProgrammeDays,type ImportedProgrammeActivation} from './importedProgrammeLocal';
import {empty,type Account} from '../domain/models';

export type LinkPreview=Readonly<{fitness:string;nutrition:string;startDate:string}>;
export type LinkStatus=Readonly<{kind:'empty'|'linked'|'unavailable'}>;
export type MacPlanLink={
 status(subject:string):LinkStatus;
 createSynthetic(subject:string):Promise<void>;
 pick(subject:string,kind:SourceKind):Promise<boolean>;
 preview(subject:string):Promise<LinkPreview>;
 confirm(subject:string):Promise<RepositorySnapshot>;
};

export function openMacPlanLinkRepository(clientId:string,key:string):Repository{
 if(!allowMacPlanLinkOrigin(location.origin,clientId,import.meta.env.DEV)||!isSecureContext||
  !/^AIza[A-Za-z0-9_-]{20,70}$/.test(key)||!navigator.locks)throw new Error('Mac plan linking test is not configured.');
 const appId=clientId.split('-')[0];
 const listeners=new Set<(a:Account|null)=>void>();
 const selected:Partial<Record<SourceKind,string>>={};
 const sources=makeMacLinkSources(()=>grant,globalThis.fetch.bind(globalThis));
 let grant:GrantSession|null=null, controller:AbortController|null=null, timer:number|undefined;
 let state:LinkStatus={kind:'empty'};
 let active:RepositorySnapshot|null=null, ready: {ids:LinkIds;plans:Awaited<ReturnType<typeof sources.contents>>}|null=null;
 let selecting=false, resolving=false, writing=false;

 function disconnect(){
  controller?.abort();controller=null;grant=null;active=null;ready=null;state={kind:'empty'};
  delete selected.fitness;delete selected.nutrition;
  if(timer!==undefined)window.clearTimeout(timer);timer=undefined;
  listeners.forEach(fn=>fn(null));
 }
 function current(subject:string){
  if(!grant||grant.account.id!==subject||grant.controller.signal.aborted||Date.now()>=grant.expiresAt)
   throw new Error('Reconnect Google to continue.');
  return grant;
 }
 async function storageKey(g:GrantSession){
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(g.account.id)));
  current(g.account.id);
  return 'eluniva:mac-qa:source-links:v1:'+Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('');
 }
 function decode(raw:string):LinkIds {
  const data=JSON.parse(raw) as {fitness?:unknown;nutrition?:unknown}|null;
  if(!data||!safeId(data.fitness)||!safeId(data.nutrition)||data.fitness===data.nutrition||
   Object.keys(data).sort().join(',')!=='fitness,nutrition')throw new Error('Saved file links were not valid.');
  return {fitness:data.fitness,nutrition:data.nutrition};
 }
 function result(g:GrantSession,plans:Awaited<ReturnType<typeof sources.contents>>):RepositorySnapshot{
  if(plans.kind==='native')return {...empty,nativeLinkedPlans:plans.native};
  const importedProgramme:ImportedProgrammeActivation={schemaVersion:1,environment:'live-synthetic-plans',
   accountId:g.account.id,startDate:plans.startDate,programme:plans.programme};
  return {...empty,days:withImportedProgrammeDays([],importedProgramme),importedProgramme,nutritionPlan:plans.nutritionPlan};
 }
 async function reload(g:GrantSession):Promise<RepositorySnapshot>{
  const key=await storageKey(g), raw=localStorage.getItem(key);
  if(raw===null){state={kind:'empty'};active=null;return {...empty};}
  try{
   const plans=await sources.contents(g,decode(raw));
   if(current(g.account.id)!==g||localStorage.getItem(key)!==raw)throw new Error('Access changed.');
   active=result(g,plans);state={kind:'linked'};
   return active;
  }catch{
   if(current(g.account.id)!==g)throw new Error('Reconnect Google to continue.');
   active=null;state={kind:'unavailable'};return {...empty};
  }
 }
 function getSelection():LinkIds{
  if(!safeId(selected.fitness)||!safeId(selected.nutrition))throw new Error('Choose both test files first.');
  return {fitness:selected.fitness,nutrition:selected.nutrition};
 }
 const macPlanLink:MacPlanLink={
  status:subject=>{try{current(subject);return state;}catch{return {kind:'unavailable'};}},
  async createSynthetic(subject){
   const g=current(subject);
   if(selecting||resolving||writing||ready||selected.fitness||selected.nutrition||state.kind==='linked')
    throw new Error('Finish reviewing the files already selected.');
   writing=true;
   try{
    await sources.provision(g);
    if(current(subject)!==g)throw new Error('Reconnect Google to continue.');
   }finally{writing=false;}
  },
  async pick(subject,kind){
   const g=current(subject);
   if(selecting||resolving||writing)throw new Error('Wait for the current check to finish.');
   selecting=true;ready=null;
   try{
    const id=await pickMacPlanFile(kind,appId,key,g.accessToken,g.controller.signal);
    if(current(subject)!==g)throw new Error('Reconnect Google to continue.');
    if(id)selected[kind]=id;
    return !!id;
   }finally{selecting=false;}
  },
  async preview(subject){
   const g=current(subject);
   if(selecting||resolving||writing)throw new Error('Wait for the current check to finish.');
   ready=null;resolving=true;
   try{
    const ids=getSelection(),plans=await sources.contents(g,ids);
    if(current(subject)!==g)throw new Error('Reconnect Google to continue.');
    ready={ids,plans};
    if(plans.kind==='native')return {fitness:plans.native.fitness.name,nutrition:'Daily menus and recipes',startDate:plans.startDate};
    return {fitness:plans.programme.name,nutrition:plans.nutritionPlan.rotation.menus.map(x=>x.name).join(', '),startDate:plans.startDate};
   }finally{resolving=false;}
  },
  async confirm(subject){
   const g=current(subject),candidate=ready;
   if(!candidate||selecting||resolving||writing)throw new Error('Review both files before linking.');
   writing=true;
   try{
    const storage=await storageKey(g);
    return await navigator.locks.request(storage,{signal:g.controller.signal},async()=>{
     if(current(subject)!==g||ready!==candidate)throw new Error('Review both files before linking.');
     const before=localStorage.getItem(storage);
     const fresh=await sources.contents(g,candidate.ids);
     if(current(subject)!==g||ready!==candidate||localStorage.getItem(storage)!==before||
        JSON.stringify(fresh)!==JSON.stringify(candidate.plans))throw new Error('Files changed during review. Preview them again.');
     localStorage.setItem(storage,JSON.stringify(candidate.ids));
     active=result(g,fresh);state={kind:'linked'};ready=null;
     delete selected.fitness;delete selected.nutrition;
     return active;
    });
   }finally{writing=false;}
  },
 };
 function expire(){if(grant&&Date.now()>=grant.expiresAt)disconnect();}
 return {
  mode:'sheets',readOnly:true,macPlanLink,
  prepareSheets:()=>preloadGoogle(),
  account:async()=>{expire();return grant?.account??null;},
  authorizeSheets:async()=>{
   disconnect();
   const c=new AbortController();controller=c;
   try{
    const g=await authorizeGoogle(clientId,c);
    if(controller!==c||c.signal.aborted)throw new Error('Google connection ended.');
    grant=g;timer=window.setTimeout(expire,Math.max(0,g.expiresAt-Date.now()));
    return g.account;
   }catch(error){if(controller===c)disconnect();throw error;}
  },
  read:async(subject)=>reload(current(subject)),
  signIn:async()=>{throw new Error('Connect Google to continue.');},
  signOut:async()=>{disconnect();},
  onSessionChange(listener){
   if(!listeners.size){window.addEventListener('pageshow',expire);document.addEventListener('visibilitychange',expire);}
   listeners.add(listener);
   return ()=>{listeners.delete(listener);if(!listeners.size){window.removeEventListener('pageshow',expire);document.removeEventListener('visibilitychange',expire);}};
  },
  save:async()=>{throw new Error('This Mac test is read-only.');},
  remove:async()=>{throw new Error('This Mac test is read-only.');},
 };
}
