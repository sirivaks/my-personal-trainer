import type { WorkoutLog } from '../../domain/models'
import { validDay } from './fitness-domain'

export type ExerciseDraft = {name:string;sets:string;reps:string;loadKg:string}
export type SessionMovement = {id:string;name:string;target:string;cue:string}
export type SessionPhase = 'warmup'|'main'|'cooldown'
export type SessionDraft = {rest:boolean;load:string;step:number;phase:SessionPhase;states:Record<string,'done'|'skipped'>;actuals:Record<string,ExerciseDraft>}
export type SessionAnchor = {id:string;date:string;name:string;movements:SessionMovement[];guided:boolean}
export type SavedWorkoutDraft = {version:1;anchor:SessionAnchor;session:SessionDraft;submission:WorkoutLog|null}
type StoragePort = Pick<Storage,'getItem'|'setItem'|'removeItem'>

const object = (v:unknown): v is Record<string,unknown> => !!v&&typeof v==='object'&&!Array.isArray(v)
const str = (v:unknown, max=200):v is string =>typeof v==='string'&&v.length<=max
const id = (v:unknown) => typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v)
const num = (v:unknown,max:number)=>v===null||(typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=max)
const outcomes = ['completed','modified','skipped','stopped']

export function readWorkoutDraft(storage:StoragePort,key:string):SavedWorkoutDraft|null {
  try {
    const raw=storage.getItem(key)
    if(!raw||raw.length>48000)return null
    const v:unknown=JSON.parse(raw)
    if(!object(v)||v.version!==1||!object(v.anchor)||!object(v.session))return null
    const {anchor:a,session:s,submission}=v
    if(!id(a.id)||!str(a.date,10)||!validDay(a.date)||!str(a.name,100)||!a.name||typeof a.guided!=='boolean'||!Array.isArray(a.movements)||a.movements.length>24)return null
    if(a.movements.some(m=>!object(m)||!str(m.id,60)||!str(m.name,100)||!str(m.target,200)||!str(m.cue,400)))return null
    const movements=a.movements
    const ids=new Set(movements.map(m=>m.id))
    if(ids.size!==a.movements.length)return null
    if(s.rest!==false||!str(s.load,24)||typeof s.step!=='number'||!Number.isInteger(s.step)||s.step<0||s.step>=Math.max(1,ids.size)||!['warmup','main','cooldown'].includes(String(s.phase))||(!a.guided&&s.phase!=='main')||!object(s.states)||!object(s.actuals))return null
    if(Object.entries(s.states).some(([k,val])=>!ids.has(k)||(val!=='done'&&val!=='skipped')))return null
    if(Object.entries(s.actuals).some(([k,val])=>!ids.has(k)||!object(val)||val.name!==movements.find(m=>m.id===k)?.name||!str(val.sets,24)||!str(val.reps,24)||!str(val.loadKg,24)))return null
    if(submission!==null&&(!object(submission)||submission.id!==a.id||submission.date!==a.date||submission.name!==a.name||!outcomes.includes(String(submission.outcome))||!num(submission.loadKg,300)||(submission.exercises!==undefined&&(!Array.isArray(submission.exercises)||submission.exercises.length>24||submission.exercises.some(e=>!object(e)||!str(e.name,100)||!num(e.sets,999)||!num(e.reps,999)||!num(e.loadKg,300))))))return null
    return v as SavedWorkoutDraft
  }catch{return null}
}
export function storeWorkoutDraft(storage:StoragePort,key:string,draft:SavedWorkoutDraft|null){
  try{if(draft)storage.setItem(key,JSON.stringify(draft));else storage.removeItem(key);return true}
  catch{return false}
}
