import {linkedNativeWorkout} from './data/nativeFitnessSchedule';
import {useCallback,useEffect,useRef,useState,type FormEvent} from 'react';
import {DEMO_ACCOUNTS,DEMO_DATE,EMPTY_PREVIEW_ACCOUNT,type Account,type Snapshot} from './domain/models';
import type {MealRotationPlan} from './data/localMealRotation';
import type {Repository, RepositorySnapshot} from './data/repository';
import {countFinishedWorkouts} from './domain/analytics';
import {describePilotDay} from './domain/homePilotPlan';
import {formatNutrientSubtotal,summarizeNutrient} from './domain/nutrition';
import {addDays} from './domain/models';
import {parseProgrammeImport,projectProgrammeImport} from './domain/programmeImport';
import {Fitness} from './features/fitness/Fitness';
import {Nutrition, StepsEntry} from './features/logging';
import {BottomNavigation} from './components/BottomNavigation';
import {JournalIcon} from './components/JournalIcon';
import {linkedNativeMenu} from './components/NativeLinkedPlanViews';
import {PersonalJournalPanel} from './components/PersonalJournalPanel';
import {PersonalPlanLinkPanel} from './components/PersonalPlanLinkPanel';
import {MacPlanLinkPanel} from './components/MacPlanLinkPanel';
const routes=['Home','Fitness','Nutrition','Progress','More'] as const;
type Route=typeof routes[number];
const destinations=routes.map(label=>({label,icon:<JournalIcon name={label}/>}));
type Destination=Route|'Workout'|'Menu';
const contextualParent=(screen: Destination):Route=>screen==='Workout'?'Fitness':screen==='Menu'?'Nutrition':screen;
const screenHash=(screen: Destination)=>screen==='Workout'?'#fitness/workout':screen==='Menu'?'#nutrition/menu':'#'+screen.toLowerCase();
const screenNow=():Destination=>([...routes,'Workout','Menu'] as const).find(item=>screenHash(item)===window.location.hash)??'Home';
const focusJournal=()=>requestAnimationFrame(()=>document.getElementById('journal')?.focus({preventScroll:true}));
type JournalHistory={elunivaReturn?:Route;elunivaDate?:string;elunivaDemoAccount?:string};
function safeJournalDate(value:unknown):value is string{
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
 const parsed=new Date(value+'T12:00:00Z');
 return !Number.isNaN(+parsed)&&parsed.toISOString().slice(0,10)===value;
}
function contextualHistoryDate(screen:Destination,demoAccount:string|undefined){
 const state=history.state as JournalHistory|null;
 return (screen==='Workout'||screen==='Menu')&&demoAccount&&state?.elunivaDemoAccount===demoAccount&&safeJournalDate(state.elunivaDate)
  ?state.elunivaDate:undefined;
}

