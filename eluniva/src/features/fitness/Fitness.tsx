import { useEffect, useMemo, useRef, useState } from 'react'
import type { CustomWorkout, Day, ScheduledWorkout, WorkoutLog } from '../../domain/models'
import {syntheticActivation,syntheticProgramme,type ProgrammeActivation} from '../../domain/programmes'
import { addDays, guideFor, logStatus, monday, parseLoad, previousExerciseActual, sessionOutcome, stopBlocks, validDay } from './fitness-domain'
import { parseWorkoutActual, WORKOUT_ACTUAL_MAX } from '../../domain/workoutActuals'
import { MonthPicker, trainingDayMark } from './MonthPicker'
import { ImportedProgrammeSteps, ProgrammeImportPreview } from './ProgrammeImportPreview'
import { projectProgrammeImport, type ImportedProgrammeStep } from '../../domain/programmeImport'
import { describePrescription, importedGuidance } from './imported-guidance'
import type { ImportedProgrammeActivation } from '../../data/importedProgrammeLocal'
import { readWorkoutDraft, storeWorkoutDraft, type ExerciseDraft, type SessionAnchor, type SessionDraft, type SavedWorkoutDraft } from './workout-draft'
import { COOLDOWN_SOURCES, type CooldownStep } from './cooldown'
import type {NativeFitnessPlan,NativeFitnessStep} from '../../data/nativeFitnessSource'
import {linkedNativeWorkout,nativePlanDayIndex} from '../../data/nativeFitnessSchedule'
import {nativeFitnessGuidance,nativePrescription} from './native-fitness-guidance'
import './fitness.css'

type View='atelier'|'week'|'detail'|'training'|'setup'|'custom'|'composer'
type WorkoutProps={
  date:string
  readOnly?:boolean
  /** Account-scoped browser draft; not a copy of the programme. */
  nativePlan?:NativeFitnessPlan
  canWriteJournal?:boolean
  onConnectJournal?:()=>void
  recoveryStorageKey?:string
  /** Calendar selection does not redefine today. */
  today?:string
  days:Day[]
  logs:WorkoutLog[]
  saveWorkout:(log:WorkoutLog)=>Promise<void>
  removeWorkout:(id:string)=>Promise<void>
  onDateChange:(date:string)=>void
  customWorkouts?:CustomWorkout[]
  saveCustomWorkouts?:(workouts:CustomWorkout[])=>Promise<void>
  scheduledWorkouts?:ScheduledWorkout[]
  safetyBlocks?:string[]
  blockDate?:(date:string)=>void
  scheduleCustom?:(date:string,workout:CustomWorkout)=>Promise<void>
  onTrainingChange?:(active:boolean)=>void
  firstUse?:boolean
  programme?:ProgrammeActivation
  activateProgramme?:()=>Promise<void>
  importedProgramme?:ImportedProgrammeActivation
  activateImportedProgramme?:(source:string,startDate:string)=>Promise<void>
  testProgrammeTools?:boolean
  canRunImported?:boolean
  sheetsPlanRehearsal?:boolean
  onBackFromDirect?:()=>void
  directBackLabel?:string
  initialView?:'atelier'|'week'|'detail'
}
const visual={
  atelier:'fitness-atelier-portrait',
  strength:'fitness-strength',
  recovery:'fitness-recovery',
  mobility:'fitness-mobility',
  cardio:'fitness-cardio',
}
const exerciseFields=['sets','reps','loadKg'] as const
const exerciseLabel={sets:'Actual sets',reps:'Actual reps',loadKg:'Actual load (kg)'}
const asDraft=(actual:NonNullable<WorkoutLog['exercises']>[number]):ExerciseDraft=>({name:actual.name,sets:actual.sets?.toString()??'',reps:actual.reps?.toString()??'',loadKg:actual.loadKg?.toString()??''})
const blankActual=(name:string):ExerciseDraft=>({name,sets:'',reps:'',loadKg:''})
const asActual=(row:ExerciseDraft)=>({name:row.name,sets:parseWorkoutActual('sets',row.sets)??null,reps:parseWorkoutActual('reps',row.reps)??null,loadKg:parseLoad(row.loadKg)??null})
const invalidActual=(row:ExerciseDraft)=>exerciseFields.some(field=>parseWorkoutActual(field,row[field])===undefined)
const limitsHelp=`Enter 0 to ${WORKOUT_ACTUAL_MAX.sets} sets, 0 to ${WORKOUT_ACTUAL_MAX.reps} reps (whole numbers), and 0 to ${WORKOUT_ACTUAL_MAX.loadKg} kg, or leave fields empty.`
const actualInputValue=(input:HTMLInputElement)=>input.validity.badInput?'-':input.value
function lastValidActual(row:ExerciseDraft,fallback=blankActual(row.name)):ExerciseDraft{
  const next={...row}
  for(const field of exerciseFields)if(parseWorkoutActual(field,row[field])===undefined)next[field]=fallback[field]
  return next
}
const hasActual=(row:ReturnType<typeof asActual>)=>row.sets!==null||row.reps!==null||row.loadKg!==null
const displayStatus=(log:WorkoutLog|undefined,status:string)=>status!=='Stopped'&&log?.outcome==='skipped'&&(log.loadKg!==null||log.exercises?.length)?'Ended early':status
const historyExerciseKey=(index:number)=>'record-'+index
function actualSummary(actual:NonNullable<WorkoutLog['exercises']>[number]) {
  return [actual.sets===null?null:`${actual.sets} sets`,actual.reps===null?null:`${actual.reps} reps`,actual.loadKg===null?null:`${actual.loadKg} kg`].filter(value=>value!==null).join(' · ')
}
const dateFmt=(s:string,options:Intl.DateTimeFormatOptions)=>new Intl.DateTimeFormat('en-GB',{...options,timeZone:'UTC'}).format(new Date(s+'T12:00:00Z'))
const readable=(s:string)=>dateFmt(s,{weekday:'short',day:'numeric',month:'short'})
function weekCaption(start:string) {
  const end=addDays(start,6)
  if(start.slice(0,7)===end.slice(0,7))return Number(start.slice(-2))+'–'+dateFmt(end,{day:'numeric',month:'short',year:'numeric'})
  const acrossYear=start.slice(0,4)!==end.slice(0,4)
  return dateFmt(start,{day:'numeric',month:'short',...(acrossYear?{year:'numeric'}:{})})+' – '+dateFmt(end,{day:'numeric',month:'short',year:'numeric'})
}
function Photo({kind,className=''}:{kind:keyof typeof visual;className?:string}) {
  const [failed, setFailed]=useState(false)
  return <figure aria-hidden="true" className={'fit-photo '+className}>{!failed&&<img src={import.meta.env.BASE_URL+"visuals/images/"+visual[kind]+"-v1-480.webp"} alt="" onError={()=>setFailed(true)}/>}</figure>
}
function LinkButton({children,onClick,disabled=false}:{children:React.ReactNode;onClick:()=>void;disabled?:boolean}) {
  return <button type="button" className="fit-link" onClick={onClick} disabled={disabled}>{children}</button>
}
function Primary({children,onClick,disabled=false}:{children:React.ReactNode;onClick:()=>void;disabled?:boolean}) {
  return <button type="button" className="fit-primary" onClick={onClick} disabled={disabled}>{children}</button>
}
function CooldownGuide({steps,active=false}:{steps:readonly CooldownStep[];active?:boolean}) {
  return <>
    <p>Skip any stretch that does not feel comfortable. Move gently without bouncing. Stop if discomfort starts or worsens.{active&&' Use Safety stop to end this workout.'}</p>
    <ol aria-label="Cooldown sequence">{steps.map(step=><li key={step.id}><strong>{step.name}</strong>{step.optional&&<small> · Optional</small>}<p>{step.cue}</p></li>)}</ol>
    <details><summary>About this example</summary><p>General synthetic example, not personalised exercise guidance. Sources: <a href={COOLDOWN_SOURCES.aha}>American Heart Association</a> and <a href={COOLDOWN_SOURCES.nhs}>NHS</a>.</p></details>
  </>
}
const blankSession=():SessionDraft=>({rest:false,load:'',step:0,phase:'warmup',states:{},actuals:{}})
function ImportedStage({steps}:{steps:readonly ImportedProgrammeStep[]}) {
  if (!steps.length) return <p>No steps were authored for this stage.</p>
  return <ol>{steps.map(step => <li key={step.id}><strong>{step.name}</strong> · {describePrescription(step)}
    {step.technique&&<p>{step.technique}</p>}</li>)}</ol>
}

