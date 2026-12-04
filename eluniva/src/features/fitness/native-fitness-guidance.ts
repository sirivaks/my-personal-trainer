import type {NativeFitnessPlan,NativeFitnessStep} from '../../data/nativeFitnessSource'
import {linkedNativeWorkout} from '../../data/nativeFitnessSchedule'

const range=(value:{min:number;max:number})=>value.min===value.max?String(value.min):`${value.min}–${value.max}`
export const nativePrescription=(step:NativeFitnessStep)=>[
  step.sets===null?null:`${step.sets} sets`,
  step.reps===null?null:`${range(step.reps)} reps${step.reps.qualifier?' '+step.reps.qualifier:''}`,
  step.restSeconds===null?null:`${range(step.restSeconds)} s rest`,
  step.durationMinutes===null?null:`${range(step.durationMinutes)} min`,
  step.optional?'Optional':null,
].filter(Boolean).join(' · ')

export function nativeFitnessGuidance(plan:NativeFitnessPlan|undefined,date:string) {
  const day=plan&&linkedNativeWorkout(plan,date)
  if(!day||!plan||day.kind==='rest')return null
  const main=day.steps.filter(step=>step.phase==='training'||step.phase==='cardio')
  if(!main.length)return null
  const warmup=day.steps.filter(step=>step.phase==='warmup'||step.phase==='activation')
  const cooldown=day.steps.filter(step=>step.phase==='cooldown'||step.phase==='stretching')
  // This fingerprint only checks recovery consistency; it cannot authorize file access.
  let hash=2166136261
  for(const character of JSON.stringify([plan.name,day,plan.notes]))hash=Math.imul(hash^character.codePointAt(0)!,16777619)
  return {occurrenceId:`native-${(hash>>>0).toString(16)}:r0:${plan.startDate}:${date}`,warmup,main,cooldown,
    movements:main.map((step,index)=>({id:`native-${index}`,name:step.name,target:'',cue:''}))}
}