const dateLabel=(d:string)=>new Intl.DateTimeFormat('en-GB',{weekday:'short',day:'numeric',month:'long',timeZone:'UTC'}).format(new Date(d+'T12:00:00Z'));
const deviceDate=()=>{const d=new Date();return [d.getFullYear(),d.getMonth()+1,d.getDate()].map(n=>String(n).padStart(2,'0')).join('-');};
const journalDateLabel=(d:string)=>new Intl.DateTimeFormat('en-GB',{
 weekday:'short',day:'numeric',month:'short',year:d.slice(0,4)===DEMO_DATE.slice(0,4)?undefined:'numeric',timeZone:'UTC',
}).format(new Date(d+'T12:00:00Z'));
function Wordmark(){return <span className="wordmark">eluniva<span className="wordmark-dot">.</span></span>;}
function EditorialPhoto() {
 const [missing,setMissing]=useState(false);
 const dir=import.meta.env.BASE_URL+'visuals/images/';
 return <figure className="el-image" aria-hidden="true">{!missing&&<img src={dir+'home-editorial-v1-480.webp'} srcSet={dir+'home-editorial-v1-480.webp 480w, '+dir+'home-editorial-v1-960.webp 960w'} sizes="(max-width: 640px) 90vw, 680px" alt="" onError={()=>setMissing(true)}/>}</figure>;
}
export function App({repo}:{repo:Repository}){
 const [account,setAccount]=useState<Account|null>(null);
 const [initial,setInitial]=useState(true);
 const [error,setError]=useState('');
 const [pending,setPending]=useState(false);
 const [googleReady,setGoogleReady]=useState(false);
 const [canCreate,setCanCreate]=useState(false);
 useEffect(()=>{let alive=true;repo.prepareSheets?.().then(()=>{if(alive)setGoogleReady(true);}).catch(()=>{if(alive)setError('Google sign-in did not load. Reload to try again.');});return ()=>{alive=false;};},[repo]);
 useEffect(()=>{
  let alive=true;
  let events=0;
  const off=repo.onSessionChange(a=>{events++;if(alive){setAccount(a);setCanCreate(false);setInitial(false);}});
  const observed=events;
  repo.account().then(a=>{if(alive&&events===observed)setAccount(a);}).catch(()=>{if(alive)setError('Could not restore Google access. Try signing in again.');}).finally(()=>{if(alive)setInitial(false);});
  return ()=>{alive=false;off();};
 },[repo]);
 async function signIn(id:string,pw=''){
  if(pending)return;
  setPending(true);setError('');
  try{const a=await repo.signIn(id,pw);window.location.hash='home';setAccount(a);}
  catch{setError('Sign-in was not completed. Check the development account and try again.');}
  finally{setPending(false);}
 }
 async function connectGoogle(create=false){
  if(pending)return;
  setPending(true);setError('');
  try{
   const result=create?await repo.createSheets?.():await repo.authorizeSheets?.();
   if(result){setCanCreate(false);window.location.hash='home';setAccount(result);}
   else setCanCreate(true);
  }catch(e){setCanCreate(false);setError(__ELUNIVA_TEST__?(e instanceof Error&&e.message.includes('before creating another sheet')?e.message:'Could not connect a verified private test sheet. Check Google permissions and try again.'):(e instanceof Error?e.message:'Google sign-in did not finish. Try again.'));}
  finally{setPending(false);}
 }
 async function signOut(){
  setError('');
  try{await repo.signOut();setAccount(null);history.replaceState(null,'','#home');}
  catch{setError('Sign-out could not be confirmed. Try again.');}
 }
 if(initial)return <main><h1>Eluniva</h1><p role="status">Opening your journal…</p></main>;
 if(account)return <Journal key={account.id} account={account} repo={repo} signOut={signOut} sessionError={error}/>;
 const onSubmit=(e:FormEvent<HTMLFormElement>)=>{e.preventDefault();const data=new FormData(e.currentTarget);void signIn(String(data.get('email')),String(data.get('password')));};
 return <div className="sign-page"><header className="el-compact-header"><div className="el-brand"><Wordmark/></div></header><main>
  <section className="el-hero">
   <p className="el-kicker">Move · Nourish · Reflect</p>
   <h1>Room for a good day.</h1>
   {__ELUNIVA_TEST__?<p>Demo only. Use sample entries, not personal health information.{repo.mode==='local'&&' Saved in this browser.'}</p>:<p>Your private Fitness and Nutrition journal.</p>}
   <EditorialPhoto/>
   {error&&<p role="alert">{error}</p>}
   {!__ELUNIVA_TEST__?<button type="button" className="el-primary" disabled={pending||!googleReady} onClick={()=>void connectGoogle()}>Sign in with Google</button>:repo.mode==='local'?<div className="el-preview-start">
    <button className="el-primary" disabled={pending} onClick={()=>void signIn(EMPTY_PREVIEW_ACCOUNT.id)}>Start with an empty journal</button>
    <div><p id="sample-journals">Or explore a journal filled with sample data.</p><div className="row" role="group" aria-labelledby="sample-journals">{DEMO_ACCOUNTS.map(a=><button className="secondary" key={a.id} disabled={pending} onClick={()=>void signIn(a.id)}>Enter as {a.name}</button>)}</div></div>
   </div>
    :repo.mode==='sheets'?<section aria-label="Private Google Sheets connection"><p>{repo.macPlanLink?'Sign in to link two private test files. Eluniva won’t open them until you choose and review them.':repo.liveSyntheticPlanQa?'Verify a separate workbook containing only the app’s fictional plans. Never add personal records to it.':repo.readOnly?'Open a private test sheet to read sample entries.':'Use a private test sheet for sample entries on one device at a time.'}{!repo.macPlanLink&&' Your existing files won’t be opened.'}</p>
     {canCreate?<><button type="button" disabled={pending} onClick={()=>void connectGoogle(true)}>{repo.liveSyntheticPlanQa?'Create fictional plan workbook':'Create private test sheet'}</button> <button className="el-link" type="button" disabled={pending} onClick={()=>{void repo.signOut();setCanCreate(false);}}>Cancel</button></>
     :<button type="button" disabled={pending||!googleReady} onClick={()=>void connectGoogle()}>Connect Google</button>}
    </section>
    :<form onSubmit={onSubmit} className="card"><label htmlFor="email">Synthetic email</label><input id="email" name="email" type="email" autoComplete="username" required/><label htmlFor="password">Development password</label><input id="password" name="password" type="password" autoComplete="current-password" required/><button disabled={pending}>Sign in</button></form>}
  </section>
 </main></div>;
}
function Journal({account,repo,signOut,sessionError}:{account:Account;repo:Repository;signOut:()=>Promise<void>;sessionError:string}){
 const [snapshot,setSnapshot]=useState<RepositorySnapshot|null>(null);
 const [screen,setScreen]=useState(screenNow);
 const route=contextualParent(screen);
 // Only an allowlisted fictional local identity belongs in navigation metadata, never a Google subject.
 const demoAccount=__ELUNIVA_TEST__&&repo.mode==='local'&&DEMO_ACCOUNTS.some(entry=>entry.id===account.id)?account.id:undefined;
 const emptyPreview=__ELUNIVA_TEST__&&repo.mode==='local'&&account.id===EMPTY_PREVIEW_ACCOUNT.id;
 const today=!__ELUNIVA_TEST__||emptyPreview||repo.macPlanLink?deviceDate():DEMO_DATE;
 const [date,setDate]=useState(()=>contextualHistoryDate(screen,demoAccount)??today);
 const menuOpen=screen==='Menu';
 const featureView=screen==='Workout'?'detail':'atelier';
 // Only dedicated loopback test runs expose a fictional activation UI. Existing plans still work.
 const testProgrammeTools=__ELUNIVA_TEST__&&['http:','https:'].includes(location.protocol)&&
  ['127.0.0.1','localhost','[::1]'].includes(location.hostname)&&
  (repo.planRehearsal===true||import.meta.env.VITE_ELUNIVA_TEST_PROGRAMMES==='true');
 const [fitnessTabSelection, resetFitnessTab]=useState(0);
 const [fault,setFault]=useState('');
 const [reload,resetLoad]=useState(0);
 const [leaving,setLeaving]=useState(false);
 const [exportError,setExportError]=useState(false);
 const personalLocalKey=(kind:'safety'|'workout-draft')=>{try{return repo.personalPlanLink?.localKey(account.id,kind);}catch{return undefined;}};
 const safetyKey=repo.personalPlanLink?personalLocalKey('safety'):__ELUNIVA_TEST__?'eluniva:synthetic:safety:v1:'+account.id:undefined;
 const [safetyBlocks,setSafetyBlocks]=useState<string[]>(()=>{
  if(!safetyKey)return [];
  const read=(kind:'local'|'session'):string[]=>{try{const data:unknown=JSON.parse((kind==='local'?localStorage:sessionStorage).getItem(safetyKey)??'[]');return Array.isArray(data)?data.filter((d):d is string=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)):[];}catch{return [];}};
  const prior=read('session');if(repo.mode!=='local'&&!repo.personalPlanLink)return prior;
  const combined=[...new Set([...read('local'),...prior])];
  if(prior.length)try{localStorage.setItem(safetyKey,JSON.stringify(combined));}catch{/* Keep the session copy when local storage is blocked. */}
  return combined;
 });
 const blocked=useRef(new Set(safetyBlocks));
 function blockDate(day:string) {
  blocked.current.add(day);
  const list=[...blocked.current];setSafetyBlocks(list);
  if(!safetyKey)return;
  if(repo.mode==='local'||repo.personalPlanLink)try{localStorage.setItem(safetyKey,JSON.stringify(list));}catch{/* Use the independent session-copy fallback. */}
  try{sessionStorage.setItem(safetyKey,JSON.stringify(list));}catch{/* In memory, the lock still survives route changes. */}
 }
 const mounted=useRef(true);
 const revision=useRef(0);
 const activeWrite=useRef(0);
 const training=useRef(false);
 const [navigationNotice,setNavigationNotice]=useState(false);
 const trackTraining=useCallback((active:boolean)=>{training.current=active;if(!active)setNavigationNotice(false);},[]);
 useEffect(()=>{
  mounted.current=true;
  return ()=>{mounted.current=false;};
 },[]);
 useEffect(()=>{
  let valid=true;const version=++revision.current;
  repo.read(account.id).then(s=>{if(valid&&version===revision.current){setSnapshot(s);setFault('');}}).catch((error:unknown)=>{if(valid&&version===revision.current){setSnapshot(null);setFault(!__ELUNIVA_TEST__&&error instanceof Error?error.message:'Could not open records. No changes were made.');}});
  return ()=>{valid=false;};
 },[account.id,repo,reload]);
 const screenRef=useRef(screen);
 const screenState=useRef<unknown>(history.state);
 const dateRef=useRef(date);
 dateRef.current=date;
 useEffect(()=>{
  const onHistory=()=>{
   const next=screenNow();
   if(training.current&&next!==screenRef.current){
    history.pushState(screenState.current,'',screenHash(screenRef.current));
    setNavigationNotice(true);
    return;
   }
   if(next===screenRef.current)return;
   const prior=screenRef.current;
   screenRef.current=next;
   screenState.current=history.state;
   setScreen(next);
   const openedDate=contextualHistoryDate(next,demoAccount);
   if(openedDate)setDate(openedDate);
   window.scrollTo(0,0);
   if(next==='Home'&&(prior==='Menu'||prior==='Workout'))requestAnimationFrame(()=>{
    document.getElementById(prior==='Menu'?'home-open-menu':'home-open-workout')?.focus({preventScroll:true});
   });
   else if(contextualParent(next)!=='Nutrition')focusJournal();
  };
  window.addEventListener('popstate',onHistory);
  window.addEventListener('hashchange',onHistory);
  return ()=>{window.removeEventListener('popstate',onHistory);window.removeEventListener('hashchange',onHistory);};
 },[demoAccount]);
 function go(next:Destination, replace=false){
  if(training.current){if(next!==screenRef.current)setNavigationNotice(true);return;}
  if(next===screenRef.current)return;
  const prior=screenRef.current;
  const returnTo=next==='Menu'?(prior==='Home'?'Home':'Nutrition'):next==='Workout'?(prior==='Home'?'Home':'Fitness'):undefined;
  const state:JournalHistory={elunivaReturn:returnTo,...(returnTo&&demoAccount?{elunivaDate:dateRef.current,elunivaDemoAccount:demoAccount}:{})};
  if(replace||contextualParent(next)===contextualParent(prior)&&!returnTo)history.replaceState(state,'',screenHash(next));
  else history.pushState(state,'',screenHash(next));
  screenRef.current=next;
  screenState.current=state;
  setScreen(next);
  window.scrollTo(0,0);
  if(next==='Workout')focusJournal();
 }
 function openDiaryFromMenu(){
  if((history.state as {elunivaReturn?:unknown}|null)?.elunivaReturn==='Nutrition')history.back();
  else go('Nutrition',true);
 }
 function backFromContext(fallback:Route){
  if(training.current){setNavigationNotice(true);return;}
  const back=(history.state as {elunivaReturn?:unknown}|null)?.elunivaReturn;
  if(back==='Home'||back===fallback)history.back();
  else{go(fallback,true);focusJournal();}
 }
 async function save<K extends 'workouts'|'meals'|'steps'|'custom'|'scheduled'>(key:K,row:Snapshot[K][number]) {
  if(key==='workouts'){const log=row as Snapshot['workouts'][number];if(log.outcome!=='stopped'&&blocked.current.has(log.date))throw new Error('Session stopped');}
  activeWrite.current++;
  try{
   await repo.save(account.id,key,row);
   revision.current++;
   if(mounted.current)setSnapshot(old=>old?{...old,[key]:old[key].some(x=>x.id===row.id)?old[key].map(x=>x.id===row.id?row:x):[...old[key],row]}:old);
  }catch(error){if(repo.personalJournalLink&&mounted.current)resetLoad(x=>x+1);throw error;}finally{activeWrite.current--;}
 }
 async function remove(key:'workouts'|'meals'|'steps'|'custom',id:string) {
  activeWrite.current++;
  try{await repo.remove(account.id,key,id);revision.current++;if(mounted.current)setSnapshot(old=>old?{...old,[key]:old[key].filter(r=>r.id!==id)}:old);}
  catch(error){if(repo.personalJournalLink&&mounted.current)resetLoad(x=>x+1);throw error;}finally{activeWrite.current--;}
 }
 const canDate=(d:string)=>{
  if(!safeJournalDate(d))return;
  setDate(d);
  if(demoAccount&&(screenRef.current==='Menu'||screenRef.current==='Workout')){
   const prior=(history.state as JournalHistory|null)?.elunivaReturn;
   const state:JournalHistory={elunivaReturn:prior==='Home'||prior===contextualParent(screenRef.current)?prior:undefined,elunivaDate:d,elunivaDemoAccount:demoAccount};
   history.replaceState(state,'',screenHash(screenRef.current));
   screenState.current=state;
  }
 };
 const moveJournalDate=(offset:number)=>{if(!activeWrite.current)canDate(addDays(date,offset));};
 async function activateLocalProgramme(){
  if(!testProgrammeTools||!repo.activateProgramme||repo.readOnly||activeWrite.current)throw new Error('Programme activation is unavailable right now.');
  activeWrite.current++;
  try{const next=await repo.activateProgramme(account.id);revision.current++;if(mounted.current){setSnapshot(next);if(next.programme)canDate(next.programme.startDate);}}
  finally{activeWrite.current--;}
 }
 async function activateImportedLocalProgramme(source:string,startDate:string){
  if(!testProgrammeTools||(repo.mode!=='local'&&!repo.planRehearsal)||!repo.activateImportedProgramme||repo.readOnly||activeWrite.current||training.current)throw new Error('Programme activation is unavailable right now.');
  if(blocked.current.size&&projectProgrammeImport(parseProgrammeImport(source),startDate).some(day=>blocked.current.has(day.date)))throw new Error('These dates conflict with a stopped session.');
  activeWrite.current++;
  try{const next=await repo.activateImportedProgramme(account.id,source,startDate);revision.current++;if(mounted.current){setSnapshot(next);if(next.importedProgramme)canDate(next.importedProgramme.startDate);}}
  finally{activeWrite.current--;}
 }
 async function saveNutritionPlan(previous:MealRotationPlan|null,next:MealRotationPlan){
  if(!repo.planRehearsal||!repo.saveNutritionPlan||activeWrite.current)throw new Error('Could not save fixture plan.');
  activeWrite.current++;
  try{
   const saved=await repo.saveNutritionPlan(account.id,previous,next);
   if(!saved.nutritionPlan)throw new Error('The plan save could not be verified.');
   revision.current++;
   if(mounted.current)setSnapshot(saved);
   return saved.nutritionPlan;
  }finally{activeWrite.current--;}
 }
 const effectiveDays=snapshot?.days.map(d=>{const scheduled=snapshot.scheduled.find(w=>w.date===d.date);return scheduled?{...d,workout:scheduled.name}:d;})??[];
 const native=snapshot?.nativeLinkedPlans;
 const journalConnection=snapshot?.personalJournal;
 const journalSetup=repo.personalJournalLink&&journalConnection
  ?<PersonalJournalPanel link={repo.personalJournalLink} subject={account.id} connection={journalConnection} onConnected={next=>{revision.current++;setSnapshot(next);}}/>
  :undefined;
 const readOnly=repo.personalJournalLink?!journalConnection?.writable:repo.readOnly;
 const nativeWorkout=native?linkedNativeWorkout(native.fitness,date):undefined;
 const nativeMenu=native?linkedNativeMenu(native.nutrition,date):undefined;
 const current=effectiveDays.find(d=>d.date===date);
 const pilotDay=native?{
  workoutName:nativeWorkout?.steps.length?nativeWorkout.label:undefined,
  trainingLabel:nativeWorkout?.label,menuLabel:nativeMenu?'Planned meals':undefined,
  meals:nativeMenu?.recipes.flatMap(({slot,name})=>slot==='alternative'?[]:[{slot,name,portion:undefined,label:slot.charAt(0).toUpperCase()+slot.slice(1)}])??[],targets:undefined,
 }:__ELUNIVA_TEST__&&(repo.planRehearsal||repo.liveSyntheticPlanQa||repo.macPlanLink)?
  describePilotDay(date,account.id,snapshot?.importedProgramme,snapshot?.nutritionPlan):undefined;
 const steps=snapshot?.steps.find(r=>r.date===date)??null;
 // A missing or failed response is not an empty journal. Daily gaps in an existing plan are not onboarding.
 const cleanContext=emptyPreview||(repo.mode==='sheets'&&!repo.planRehearsal&&!repo.liveSyntheticPlanQa);
 const firstFitness=!!snapshot&&cleanContext&&!native&&!snapshot.programme&&!snapshot.importedProgramme
  &&!snapshot.days.some(day=>day.workout)&&!snapshot.scheduled.length&&!snapshot.workouts.length&&!snapshot.custom.length;
 const firstNutrition=!!snapshot&&cleanContext&&!native&&!snapshot.nutritionPlan&&!snapshot.days.some(day=>day.meal);

 return <div className="el-journal-shell">
  <a className="skip" href="#journal" onClick={e=>{e.preventDefault();document.getElementById('journal')?.focus();}}>Skip to content</a>
  {!menuOpen&&<header className={route==='Home'?'el-compact-header el-home-header':'el-compact-header'}>
   <div className="el-brand"><Wordmark/></div>
   <div className="el-date-actions">
    {route==='Nutrition'&&<button type="button" className="secondary el-day-arrow" aria-label="Previous day" onClick={()=>moveJournalDate(-1)}>‹</button>}
    <div className="el-date-field">
     <span className="el-date-text" aria-hidden="true"><JournalIcon name="Calendar"/><time dateTime={date}>{journalDateLabel(date)}</time></span>
     <input id="journal-date" type="date" aria-label="Journal date" value={date} onChange={e=>canDate(e.target.value)}
      onClick={e=>{if(e.detail===0)return;try{e.currentTarget.showPicker?.();}catch{/* Native input still handles picker access. */}}}/>
    </div>
    {route==='Nutrition'&&<button type="button" className="secondary el-day-arrow" aria-label="Next day" onClick={()=>moveJournalDate(1)}>›</button>}
   </div>
  </header>}
  <main id="journal" tabIndex={-1}>
   {navigationNotice&&<p role="status">Finish or exit this workout before opening another tab.</p>}
   {fault&&<div role="alert"><p>{fault}</p><button onClick={()=>resetLoad(x=>x+1)}>Retry</button></div>}
   {!snapshot&&!fault&&<p role="status">Opening your records…</p>}
   {sessionError&&<p role="alert">{sessionError}</p>}
   {snapshot&&repo.personalPlanLink&&((!snapshot.nativeLinkedPlans&&route!=='Progress')||route==='More')&&
    <PersonalPlanLinkPanel link={repo.personalPlanLink} subject={account.id} today={today} onLinked={next=>{revision.current++;setSnapshot(next);const start=next.nativeLinkedPlans?.fitness.startDate;if(start)canDate(start);}}/>}
   {__ELUNIVA_TEST__&&snapshot&&repo.macPlanLink&&(route==='Home'||route==='More')&&<MacPlanLinkPanel link={repo.macPlanLink} subject={account.id}
    onLinked={next=>{revision.current++;setSnapshot(next);}}/>}
   {snapshot&&route==='More'&&journalSetup}
   {snapshot&&route==='Home'&&<Home name={account.name} date={date} today={today} firstFitness={firstFitness} firstNutrition={firstNutrition} current={current} snapshot={snapshot} go={go} blocked={safetyBlocks.includes(date)} pilotDay={pilotDay}/>}
   {snapshot&&route==='Fitness'&&(native?<Fitness key={'native-'+featureView+'-'+fitnessTabSelection} nativePlan={native.fitness} date={date} today={today} days={[]} logs={snapshot.workouts} readOnly={readOnly} canWriteJournal={!readOnly} onConnectJournal={repo.personalJournalLink?()=>go('More'):undefined} recoveryStorageKey={!readOnly?personalLocalKey('workout-draft'):undefined} saveWorkout={log=>save('workouts',log)} removeWorkout={id=>remove('workouts',id)} onDateChange={canDate} initialView={featureView} onBackFromDirect={screen==='Workout'?()=>backFromContext('Fitness'):undefined} directBackLabel={(history.state as {elunivaReturn?:unknown}|null)?.elunivaReturn==='Home'?'Back to Home':'Back to Fitness'} onTrainingChange={trackTraining} safetyBlocks={safetyBlocks} blockDate={blockDate}/>:__ELUNIVA_TEST__?<Fitness firstUse={firstFitness} testProgrammeTools={testProgrammeTools&&!emptyPreview} canRunImported={repo.mode==='local'||!!repo.planRehearsal} sheetsPlanRehearsal={repo.planRehearsal} importedProgramme={snapshot.importedProgramme} activateImportedProgramme={testProgrammeTools&&(repo.mode==='local'||repo.planRehearsal)&&repo.activateImportedProgramme&&!repo.readOnly?activateImportedLocalProgramme:undefined} recoveryStorageKey={repo.planRehearsal?'eluniva:fixture-sheet:workout-draft:v1:'+account.id:repo.mode==='local'?'eluniva:synthetic:workout-draft:v1:'+account.id:undefined} onTrainingChange={trackTraining} programme={snapshot.programme} activateProgramme={testProgrammeTools&&repo.activateProgramme&&!repo.readOnly?activateLocalProgramme:undefined} readOnly={repo.readOnly} key={featureView+'-'+fitnessTabSelection} date={date} today={today} days={effectiveDays} scheduledWorkouts={snapshot.scheduled} safetyBlocks={safetyBlocks} blockDate={blockDate} scheduleCustom={async (d,w)=>{if(d<=DEMO_DATE||!snapshot.days.some(day=>day.date===d)||snapshot.workouts.some(actual=>actual.date===d)||snapshot.scheduled.some(existing=>existing.date===d)||blocked.current.has(d))throw new Error('Date no longer eligible');await save('scheduled',{id:crypto.randomUUID(),templateId:w.id,date:d,name:w.name,exercises:[...w.exercises]});}} logs={snapshot.workouts} saveWorkout={log=>save('workouts',log)} removeWorkout={id=>remove('workouts',id)} onDateChange={canDate} initialView={featureView} onBackFromDirect={screen==='Workout'?()=>backFromContext('Fitness'):undefined} directBackLabel={(history.state as {elunivaReturn?:unknown}|null)?.elunivaReturn==='Home'?'Back to Home':'Back to Fitness'} customWorkouts={snapshot.custom} saveCustomWorkouts={async routines=>{for(const routine of routines)if(JSON.stringify(snapshot.custom.find(r=>r.id===routine.id))!==JSON.stringify(routine))await save('custom',routine);}}/>:<section className="el-section"><h1>Fitness</h1><p>No workout is linked for this date.</p></section>)}
   {snapshot&&route==='Nutrition'&&<Nutrition journalSetup={repo.personalJournalLink?.enabled?journalSetup:undefined} firstUse={firstNutrition} menuOpen={menuOpen} onOpenMenu={()=>go('Menu')} onBackFromMenu={()=>backFromContext('Nutrition')} onOpenDiary={openDiaryFromMenu} onDateChange={canDate} nativeLinkedPlan={native?.nutrition} liveSyntheticPlan={__ELUNIVA_TEST__&&(repo.liveSyntheticPlanQa||repo.macPlanLink)?snapshot.nutritionPlan:undefined} syntheticRotationAccountId={__ELUNIVA_TEST__&&((repo.mode==='local'&&!emptyPreview)||repo.planRehearsal)?account.id:undefined} rehearsalRotation={repo.planRehearsal?{plan:snapshot.nutritionPlan??null,save:saveNutritionPlan}:undefined} readOnly={readOnly} date={date} meals={snapshot.meals} plannedMeal={repo.mode==='sheets'?(snapshot.days.find(day=>day.date===date)?.meal??null):null} saveMeal={log=>save('meals',log)} removeMeal={id=>remove('meals',id)}/>}
   {snapshot&&route==='Progress'&&(repo.personalJournalLink&&!journalConnection?.writable&&!journalConnection?.archive?<section className="el-section"><h1>Progress</h1><p>{journalConnection?.issue??'Connect your private journal in More to see your records.'}</p></section>:<Progress snapshot={snapshot}/>)}
   {!__ELUNIVA_TEST__&&route==='More'&&<section className="el-section"><h1>More</h1><h2>Privacy</h2><p>Only files you choose are opened. Your records and plans stay in Google Drive.</p><button disabled={leaving} onClick={async()=>{if(activeWrite.current)return;setLeaving(true);try{await signOut();}finally{if(mounted.current)setLeaving(false);}}}>Sign out</button></section>}
   {__ELUNIVA_TEST__&&route==='More'&&<section className="el-section"><h1>More</h1><p>Signed in as {account.name}.</p><h2>Data &amp; storage</h2><p className="el-settings-note">Demo only. Do not enter personal health information.</p>{repo.macPlanLink?<p>Only the two chosen test files are read. File links are saved in this Mac browser.</p>:repo.mode==='sheets'&&<p>Private Google Sheets is connected for fictional test records.</p>}<p>{repo.mode==='local'?'These fictional entries are stored only in this browser.':repo.mode==='sheets'?(repo.readOnly?'Read-only. Changes aren’t saved to this sheet.':'Deleted entries are hidden here but remain in the test sheet’s history.'):'Sample entries are stored in the local test database.'}</p>{snapshot&&!repo.readOnly&&<details className="el-steps-fold"><summary>Manual steps</summary><div className="el-log-panel"><StepsEntry key={date} date={date} steps={steps} saveSteps={log=>save('steps',log)}/></div></details>}{repo.exportRecords&&<div><button disabled={!snapshot} onClick={async()=>{try{setExportError(false);const data=await repo.exportRecords?.(account.id);const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='eluniva-synthetic-export.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch{setExportError(true);}}}>Export synthetic records</button>{exportError&&<p role="alert">Export could not be verified.</p>}</div>}<button disabled={leaving} onClick={async()=>{if(activeWrite.current){return;}setLeaving(true);await signOut();if(mounted.current)setLeaving(false);}}>{repo.mode==='sheets'?'Disconnect Google Sheets':'Sign out'}</button></section>}
  </main>
  <BottomNavigation items={destinations} current={route} onSelect={next=>{if(next==='Fitness'&&native&&!training.current)canDate(today);if(next==='Fitness'&&screenRef.current==='Fitness'&&!training.current)resetFitnessTab(n=>n+1);else go(next);}}/>
 </div>;
}
function Home({name,date,today,current,snapshot,go,blocked,pilotDay,firstFitness,firstNutrition}:{name:string;blocked:boolean;date:string;today:string;firstFitness:boolean;firstNutrition:boolean;current?:Snapshot['days'][number];snapshot:Snapshot;go:(next:Destination)=>void;pilotDay?:ReturnType<typeof describePilotDay>}){
 const meals=snapshot.meals.filter(r=>r.date===date), work=snapshot.workouts.find(r=>r.date===date);
 const scheduled=pilotDay?pilotDay.workoutName:current?.workout;
 const trainingLabel=pilotDay?pilotDay.trainingLabel:current?.workout??(current&&!firstFitness?'Rest and recovery':undefined);
 const mealLabel=pilotDay?.menuLabel;
 const mealsSummary=pilotDay?.meals.map(({label,name,portion})=>label+': '+name+(portion?' ('+portion+')':'')).join(' · ')??'';
 const targets=pilotDay?.targets;
 const targetSummary=targets?[targets.calories!==undefined?targets.calories+' kcal':null,targets.protein!==undefined?targets.protein+' g protein':null].filter(Boolean).join(' · '):'';
 const steps=snapshot.steps.find(r=>r.date===date), energy=summarizeNutrient(meals,'calories'), protein=summarizeNutrient(meals,'protein');
 return <>
  <section className="el-home" aria-labelledby="home-title">
   <h1 id="home-title">{name.trim()?`Hello, ${name.trim()}.`:'Hello.'}</h1>
   <EditorialPhoto/>
   <section className="el-home-workout" aria-labelledby="home-workout-title">
    <div className="el-home-workout-copy">
     {firstFitness&&<p className="el-kicker">Getting started</p>}
     <h2 id="home-workout-title">{blocked||work?.outcome==='stopped'?'Workout stopped':scheduled??work?.name??trainingLabel??'No workout planned'}</h2>
     {firstFitness&&<p>Once you have a training plan, your workout for the day will appear here.</p>}
     <button id="home-open-workout" className="el-primary" onClick={()=>go(scheduled||trainingLabel||work||blocked?'Workout':'Fitness')}>{blocked||work?.outcome==='stopped'?'View workout safety status':scheduled?(date===today?'View today’s workout':'View selected day’s workout'):trainingLabel?(date===today?'View today’s training':'View selected day’s training'):'Go to Fitness'}</button>
    </div>
   </section>
  </section>
  <section className="el-section el-home-metrics" aria-labelledby="numbers"><h2 id="numbers">Day summary</h2><dl className="el-metrics">
   <div><dt>Steps</dt><dd><span className="el-metric-value">{steps?.steps.toLocaleString()??'—'}</span><span className="el-metric-meta">{steps?'Manual entry':'Not logged'}</span></dd></div>
   <div><dt>Calories eaten</dt><dd><span className="el-metric-value">{energy.subtotal===null?'—':formatNutrientSubtotal(energy,'kcal')}</span><span className="el-metric-meta">{coverageNote(energy)}</span></dd></div>
   <div><dt>Protein</dt><dd><span className="el-metric-value">{protein.subtotal===null?'—':formatNutrientSubtotal(protein,'g')}</span><span className="el-metric-meta">{coverageNote(protein)}</span></dd></div>
  </dl></section>
  <section className="el-section"><h2>Your day</h2><ul className="el-agenda">
   <li><span className="el-daypart">Morning</span><span>{trainingLabel??'No workout planned'}{blocked||work?.outcome==='stopped'?' · stopped':work?.outcome==='completed'?' · recorded':''}</span></li>
   <li><span className="el-daypart">Midday</span><a id="home-open-menu" className="el-agenda-diary" href={firstNutrition?'#nutrition':'#nutrition/menu'} aria-label={firstNutrition?'Go to Nutrition diary':(mealLabel?mealLabel+' · ':'')+'View daily menu'} aria-describedby={([mealsSummary?'home-plan-meals':null,targetSummary?'home-plan-targets':null].filter(Boolean).join(' '))||undefined} onClick={e=>{if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;e.preventDefault();go(firstNutrition?'Nutrition':'Menu');}}><span>{firstNutrition?'Start with your nutrition diary':mealLabel??'View daily menu'}{mealsSummary&&<small id="home-plan-meals" className="el-pilot-menu-summary">{mealsSummary}</small>}{targetSummary&&<small id="home-plan-targets" className="el-pilot-menu-summary">Plan targets: {targetSummary}</small>}</span><JournalIcon name="ChevronRight"/></a></li>
   <li><span className="el-daypart">Evening</span><span>Review the day at your own pace.</span></li>
  </ul></section>
 </>;
}
function coverageNote(result:ReturnType<typeof summarizeNutrient>){
 return [result.supplied?result.supplied+' of '+result.eligible+' logs':result.rangeOnly?'No single values':'Not logged',
  result.rangeOnly?result.rangeOnly+(result.rangeOnly===1?' range':' ranges'):null].filter(Boolean).join(' · ');
}
function Progress({snapshot}:{snapshot:RepositorySnapshot}){
 const observed=[...new Set([...snapshot.meals,...snapshot.workouts,...snapshot.steps].map(r=>r.date))].sort().reverse();
 const complete=countFinishedWorkouts(snapshot.workouts);
 const protein=summarizeNutrient(snapshot.meals,'protein');
 return <section className="el-section el-progress"><p className="el-kicker">The record</p><h1>Progress</h1>
  <p>{observed.length?observed.length+(observed.length===1?' day':' days')+' with records. This is coverage, not a trend.':'No saved records yet. Missing days are not scored.'}</p>
  <ul className="el-agenda"><li><span>Workouts</span><span>{complete} completed or modified</span></li><li><span>Meal logs</span><span>{snapshot.meals.length}</span></li><li><span>Protein</span><span>{protein.subtotal===null?coverageNote(protein):formatNutrientSubtotal(protein,'g')+' · '+coverageNote(protein)}</span></li><li><span>Steps</span><span>{snapshot.steps.length?snapshot.steps.reduce((sum,r)=>sum+r.steps,0).toLocaleString()+' from '+snapshot.steps.length+' manually logged days':'No manual step records'}</span></li></ul>{snapshot.legacyWorkouts&&snapshot.legacyWorkouts.length>0&&<details className="el-steps-fold"><summary>Earlier workout entries</summary>
    <ul className="el-agenda">{snapshot.legacyWorkouts.map((r,i)=><li key={i}><span>{r.date} · {r.exercise}</span>
      <span>{[r.outcome,r.sets!==null?r.sets+' sets':null,r.reps!==null?r.reps+' reps':null,r.loadKg!==null?r.loadKg+' kg':null,r.minutes!==null?r.minutes+' min':null,r.notes].filter(Boolean).join(' · ')}</span>
    </li>)}</ul>
   </details>}
  {observed.length>0&&<><h2>Recorded dates</h2><ul>{observed.map(day=><li key={day}><time dateTime={day}>{dateLabel(day)}</time></li>)}</ul></>}
 </section>;
}