function NativeStage({steps}:{steps:readonly NativeFitnessStep[]}) {
  return <ol>{steps.map((step,index)=><li key={index}><strong>{step.name}</strong>{step.optional?' · Optional':''}<p style={{whiteSpace:'pre-line'}}>{step.instruction}</p></li>)}</ol>
}

export function Fitness({nativePlan,canWriteJournal=true,onConnectJournal,date, today, firstUse=false, days, logs, saveWorkout, removeWorkout, onDateChange,customWorkouts=[],saveCustomWorkouts,scheduledWorkouts=[],safetyBlocks=[],blockDate,scheduleCustom,readOnly=false,recoveryStorageKey,onTrainingChange,programme,activateProgramme,importedProgramme,activateImportedProgramme,testProgrammeTools=false,canRunImported=false,sheetsPlanRehearsal=false,initialView='atelier',onBackFromDirect,directBackLabel='Back to Fitness'}:WorkoutProps) {
  const baseToday=useRef(today??date).current
  const [customActive,setCustomActive]=useState<CustomWorkout|null>(null)
  const [customName,setCustomName]=useState('')
  const [customItems,setCustomItems]=useState<string[]>([])
  const [customPick,setCustomPick]=useState('Chair squat')
  const [scheduleTarget,setScheduleTarget]=useState<CustomWorkout|null>(null)
  const [scheduleDate,setScheduleDate]=useState('')
  const [customEditing,setCustomEditing]=useState<string|null>(null)
  const [openedLogId,setOpenedLogId]=useState<string|null>(null)
  const [view,setView]=useState<View>(initialView)
  const [detailOrigin,setDetailOrigin]=useState<'direct'|'atelier'|'week'|'custom'>(initialView==='detail'&&onBackFromDirect?'direct':initialView==='detail'?'week':'atelier')
  const [week,setWeek]=useState(monday(date))
  const [session,setSession]=useState(blankSession)
  const [sessionAnchor,setSessionAnchor]=useState<SessionAnchor|null>(null)
  const [savedDraft,setSavedDraft]=useState<SavedWorkoutDraft|null>(()=>recoveryStorageKey&&!readOnly?readWorkoutDraft(window.localStorage,recoveryStorageKey):null)
  const [recoveryUnavailable,setRecoveryUnavailable]=useState(false)
  const sessionDate=sessionAnchor?.date??null
  const [paused,setPaused]=useState(false)
  const [confirmExit,setConfirmExit]=useState(false)
  const [stopped,setStopped]=useState<string[]>([])
  const [editing,setEditing]=useState(false)
  const [pending,setPending]=useState(false)
  const [feedback,setFeedback]=useState('')
  const [error,setError]=useState('')
  const [confirmDelete,setConfirmDelete]=useState(false)
  const [confirmProgramme,setConfirmProgramme]=useState(false)
  const write=useRef(false)
  const retry=useRef<WorkoutLog|null>(null)
  function persistDraft(anchor:SessionAnchor, draft:SessionDraft, submission=retry.current){
    if(!recoveryStorageKey)return
    if(!storeWorkoutDraft(window.localStorage,recoveryStorageKey,{version:1,anchor,session:draft,submission}))setRecoveryUnavailable(true)
  }
  function clearDraft() {
    if(recoveryStorageKey)storeWorkoutDraft(window.localStorage,recoveryStorageKey,null)
    setSavedDraft(null)
  }
  const focusHeading=useRef<HTMLDivElement>(null)
  const shouldFocus=useRef(false)
  useEffect(()=>{if(shouldFocus.current){focusHeading.current?.focus();shouldFocus.current=false}},[view])
  useEffect(()=>{if(view==='training'&&sessionDate!==date)setPaused(true)},[view,sessionDate,date])
  const training=view==='training'&&!readOnly
  useEffect(()=>{onTrainingChange?.(training);return ()=>onTrainingChange?.(false)},[training,onTrainingChange])
  const move=(to:View)=>{shouldFocus.current=true;setView(to);if(to!=='setup')setConfirmProgramme(false);setFeedback('');setError('')}
  const datum=(d:string)=>days.find(x=>x.date===d)
  const importedDays=useMemo(()=>new Map(importedProgramme?projectProgrammeImport(importedProgramme.programme,importedProgramme.startDate).map(day=>[day.date,day]):[]),[importedProgramme])
  const last=(d:string)=>[...logs].reverse().find(x=>x.date===d)
  const isBlocked=(d:string)=>safetyBlocks.includes(d)||stopped.includes(d)||logs.some(log=>log.date===d&&log.outcome==='stopped')
  const forDate=(d:string)=>{
    const native=nativePlan&&linkedNativeWorkout(nativePlan,d)
    const entry=datum(d), imported=importedDays.get(d), blocked=isBlocked(d)
    const log=native?[...logs].reverse().find(l=>l.date===d&&(l.name===native.label||l.outcome==='stopped')):last(d)
    const name=native?(native.kind==='rest'?null:native.label):entry?.workout??log?.name??null
    const snapshot=scheduledWorkouts.find(workout=>workout.date===d&&workout.name===name)
    const status=displayStatus(log,logStatus(log,!!entry?.workout||native?.kind==='session',!!entry||!!native,blocked))
    return {entry,name,log,snapshot,imported,native,guide:nativePlan||snapshot||imported?null:guideFor(name),guarded:stopBlocks(log,blocked),
      status:!log&&!blocked&&(native?.kind??imported?.kind)==='recreation'?'Recreation':!log&&!blocked&&(native?.kind??imported?.kind)==='recovery'?'Recovery':status}
  }
  const hasSavedResult=savedDraft&&logs.some(log=>log.id===savedDraft.anchor.id)
  const pendingStop=savedDraft?.submission?.outcome==='stopped'
  const recoverable=savedDraft&&!hasSavedResult&&(pendingStop||!isBlocked(savedDraft.anchor.date))?savedDraft:null
  function restoreWorkout(){
    if(!recoverable||readOnly||(nativePlan&&!canWriteJournal)||pending||write.current)return
    const {anchor,session:restored,submission}=recoverable
    retry.current=submission
    setSession(restored);setSessionAnchor(anchor);setPaused(true);setConfirmExit(false)
    setCustomActive(null);setOpenedLogId(null);onDateChange(anchor.date)
    if(submission?.outcome==='stopped'){
      setStopped(previous=>previous.includes(anchor.date)?previous:[...previous,anchor.date])
      blockDate?.(anchor.date)
    }
    move('training')
  }
  const baseline=forDate(date)
  const dateSnapshot=scheduledWorkouts.find(workout=>workout.date===date)
  const opened=openedLogId?logs.find(log=>log.id===openedLogId):undefined
  const customLog=customActive?[...logs].reverse().find(log=>log.date===date&&log.name===customActive.name):undefined
  const focusedLog=opened??customLog
  const current=opened?{...baseline,name:opened.name,guide:nativePlan?null:guideFor(opened.name),log:opened,guarded:stopBlocks(opened,isBlocked(date)),status:displayStatus(opened,logStatus(opened,true,true,isBlocked(date)))}:customActive?{...baseline,name:customActive.name,guide:null,log:focusedLog,guarded:baseline.guarded||stopBlocks(focusedLog,false),status:displayStatus(focusedLog,logStatus(focusedLog,true,true,baseline.guarded))}:baseline
  function select(d:string) {
    if(!validDay(d)||pending)return
    if(d!==date){setSession(blankSession());setEditing(false);setConfirmDelete(false);setFeedback('');setError('');retry.current=null}
    onDateChange(d)
  }
  function openDate(d:string, to:View='detail', actualId:string|null=null) {if(view==='week'||view==='atelier')setDetailOrigin(view);setCustomActive(null);setOpenedLogId(actualId);select(d);move(to)}
  function browseWeek(d:string){if(validDay(d))setWeek(monday(d))}
  function openWeekDay(d:string){if(!validDay(d)||pending)return;browseWeek(d);openDate(d);setDetailOrigin('week')}
  function revise(patch:Partial<SessionDraft>){
    const next={...session,...patch}
    if(view==='training'){
      if(patch.load!==undefined&&parseLoad(patch.load)!==undefined)next.lastValidLoad=patch.load
      if(patch.actuals)next.lastValidActuals=Object.fromEntries(Object.entries(patch.actuals).map(([id,row])=>[id,lastValidActual(row,session.lastValidActuals?.[id])]))
    }
    setSession(next)
    if(sessionAnchor&&view==='training')persistDraft(sessionAnchor,next)
    setError('')
  }
  async function confirmProgrammeActivation(){
    if(!testProgrammeTools||!activateProgramme||programme||readOnly||write.current)return
    write.current=true;setPending(true);setError('');setFeedback('')
    try{await activateProgramme();setConfirmProgramme(false);setFeedback('Programme activated.')}
    catch{setError('Programme could not be activated. Existing records haven’t changed.')}
    finally{write.current=false;setPending(false)}
  }
  function togglePlan(){setCustomActive(null);setOpenedLogId(null);move('week');setWeek(monday(date))}
  const activeExercises=customActive?.exercises??(dateSnapshot&&dateSnapshot.name===current.name?dateSnapshot.exercises:undefined)
  const activeGuide=activeExercises?null:current.guide
  const activeImported=canRunImported&&recoveryStorageKey&&!customActive&&!opened?importedGuidance(current.imported):null
  const activeNative=useMemo(()=>!customActive&&!opened?nativeFitnessGuidance(nativePlan,date):null,[nativePlan,date,customActive,opened])
  const authored=activeNative??activeImported
  const plannedMovements=authored?.movements??activeGuide?.movements??activeExercises?.map((name,index)=>({id:`custom-${index}`,name,target:'',cue:''}))??[]
  const movements=sessionAnchor?.movements??plannedMovements
  const partialExercises=movements.flatMap(({id,name})=>{
    const row=session.actuals[id]
    const actual=asActual(lastValidActual(row??blankActual(name),session.lastValidActuals?.[id]))
    return hasActual(actual)||session.states[id]==='done'?[actual]:[]
  })
  const currentLoad=parseLoad(session.load)
  const partialLoad=currentLoad===undefined?(parseLoad(session.lastValidLoad??'')??null):currentLoad
  const invalidPartial=currentLoad===undefined||Object.values(session.actuals).some(invalidActual)
  const hasPartial=partialExercises.length>0||partialLoad!==null
  const startAllowed=!readOnly && canWriteJournal && (!nativePlan || !!activeNative || !!activeExercises) && (!current.imported || !!activeImported) && !!current.name && !current.guarded && !pending && !current.log && !recoverable
  function begin() {
    if(!startAllowed)return
    if(!current.name)return
    const anchor={id:crypto.randomUUID(),date,name:current.name,movements:plannedMovements,guided:!!(activeGuide||authored),...(authored?{importedOccurrenceId:authored.occurrenceId}:{})}
    const next:SessionDraft={...blankSession(),phase:activeGuide||authored?.warmup.length?'warmup':'main'}
    retry.current=null;persistDraft(anchor,next)
    setSession(next);setSessionAnchor(anchor);setPaused(false);setConfirmExit(false);move('training')
  }
  function exit() {
    if(pending||write.current)return
    if(hasPartial){void record('skipped');return}
    retry.current=null;clearDraft();setSession(blankSession());setSessionAnchor(null);setPaused(false);setConfirmExit(false);if(sessionDate&&sessionDate!==date)onDateChange(sessionDate);move('detail')
  }
  async function record(outcome:WorkoutLog['outcome'], editingLog?:WorkoutLog, explicit?:WorkoutLog) {
    const partial=view==='training'&&(outcome==='stopped'||outcome==='skipped')
    const anchored=view==='training'?sessionAnchor:null
    if(view==='training'&&((sessionDate!==date&&!partial)||((paused||confirmExit)&&!partial&&!explicit)))return
    const targetDate=anchored?.date??editingLog?.date??date
    if(readOnly||write.current||((anchored?isBlocked(targetDate):current.guarded)&&outcome!=='stopped'))return
    if(anchored&&explicit&&(explicit.date!==anchored.date||explicit.name!==anchored.name||explicit.id!==anchored.id))return
    const name=anchored?.name??editingLog?.name??current.name??(outcome==='recovery_chosen'?'Recovery': 'Workout')
    const load=partial?partialLoad:(outcome==='completed'||outcome==='modified'||outcome==='skipped')?parseLoad(session.load):null
    if(load===undefined&&!explicit){setError(limitsHelp);return}
    const old=retry.current
    const id=editingLog?.id??anchored?.id??(old?.date===targetDate&&old?.name===name&&old?.outcome===outcome?old.id:crypto.randomUUID())
    const details=editingLog
      ? (editingLog.exercises??[]).map((actual,index)=>session.actuals[historyExerciseKey(index)]??asDraft(actual))
      : anchored?.importedOccurrenceId?.startsWith('native-')
        ? anchored.movements.flatMap(({id,name})=>{const row=session.actuals[id];return row&&(invalidActual(row)||hasActual(asActual(row)))?[row]:session.states[id]==='done'?[blankActual(name)]:[]})
        : Object.values(session.actuals).filter(row=>row.sets!==''||row.reps!==''||row.loadKg!=='')
    if(details.some(invalidActual)&&!explicit&&!partial&&outcome!=='stopped'){setError(limitsHelp);return}
    const exercises=partial?partialExercises:(outcome==='completed'||outcome==='modified'||outcome==='skipped')?details.map(asActual):undefined
    const submitted=explicit??(anchored&&old?.id===id&&old.outcome===outcome?old:undefined)
    // Preserve a legacy retry in browser storage, but never send a payload that
    // the Sheets contract cannot represent. Safety-stop retries use valid data.
    const invalidLegacy=!!submitted&&(submitted.loadKg!==null&&submitted.loadKg>WORKOUT_ACTUAL_MAX.loadKg||
      submitted.exercises?.some(row=>invalidActual(asDraft(row))))
    if(invalidLegacy&&outcome!=='stopped'){retry.current=null;if(anchored)persistDraft(anchored,session,null);setError(limitsHelp);return}
    const log=(!invalidLegacy&&submitted)||{id,date:targetDate,name,outcome,loadKg:load??null,...(exercises?.length?{exercises}: {})}
    if(outcome==='stopped'){setPaused(true);setConfirmExit(false);setStopped(previous=>previous.includes(targetDate)?previous:[...previous,targetDate]);blockDate?.(targetDate)}
    retry.current=log;if(anchored)persistDraft(anchored,session,log);write.current=true;setPending(true);setError('');setFeedback('')
    try{await saveWorkout(log);if(anchored)onDateChange(targetDate);setOpenedLogId(log.id);retry.current=null;setEditing(false);setConfirmDelete(false);move('detail');setSessionAnchor(null);if(anchored)clearDraft();setConfirmExit(false);setFeedback(outcome==='stopped'?'Stop recorded.':partial?'Workout ended early. Activity saved.':'Workout record saved.');if(partial&&invalidPartial)setError('Any invalid edits were not saved. Earlier valid entries were kept.')}
    catch{if(anchored)setPaused(true);setError(outcome==='stopped'?'The session is blocked, but the stop was not saved. Retry before leaving this screen.':'Could not save the workout record. Retry to save the same record.')}
    finally{write.current=false;setPending(false)}
  }
  async function deleteLog(log:WorkoutLog){
    if(readOnly||write.current||log.outcome==='stopped')return
    write.current=true;setPending(true);setError('')
    try{await removeWorkout(log.id);setOpenedLogId(null);setConfirmDelete(false);setEditing(false);setFeedback('Workout record removed.')}
    catch{setError('Could not remove this record. It was not changed.')}
    finally{write.current=false;setPending(false)}
  }
  const exitConfirmation=confirmExit&&<section className="fit-note" aria-label="Confirm workout exit"><h2>{hasPartial?'End this workout?':'Exit without saving?'}</h2><p>{hasPartial?'Entered activity will be saved without marking this workout complete.':'There is no activity to save. Existing records won’t change.'}</p><div className="fit-actions"><Primary disabled={pending} onClick={exit}>Confirm exit</Primary><LinkButton disabled={pending} onClick={()=>setConfirmExit(false)}>Keep workout</LinkButton></div></section>
  const title=(name:string)=><h1>{name}</h1>
  const backChevron=<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m15 18-6-6 6-6"/></svg>
  const heading=(name:string, back:View|'direct'='atelier')=>{
    const backLabel=back==='direct'?directBackLabel:back==='week'?'Back to week':back==='custom'?'Back to My workouts':back==='detail'?'Back to workout':'Back to Fitness'
    return <div className="fit-mast">{(back!=='detail'||view!=='training')&&<button className="fit-small fit-back" type="button" aria-label={backLabel} onClick={()=>{if(back==='direct')onBackFromDirect?.();else move(back)}}>{backChevron}</button>}<span>{name}</span></div>
  }
  const choose=(d:string)=>{const info=forDate(d);return info.status==='Stopped'?'View safety status':info.log?'View workout record':info.native?(info.native.kind==='rest'?'View rest day':'View workout'):info.imported?'View training day':info.name?'View workout':info.entry?'View recovery':'Choose training day'}
  const hero=(d:string, weekly=false)=>{
    const info=forDate(d), label=info.status==='Stopped'?'Session stopped':info.name??info.native?.label??(info.imported?.kind==='recreation'?'Recreation day.':info.imported?.kind==='recovery'?'Recovery day.':info.entry?'Space to recover.':days.length?'No workout planned.':'Make time to move.')
    const kind=weekly?info.guarded||!info.name?'recovery':/walk/i.test(info.name)?'cardio':/mobility/i.test(info.name)?'mobility':'strength':'atelier'
    return <section className="fit-feature"><div><p className="fit-kicker">{weekly?info.status:<>{d===baseToday?'Today · ':''}{readable(d)} · {info.status}</>}</p>{weekly?<h2>{label}</h2>:title(label)}
    <p>{info.guarded?'This session can’t be started or resumed.':info.native?(nativePlan?.name??'From your training plan.'):info.imported?'From your training plan.':info.guide?info.guide.length+' min · '+info.guide.movements.length+' movements':info.snapshot?info.snapshot.exercises.length+' exercises · Scheduled custom workout':info.entry?'Plan space for recovery.':days.length?'Browse your training week to see the rest of your plan.':'Nothing is scheduled yet.'}</p>
    <div className="fit-actions">{info.guarded||info.log||info.entry||info.native?<Primary onClick={()=>openDate(d)}>{choose(d)}</Primary>:days.length||nativePlan?<Primary onClick={togglePlan}>Find a training day</Primary>:null}</div></div>
    <Photo key={kind} kind={kind} className={weekly?'fit-week-photo':'fit-portrait'}/>
    </section>
  }
  const previous=current.name?[...logs].filter(x=>x.date<date&&x.name===current.name&&x.outcome==='completed'&&x.loadKg!==null).sort((a,b)=>b.date.localeCompare(a.date))[0]:undefined
  const workoutName=(view==='training'?sessionAnchor?.name:null)??current.name??'Recovery'
  const importedRun=sessionAnchor?.importedOccurrenceId?importedGuidance(importedDays.get(sessionAnchor.date)):null
  const trainingImported=importedRun?.occurrenceId===sessionAnchor?.importedOccurrenceId?importedRun:null
  const nativeRun=useMemo(()=>sessionAnchor?.importedOccurrenceId?.startsWith('native-')?nativeFitnessGuidance(nativePlan,sessionAnchor.date):null,[nativePlan,sessionAnchor])
  const trainingNative=nativeRun?.occurrenceId===sessionAnchor?.importedOccurrenceId?nativeRun:null
  const importedMissing=!!sessionAnchor?.importedOccurrenceId&&!trainingImported&&!trainingNative
  const trainingGuide=sessionAnchor?.guided&&!sessionAnchor.importedOccurrenceId?guideFor(workoutName):null
  function openComposer(existing?:CustomWorkout){
    if(readOnly)return
    setCustomEditing(existing?.id??null);setCustomName(existing?.name??'');setCustomItems(existing?.exercises??[]);move('composer')
  }
  async function persistComposer() {
    if(readOnly||!saveCustomWorkouts||write.current)return
    const name=customName.trim()
    if(!name||!customItems.length){setError('Name this workout and add at least one exercise.');return}
    if(customWorkouts.some(workout=>workout.id!==customEditing&&workout.name.toLowerCase()===name.toLowerCase())){setError('That name is already used by a saved workout.');return}
    const next={id:customEditing??crypto.randomUUID(),name,exercises:customItems.slice()}
    write.current=true;setPending(true);setError('')
    try{await saveCustomWorkouts(customEditing?customWorkouts.map(x=>x.id===customEditing?next:x):[...customWorkouts,next]);move('custom');setFeedback('Custom workout saved.')}
    catch{setError('Could not save this workout. The editor is still open.')}
    finally{write.current=false;setPending(false)}
  }
  const scheduleDays=days.filter(d=>d.date>baseToday&&!importedDays.has(d.date)&&!scheduledWorkouts.some(workout=>workout.date===d.date)&&!logs.some(log=>log.date===d.date)&&!isBlocked(d.date)).sort((a,b)=>a.date.localeCompare(b.date))
  async function placeCustom(){
    const saved=customWorkouts.find(item=>item.id===scheduleTarget?.id)
    if(readOnly||write.current||!scheduleCustom||!saved||!scheduleDays.some(d=>d.date===scheduleDate)){setError('Choose a future plan day without an actual record.');return}
    write.current=true;setPending(true);setError('');setFeedback('')
    try{await scheduleCustom(scheduleDate,saved);setScheduleTarget(null);setScheduleDate('');setFeedback('Workout scheduled for '+readable(scheduleDate)+'.')}
    catch{setError('Could not schedule this workout. The active plan was not confirmed changed.')}
    finally{write.current=false;setPending(false)}
  }
  function openCustom(workout:CustomWorkout) {setDetailOrigin(view==='custom'?'custom':'atelier');setOpenedLogId(null);setCustomActive(workout);setSession(blankSession());move('detail')}

  const savedPlanStart=nativePlan?.startDate??importedProgramme?.startDate??programme?.startDate
  const canSetUp=!readOnly&&testProgrammeTools
  const canManage=canSetUp||!!savedPlanStart||days.length>0
  const canCreate=!readOnly&&!!saveCustomWorkouts
  const journalRecords=logs.filter(log=>log.date===date&&log.id!==current.log?.id)

  return <div ref={focusHeading} className="fit-shell" tabIndex={-1}>
  {recoverable&&!training&&<section className="fit-note" aria-label="Saved workout">
    <h2>{pendingStop?'A safety stop needs saving':'An unfinished workout is saved'}</h2>
    <p>{recoverable.anchor.name} · {readable(recoverable.anchor.date)}</p>
    <Primary disabled={nativePlan&&!canWriteJournal} onClick={restoreWorkout}>{pendingStop?'Review unsaved stop':'Open saved workout'}</Primary>
  </section>}
  {recoveryUnavailable&&training&&<p className="fit-note" role="status">Workout recovery is unavailable on this device.</p>}
  {feedback&&<p role="status" className="fit-message">{feedback}</p>}
  {error&&<p role="alert" className="fit-error">{error}</p>}
  {view==='atelier'&&<>
    <div className="fit-mast fit-atelier-mast"><span>Fitness Atelier</span>
      <MonthPicker week={monday(date)} selected={date} today={baseToday} disabled={pending}
        triggerLabel="Training calendar" status={day=>forDate(day).status} onSelect={openWeekDay} onCurrentWeek={()=>{browseWeek(baseToday);select(baseToday);move('week')}}/>
    </div>
    {hero(date)}
    {nativePlan&&<section className="fit-week" aria-label="This training week"><h2>Training week</h2><p>{weekCaption(monday(date))}</p><div className="fit-weekdates" role="group" aria-label="Choose a training day">{Array.from({length:7},(_,i)=>addDays(monday(date),i)).map(d=>{const {status}=forDate(d);return <button type="button" key={d} aria-current={d===baseToday?'date':undefined} aria-pressed={d===date} aria-label={readable(d)+', '+status+(d===baseToday?', today':'')} onClick={()=>openWeekDay(d)}>{dateFmt(d,{weekday:'short'})}<b>{Number(d.slice(-2))}</b><span aria-hidden="true">{trainingDayMark(status)}</span></button>})}</div></section>}
    {(nativePlan||days.length>0||logs.length>0)&&<section className="fit-landing-plan" aria-label="Training programme">
      <div><h2>Training plan</h2>
        <p>{nativePlan?nativePlan.name+' · Starts '+readable(nativePlan.startDate):importedProgramme?importedProgramme.programme.name+' · Starts '+readable(importedProgramme.startDate):programme?syntheticProgramme.name+' · Starts '+readable(programme.startDate):days.length?'See what’s planned and revisit your workout days.':'Revisit your recorded workout days.'}</p>
      </div>
      {canManage&&!nativePlan&&<button type="button" className="fit-small fit-plan-edit" aria-label="Programme settings" disabled={pending} onClick={()=>move('setup')}>
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"><path d="m4 16-.8 4.8 4.8-.8L19.4 8.6l-4-4L4 16Z"/><path d="m13.8 6.2 4 4"/></svg>
      </button>}
      <div className="fit-actions"><LinkButton disabled={pending} onClick={togglePlan}>View training week</LinkButton>
        {savedPlanStart&&monday(savedPlanStart)!==monday(date)&&<LinkButton disabled={pending} onClick={()=>{browseWeek(savedPlanStart);select(savedPlanStart);move('week')}}>Jump to programme start</LinkButton>}
      </div>
    </section>}
    {nativePlan&&<details className="fit-note"><summary>Programme details</summary><p style={{whiteSpace:'pre-line'}}>{nativePlan.summary}</p>{nativePlan.notes.map((note,i)=><details key={i}><summary>{note.heading}</summary><p style={{whiteSpace:'pre-line'}}>{note.text}</p></details>)}</details>}
    {firstUse&&<section className="fit-landing-plan" aria-label="Get started with Fitness">
      <div><h2>Make Fitness yours</h2><p>No training plan is linked yet. When one is linked, your schedule will appear here.{canCreate?' You can also create a workout of your own.':''}</p></div>
    </section>}
    {!days.length&&canSetUp&&!firstUse&&<section className="fit-landing-plan" aria-label="Get started"><div><h2>Find your starting point.</h2><p>Set up a training plan when you’re ready, or make a workout of your own.</p></div>
      <div className="fit-actions"><Primary disabled={pending} onClick={()=>move('setup')}>Set up my plan</Primary>{canCreate&&<LinkButton onClick={()=>openComposer()}>Create workout</LinkButton>}</div>
    </section>}
    {canCreate&&(days.length>0||customWorkouts.length>0||!canSetUp)&&<section className="fit-list fit-saved-workouts" aria-label="My workouts">
      <header><div><h2>My workouts</h2><p>{customWorkouts.length?'Your saved, reusable routines.':'Build a routine of your own.'}</p></div>
        {(days.length>0||!canSetUp)&&<LinkButton onClick={()=>openComposer()}>Create workout</LinkButton>}
      </header>
      {customWorkouts.map(workout=><div key={workout.id}><section><h3>{workout.name}</h3><p>{workout.exercises.length} {workout.exercises.length===1?'exercise':'exercises'}</p></section>
        <div className="fit-actions"><LinkButton onClick={()=>openCustom(workout)}>View workout</LinkButton><LinkButton onClick={()=>openComposer(workout)}>Edit workout</LinkButton>{scheduleCustom&&<LinkButton onClick={()=>{setScheduleTarget(workout);setScheduleDate(scheduleDays[0]?.date??'');move('custom')}}>Schedule workout</LinkButton>}</div></div>)}
    </section>}
  </>}
  {view==='setup'&&canManage&&<>
    {heading('Fitness Atelier')}
    <section className="fit-list" aria-label="Training programme"><h1>{days.length?'Programme settings':'Set up your plan'}</h1>
      {programme&&<p>{syntheticProgramme.name+' · Starts '+readable(programme.startDate)}</p>}
      {canSetUp&&activateProgramme&&!programme&&<section className="fit-plan-option"><h2>Studio Foundations</h2>
        <p>Try two fictional training weeks starting {readable(syntheticActivation.startDate)}. Your current plans and records stay as they are.</p>
        {confirmProgramme?<div className="fit-actions"><Primary disabled={pending} onClick={()=>void confirmProgrammeActivation()}>Confirm activation</Primary><LinkButton disabled={pending} onClick={()=>setConfirmProgramme(false)}>Cancel</LinkButton></div>:<LinkButton disabled={pending} onClick={()=>setConfirmProgramme(true)}>Review Studio Foundations</LinkButton>}
      </section>}
      {canSetUp&&(!!activateImportedProgramme||!!importedProgramme)&&<ProgrammeImportPreview defaultStartDate={sheetsPlanRehearsal?baseToday:addDays(baseToday,28)} sheetsRehearsal={sheetsPlanRehearsal} existingDates={new Set([
        ...days.map(day=>day.date),...logs.map(log=>log.date),...scheduledWorkouts.map(workout=>workout.date),...safetyBlocks,
      ])} active={importedProgramme} activate={activateImportedProgramme}
      onOpenWeek={startDate=>{select(startDate);browseWeek(startDate);move('week')}}/>}
      {importedProgramme&&!canSetUp&&<p>{importedProgramme.programme.name+' · Starts '+readable(importedProgramme.startDate)}</p>}
      {!canSetUp&&<><p>Your scheduled sessions are in the training calendar.</p><LinkButton onClick={togglePlan}>Open training week</LinkButton></>}
    </section>
  </>}
  {view==='week'&&<>
    {heading('Training calendar')}
    <div className="fit-week">
      {title('Training week.')}
      <div className="fit-week-controls" role="group" aria-label="Training week navigation">
        <button className="fit-small" type="button" aria-label="Previous week" disabled={!validDay(addDays(week,-7))} onClick={()=>browseWeek(addDays(week,-7))}>‹</button>
        <p className="fit-week-context" aria-live="polite">{weekCaption(week)}</p>
        <button className="fit-small" type="button" aria-label="Next week" disabled={!validDay(addDays(week,7))} onClick={()=>browseWeek(addDays(week,7))}>›</button>
        <MonthPicker week={week} selected={date} today={baseToday} disabled={pending}
          status={day=>forDate(day).status} onSelect={openWeekDay} onCurrentWeek={()=>browseWeek(baseToday)}/>
      </div>
      <div className="fit-weekdates" role="group" aria-label="Choose a training day">{Array.from({length:7},(_,i)=>addDays(week,i)).map(d=>{const {status}=forDate(d);const mark=trainingDayMark(status);return <button type="button" key={d} aria-current={d===baseToday?'date':undefined} aria-pressed={d===date} aria-label={readable(d)+', '+status+(d===baseToday?', today':'')} onClick={()=>openWeekDay(d)}>{dateFmt(d,{weekday:'short'})}<b>{Number(d.slice(-2))}</b><span aria-hidden="true">{mark}</span></button>})}</div>
    </div>
    {monday(date)===week&&hero(date,true)}
    <section className="fit-list"><h2>Upcoming</h2>{Array.from({length:7},(_,i)=>addDays(week,i)).filter(d=>d>date).map(d=><div key={d}><section><time dateTime={d}>{readable(d)}</time><p>{forDate(d).name??forDate(d).native?.label??forDate(d).status}</p></section><button type="button" className="fit-week-open" aria-label={'Open '+readable(d)+', '+forDate(d).status} onClick={()=>openWeekDay(d)}>Open</button></div>)}</section>
  </>}
  {view==='detail'&&<>
    {heading('Workout guide',detailOrigin)}
    <section className="fit-compact workout-header"><div><p className="fit-kicker">{nativePlan?readable(date)+' · ':''}{current.status}</p>{title(current.guarded?'Session stopped':current.name??current.native?.label??(current.imported?.kind==='recreation'?'Recreation day.':current.imported?.kind==='recovery'?'Recovery day.':current.entry?'Rest and recovery.':'No workout planned.'))}
    {activeNative?<p>{activeNative.main.length} {activeNative.main.length===1?'exercise':'exercises'}</p>:activeGuide?<p>{activeGuide.length} min · {activeGuide.movements.length} movements</p>:activeExercises?<p>{activeExercises.length} exercises</p>:null}</div>
    <Photo key={current.guarded?'recovery':/walk/i.test(workoutName)?'cardio':'strength'} kind={current.guarded?'recovery':/walk/i.test(workoutName)?'cardio':'strength'} className="fit-detail-photo workout-header-media"/></section>
    {current.guarded?<section className="fit-stop" aria-label="Workout safety"><h2>Safety comes first.</h2><p>This session cannot be restarted or replaced. If you have a real emergency, contact local emergency services.</p>{current.log?.outcome==='stopped'&&(current.log.exercises?.length||current.log.loadKg!==null)?<div><h3>Activity saved before stopping</h3>{current.log.loadKg!==null&&<p>{current.log.loadKg} kg recorded</p>}<ul>{current.log.exercises?.map((actual,index)=><li key={index}>{actual.name}{actualSummary(actual)?` · ${actualSummary(actual)}`:''}</li>)}</ul></div>:null}{!readOnly&&retry.current?.outcome==='stopped'&&<Primary disabled={pending} onClick={()=>{if(retry.current)void record('stopped',undefined,retry.current)}}>Retry saving stop</Primary>}</section>:
    current.log?<section><h2>Workout record</h2><p>{current.status} · {current.log.loadKg===null?'Load not recorded':current.log.loadKg+' kg recorded'}</p>
      {!!current.log.exercises?.length&&<ul>{current.log.exercises.map((e,i)=><li key={i}>{e.name} · {e.sets===null?'Sets not recorded':e.sets+' sets'} · {e.reps===null?'Reps not recorded':e.reps+' reps'} · {e.loadKg===null?'Load not recorded':e.loadKg+' kg'}</li>)}</ul>}
      {!readOnly&&!current.log.id.startsWith('legacy-')&&(editing?<form className="fit-list" noValidate onSubmit={e=>{e.preventDefault();void record(current.log!.outcome,current.log)}}>
        <label>Optional session load (kg)<input type="number" min="0" max={WORKOUT_ACTUAL_MAX.loadKg} step="any" value={session.load} onChange={e=>revise({load:actualInputValue(e.currentTarget)})}/></label>
        {!!current.log.exercises?.length&&<><h3>Recorded exercises</h3><p className="fit-legend">Leave a field empty if it was not recorded. Zero is saved as zero.</p>{current.log.exercises.map((actual,index)=>{
          const key=historyExerciseKey(index)
          const entry=session.actuals[key]??asDraft(actual)
          return <fieldset className="fit-record-exercise" key={key} disabled={pending}><legend>{actual.name}</legend><div className="fit-actions">{exerciseFields.map(field=><label key={field}>{exerciseLabel[field]}<input type="number" min="0" max={WORKOUT_ACTUAL_MAX[field]} step={field==='loadKg'?'any':'1'} value={entry[field]} onChange={e=>revise({actuals:{...session.actuals,[key]:{...entry,[field]:actualInputValue(e.currentTarget)}}})}/></label>)}</div></fieldset>
        })}</>}
        <div className="fit-actions"><button className="fit-primary" type="submit" disabled={pending}>Save changes</button><LinkButton disabled={pending} onClick={()=>{setEditing(false);setError('')}}>Cancel edit</LinkButton></div>
      </form>:
      <div className="fit-actions">{(current.log.outcome==='completed'||current.log.outcome==='modified'||current.status==='Ended early')&&<LinkButton onClick={()=>{revise({load:current.log?.loadKg?.toString()??'',actuals:{}});setConfirmDelete(false);setEditing(true)}}>{current.log.exercises?.length?'Edit workout record':'Edit recorded load'}</LinkButton>}
      {!confirmDelete?<LinkButton onClick={()=>setConfirmDelete(true)}>Delete workout record</LinkButton>:<><Primary disabled={pending} onClick={()=>void deleteLog(current.log!)}>Confirm delete</Primary><LinkButton onClick={()=>setConfirmDelete(false)}>Cancel delete</LinkButton></>}</div>)}</section>:
    current.native&&nativePlan?<section className="fit-list" aria-label="Scheduled workout overview">
      <p className="fit-kicker">Week {Math.floor((nativePlanDayIndex(nativePlan,date)??0)/7)+1} of {nativePlan.weekCount}</p>
      {activeNative?<>
        {!!activeNative.warmup.length&&<details><summary>Warm-up</summary><NativeStage steps={activeNative.warmup}/></details>}
        <h2>Your exercises</h2><ol className="fit-exercise-list" role="list">{activeNative.main.map((step,i)=><li key={i}><details><summary className="fit-exercise-row"><span className="fit-exercise-number" aria-hidden="true">{i+1}</span><span className="fit-exercise-name">{step.name}{nativePrescription(step)&&<small>{nativePrescription(step)}</small>}</span><svg className="fit-exercise-chevron" aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6"/></svg></summary><p style={{whiteSpace:'pre-line'}}>{step.instruction}</p></details></li>)}</ol>
        {!!activeNative.cooldown.length&&<details><summary>Cooldown and stretching</summary><NativeStage steps={activeNative.cooldown}/></details>}
        {!readOnly&&canWriteJournal?<div className="fit-actions fit-bottom-action"><Primary disabled={!startAllowed} onClick={begin}>Begin workout</Primary></div>:onConnectJournal&&<div className="fit-actions fit-bottom-action"><Primary onClick={onConnectJournal}>Connect your journal to log workouts</Primary></div>}
      </>:current.native.kind==='rest'?<p>No workout is scheduled for this day.</p>:null}
      {!!current.native.notes.length&&<details><summary>Session notes</summary>{current.native.notes.map((note,i)=><p key={i}>{note}</p>)}</details>}
    </section>:
    nativePlan&&!current.name?<p>No workout is scheduled for this date.</p>:
    current.imported?<section className="fit-note" aria-label="Imported schedule day">
      <h2>Your programme</h2>
      <p>Authored week {current.imported.week}, day {current.imported.day}. {activeImported?' Follow the guided steps when you’re ready.':' No guided workout is available for this day.'}</p>
      {current.imported.template&&<ImportedProgrammeSteps template={current.imported.template}/>}
      {activeImported&&<div className="fit-actions fit-bottom-action"><Primary disabled={!startAllowed} onClick={begin}>Begin workout</Primary>
        <LinkButton disabled={pending} onClick={()=>void record('stopped')}>Safety stop</LinkButton></div>}
    </section>:
    <>
      {activeGuide&&<><section className="fit-objective"><p>{activeGuide.focus}</p>{!!activeGuide.muscles.length&&<details><summary>{activeGuide.muscles.join(' · ')}</summary><p>These are example muscle groups. Illustrated anatomical references are pending review.</p></details>}</section>
      <section className="fit-list"><details><summary>Warm-up</summary><p>{activeGuide.warmup}</p></details><h2>Your exercises</h2><ol className="fit-exercise-list" role="list">{activeGuide.movements.map((m,i)=><li key={m.id}><details><summary className="fit-exercise-row"><span className="fit-exercise-number" aria-hidden="true">{i+1}</span><span className="fit-exercise-name">{m.name}<small>{m.target}</small></span><svg className="fit-exercise-chevron" aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6"/></svg></summary><p>{m.cue}</p></details></li>)}</ol><details><summary>Cooldown</summary><CooldownGuide steps={activeGuide.cooldown}/></details></section></>}
      {activeExercises&&!activeGuide&&<section className="fit-list"><h2>Your exercises</h2><ol>{activeExercises.map((name,i)=><li key={i}>{name}</li>)}</ol><p>{customActive?'This is a saved routine, separate from your active plan.':'This is the exercise snapshot saved when this workout was scheduled.'}</p></section>}
      {!readOnly&&session.rest&&<section className="fit-note"><h2>Intentional recovery</h2><p>Rest today without rescheduling or adding a make-up workout.</p><div className="fit-actions"><Primary disabled={pending} onClick={()=>void record('recovery_chosen')}>Confirm rest</Primary><LinkButton disabled={pending} onClick={()=>revise({rest:false})}>Cancel rest</LinkButton></div></section>}
      {!readOnly&&<div className="fit-actions fit-bottom-action">{current.name&&<Primary disabled={!startAllowed} onClick={begin}>Begin workout</Primary>}<LinkButton disabled={pending} onClick={()=>revise({rest:true})}>Choose rest</LinkButton>{current.name&&<LinkButton disabled={pending} onClick={()=>void record('stopped')}>Safety stop</LinkButton>}</div>}
    </>}
    {!!journalRecords.length&&<section className="fit-list" aria-label="Other records for this day"><h2>Other records for this day</h2>
      {journalRecords.map(log=><div key={log.id}><section><h3>{log.name}</h3><p>{displayStatus(log,logStatus(log,false,false))}</p></section>
        <LinkButton onClick={()=>openDate(log.date,'detail',log.id)}>View record</LinkButton></div>)}
    </section>}
  </>}
  {view==='training'&&readOnly&&heading('Workout preview','detail')}
  {view==='training'&&!readOnly&&<>
    {heading(paused?'Paused':'In session','detail')}{sessionDate===date&&title(workoutName)}
    {sessionDate!==date?<section className={sessionDate&&isBlocked(sessionDate)?'fit-stop':'fit-note'}>
      {sessionDate&&isBlocked(sessionDate)?<>
        <h2>Session stopped.</h2><p>Restart and completion are unavailable for the original session.</p>
        {retry.current?.outcome==='stopped'&&<Primary disabled={pending} onClick={()=>{if(retry.current)void record('stopped',undefined,retry.current)}}>Retry saving stop</Primary>}
      </>:<>
        <h2>Workout paused.</h2><p>The selected date changed. Return to the session date before continuing. A safety stop still applies to the original workout.</p>
        <div className="fit-actions">
          {sessionDate&&<Primary disabled={pending} onClick={()=>{setPaused(true);onDateChange(sessionDate)}}>Return to workout date</Primary>}
          <LinkButton disabled={pending} onClick={()=>setConfirmExit(true)}>Exit workout</LinkButton>
          <LinkButton disabled={pending} onClick={()=>void record('stopped')}>Safety stop</LinkButton>
        </div>
        {exitConfirmation}
      </>}
    </section>:
    current.guarded?<section className="fit-stop"><h2>Session stopped.</h2><p>Restart and completion are unavailable.</p>{!readOnly&&retry.current?.outcome==='stopped'&&<Primary disabled={pending} onClick={()=>{if(retry.current)void record('stopped',undefined,retry.current)}}>Retry saving stop</Primary>}</section>:
    <>
      {importedMissing?<section className="fit-note"><h2>Imported workout unavailable</h2><p>The original plan cannot be restored. You can safely exit or stop; do not continue this session.</p></section>:paused?<section className="fit-note"><h2>Workout paused.</h2><p>Resume only when you are ready. If it does not feel safe to continue, use Safety stop.</p></section>:<>
      {session.phase==='main'&&(()=>{const movement=movements[session.step];const importedStep=trainingImported?.main[session.step];const nativeStep=trainingNative?.main[session.step];const previousMovement=movement&&!trainingImported&&!trainingNative?previousExerciseActual(logs,date,workoutName,movement.name):undefined;return movement&&<section className="fit-list"><p className="fit-kicker">Exercise {session.step+1} of {movements.length}</p><h2>{movement.name}</h2>{importedStep&&<><p>{describePrescription(importedStep)}</p>
        {!!importedStep.primaryMuscles?.length&&<p>Primary muscles: {importedStep.primaryMuscles.join(', ')}</p>}
        {!!importedStep.secondaryMuscles?.length&&<p>Secondary muscles: {importedStep.secondaryMuscles.join(', ')}</p>}
        {(importedStep.technique||!!importedStep.alternatives?.length)&&<details><summary>Movement guidance</summary>
          {importedStep.technique&&<p>{importedStep.technique}</p>}
          {!!importedStep.alternatives?.length&&<p>Authored alternatives (not automatic substitutions): {importedStep.alternatives.join(', ')}</p>}</details>}</>}
        {nativeStep&&<>{nativePrescription(nativeStep)&&<p>{nativePrescription(nativeStep)}</p>}<p style={{whiteSpace:'pre-line'}}>{nativeStep.instruction}</p></>}
        {movement.target&&<p>{movement.target}</p>}{movement.cue&&<details><summary>Movement guidance</summary><p>{movement.cue}</p></details>}<p className="fit-legend">Record sets, reps or load only if you want to keep them.</p><div className="fit-actions"><LinkButton onClick={()=>revise({states:{...session.states,[movement.id]:'done'}})}>Check off exercise</LinkButton><LinkButton onClick={()=>revise({states:{...session.states,[movement.id]:'skipped'}})}>Skip exercise</LinkButton></div><p role="status">{session.states[movement.id]==='done'?'Exercise checked off.':session.states[movement.id]==='skipped'?'Exercise skipped.':''}</p><details><summary>Record exercise details</summary>
      {previousMovement&&<div><p>Last comparable entry: {actualSummary(previousMovement.actual)} on {readable(previousMovement.date)}.</p><LinkButton onClick={()=>{const {actual}=previousMovement;revise({actuals:{...session.actuals,[movement.id]:{name:movement.name,sets:actual.sets?.toString()??'',reps:actual.reps?.toString()??'',loadKg:actual.loadKg?.toString()??''}}})}}>Copy previous values into this entry</LinkButton><p className="fit-legend">Check these values before finishing. They are saved with your workout record.</p></div>}
      <div className="fit-actions">{(['sets','reps','loadKg'] as const).map(field=>{const entry=session.actuals[movement.id]??{name:movement.name,sets:'',reps:'',loadKg:''};return <label key={field}>{field==='sets'?'Actual sets':field==='reps'?'Actual reps':'Actual load (kg)'}<input type="number" min="0" max={WORKOUT_ACTUAL_MAX[field]} step={field==='loadKg'?'any':'1'} value={entry[field]} onChange={e=>revise({actuals:{...session.actuals,[movement.id]:{...entry,[field]:actualInputValue(e.currentTarget)}}})}/></label>})}</div></details><div className="fit-actions"><LinkButton disabled={!session.step} onClick={()=>revise({step:session.step-1})}>Previous exercise</LinkButton><LinkButton disabled={session.step>=movements.length-1} onClick={()=>revise({step:session.step+1})}>Next exercise</LinkButton></div></section>})()}
      {trainingNative&&session.phase==='warmup'&&<section className="fit-list"><h2>Warm-up</h2><NativeStage steps={trainingNative.warmup}/><Primary onClick={()=>revise({phase:'main'})}>Start main workout</Primary></section>}
      {trainingNative&&session.phase==='main'&&<div className="fit-actions">
        {!!trainingNative.warmup.length&&<LinkButton onClick={()=>revise({phase:'warmup'})}>Back to warm-up</LinkButton>}
        {!!trainingNative.cooldown.length&&<Primary onClick={()=>revise({phase:'cooldown'})}>Go to cooldown</Primary>}</div>}
      {trainingNative&&session.phase==='cooldown'&&<section className="fit-list"><h2>Cooldown and stretching</h2><NativeStage steps={trainingNative.cooldown}/><LinkButton onClick={()=>revise({phase:'main'})}>Back to main workout</LinkButton></section>}
      {trainingImported&&session.phase==='warmup'&&<section className="fit-list"><h2>Warm-up</h2><ImportedStage steps={trainingImported.warmup}/><Primary onClick={()=>revise({phase:'main'})}>Start main workout</Primary></section>}
      {trainingImported&&session.phase==='main'&&<div className="fit-actions">
        {!!trainingImported.warmup.length&&<LinkButton onClick={()=>revise({phase:'warmup'})}>Back to warm-up</LinkButton>}
        {!!trainingImported.cooldown.length&&<LinkButton onClick={()=>revise({phase:'cooldown'})}>Go to cooldown</LinkButton>}</div>}
      {trainingImported&&session.phase==='cooldown'&&<section className="fit-list"><h2>Cooldown</h2><ImportedStage steps={trainingImported.cooldown}/><LinkButton onClick={()=>revise({phase:'main'})}>Back to main workout</LinkButton></section>}
      {trainingGuide&&session.phase==='warmup'&&<section className="fit-list"><h2>Warm-up</h2><p>{trainingGuide.warmup}</p><Primary onClick={()=>revise({phase:'main'})}>Start main workout</Primary></section>}
      {session.phase==='main'&&movements.length>1&&<details className="fit-note"><summary>Exercise list</summary><ol>{movements.map((movement,index)=><li key={movement.id}><button type="button" className="fit-link" aria-current={index===session.step?'step':undefined} onClick={event=>{const list=event.currentTarget.closest('details');list?.removeAttribute('open');list?.querySelector('summary')?.focus();revise({step:index})}}>{movement.name}</button></li>)}</ol></details>}
      {trainingGuide&&session.phase==='main'&&<div className="fit-actions"><LinkButton onClick={()=>revise({phase:'warmup'})}>Back to warm-up</LinkButton><LinkButton onClick={()=>revise({phase:'cooldown'})}>Go to cooldown</LinkButton></div>}
      {trainingGuide&&session.phase==='cooldown'&&<section className="fit-list"><h2>Cooldown</h2><CooldownGuide steps={trainingGuide.cooldown} active/><LinkButton onClick={()=>revise({phase:'main'})}>Back to main workout</LinkButton></section>}
      <section className="fit-list"><label>Optional session load (kg)<input type="number" min="0" max={WORKOUT_ACTUAL_MAX.loadKg} step="any" value={session.load} onChange={e=>revise({load:actualInputValue(e.currentTarget)})}/></label>
      {previous&&!trainingImported&&!trainingNative&&<p>Previous same workout: {previous.loadKg} kg on {readable(previous.date)}. <LinkButton onClick={()=>revise({load:String(previous.loadKg)})}>Use previous load</LinkButton></p>}</section>
      </>}
      {exitConfirmation}
      <div className="fit-actions fit-bottom-action fit-training-actions">
        {!importedMissing&&(paused?<>{retry.current&&retry.current.outcome!=='stopped'?<Primary disabled={pending||confirmExit} onClick={()=>{const log=retry.current;if(log&&log.outcome!=='stopped')void record(log.outcome,undefined,log)}}>Retry saving workout</Primary>:<Primary disabled={pending||confirmExit} onClick={()=>{if(!isBlocked(date))setPaused(false)}}>Resume workout</Primary>}</>:<>{(!trainingNative||session.phase!=='warmup')&&<Primary disabled={pending||confirmExit} onClick={()=>void record(sessionOutcome(false,session.states))}>Finish workout</Primary>}<LinkButton disabled={pending||confirmExit} onClick={()=>setPaused(true)}>Pause workout</LinkButton></>)}
        <LinkButton disabled={pending||confirmExit||!!retry.current} onClick={()=>{setPaused(true);setConfirmExit(true)}}>Exit workout</LinkButton><LinkButton disabled={pending} onClick={()=>void record('stopped')}>Safety stop</LinkButton></div>
    </>}
  </>}
  {view==='custom'&&readOnly&&heading('Workout collection')}
  {view==='custom'&&!readOnly&&<>{heading('Workout collection')}{title('My workouts.')}<p>Saved routines are reusable and separate from your active plan.</p><Primary onClick={()=>openComposer()}>Create workout</Primary><section className="fit-list">{!customWorkouts.length?<p>No custom workouts saved yet.</p>:customWorkouts.map(workout=><div key={workout.id}><section><h2>{workout.name}</h2><p>{workout.exercises.length} exercises</p></section><div className="fit-actions"><LinkButton onClick={()=>openCustom(workout)}>View workout</LinkButton><LinkButton onClick={()=>openComposer(workout)}>Edit workout</LinkButton>{scheduleCustom&&<LinkButton onClick={()=>{setScheduleTarget(workout);setScheduleDate(scheduleDays[0]?.date??'');setError('')}}>Schedule workout</LinkButton>}</div></div>)}</section>{scheduleTarget&&<section className="fit-note" aria-label="Schedule custom workout"><h2>Schedule {scheduleTarget.name}</h2>{scheduleDays.length?<><label>Future workout day<select value={scheduleDate} onChange={e=>setScheduleDate(e.target.value)}>{scheduleDays.map(day=><option key={day.date} value={day.date}>{readable(day.date)} · {day.workout??'Rest day'}</option>)}</select></label><p>This replaces the session planned for the selected day; past workout records stay unchanged.</p><Primary disabled={pending} onClick={()=>void placeCustom()}>Confirm schedule</Primary> </>:<p>No future plan day without a workout record is available.</p>}<LinkButton disabled={pending} onClick={()=>setScheduleTarget(null)}>Cancel scheduling</LinkButton></section>}</>}
  {view==='composer'&&readOnly&&heading('Workout composer')}
  {view==='composer'&&!readOnly&&<>{heading('Workout composer')}{title(customEditing?'Edit workout.':'Create workout.')}<form className="fit-list" onSubmit={e=>{e.preventDefault();void persistComposer()}}><label>Workout name<input value={customName} maxLength={80} onChange={e=>setCustomName(e.target.value)} /></label><ol>{customItems.map((item,i)=><li key={i}>{item} <LinkButton onClick={()=>setCustomItems(items=>items.filter((_,n)=>n!==i))}>Remove {item}</LinkButton></li>)}</ol><label>Add an exercise<select value={customPick} onChange={e=>setCustomPick(e.target.value)}>{['Chair squat','Band row','Easy walk'].map(x=><option key={x}>{x}</option>)}</select></label><div className="fit-actions"><LinkButton disabled={customItems.length>=12} onClick={()=>setCustomItems(items=>[...items,customPick])}>Add exercise</LinkButton><Primary disabled={pending} onClick={()=>void persistComposer()}>Save workout</Primary><LinkButton onClick={()=>move('custom')}>Cancel</LinkButton></div></form></>}

  </div>
}
