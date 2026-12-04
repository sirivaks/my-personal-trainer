import { parseWorkoutActual } from '../../domain/workoutActuals'
import type { WorkoutLog } from '../../domain/models'
import { lowerBodyCooldown, walkCooldown, mobilityCooldown, type CooldownStep } from './cooldown'

export interface Movement {
  id: string
  name: string
  target: string
  cue: string
}
interface SessionGuide {
  length: number
  shortLength: number
  focus: string
  muscles: string[]
  warmup: string
  movements: Movement[]
  cooldown: readonly CooldownStep[]
}
const strength: SessionGuide = {
  length: 25, shortLength: 12, focus: 'Build lower-body strength and practice steady movement.',
  muscles: ['Glutes', 'Quads', 'Hamstrings'], warmup: 'Start with easy movement before the first working set.', cooldown: lowerBodyCooldown,
  movements: [
    { id: 'chair-squat', name: 'Chair squat', target: '2 sets · 8 reps', cue: 'Use a stable chair. Sit back under control and stand smoothly. Stop if the movement hurts.' },
    { id: 'band-row', name: 'Band row', target: '2 sets · 8 reps', cue: 'Use a safely secured band. Pull smoothly and return under control.' },
  ],
}
const walk: SessionGuide = {
  length: 20, shortLength: 10, focus: 'Make time for comfortable movement.',
  muscles: [], warmup: 'Start at an easy pace and build gradually.', cooldown: walkCooldown,
  movements: [{ id: 'walk', name: 'Easy walk', target: 'Comfortable pace', cue: 'Choose a familiar, safe route and keep the pace comfortable.' }],
}
const mobility:SessionGuide={
  length:12, shortLength:7, focus:'Take an easy movement break.',
  muscles:[], warmup:'Start with small, comfortable movements.', cooldown: mobilityCooldown,
  movements:[{id:'mobility',name:'Easy mobility',target:'Gentle range',cue:'Use a stable standing or seated position, and keep movements in a comfortable range.'}],
}
export function guideFor(name:string|null):SessionGuide|null {
  if(!name) return null
  return /mobility/i.test(name)?mobility:/walk/i.test(name) ? walk : /studio strength|lower.body strength/i.test(name)?strength:null
}
export function addDays(date:string, n:number) {
  const d=new Date(date+'T12:00:00Z')
  d.setUTCDate(d.getUTCDate()+n)
  return d.toISOString().slice(0,10)
}
export function validDay(s:string) {
  if(!/^20\d\d-\d\d-\d\d$/.test(s)) return false
  const d=new Date(s+'T12:00:00Z')
  return !Number.isNaN(+d)&&d.toISOString().slice(0,10)===s
}
export function monday(date:string) {
  return addDays(date, -((new Date(date+'T12:00:00Z').getUTCDay()+6)%7))
}
export function parseLoad(s:string):number|null|undefined { return parseWorkoutActual('loadKg',s) }
export function logStatus(log:WorkoutLog|undefined, scheduled:boolean, covered:boolean, stopPending=false) {
  if(stopPending) return 'Stopped'
  if(log) return ({completed:'Completed', modified:'Modified', skipped:'Skipped', stopped:'Stopped',recovery_chosen:'Recovery chosen'} as const)[log.outcome]
  return scheduled?'Planned':covered?'Rest':'No plan'
}
export function stopBlocks(log: WorkoutLog|undefined, stopPending:boolean){
  return stopPending||log?.outcome==='stopped'
}
export function sessionOutcome(short:boolean, movementStates:Record<string,'done'|'skipped'>):WorkoutLog['outcome']{
  return short||Object.values(movementStates).includes('skipped')?'modified':'completed'
}

/** Historical values are a reference, never a prescription or a saved actual. */
export function previousExerciseActual(logs:WorkoutLog[], date:string, workoutName:string, exerciseName:string) {
  const compare=(value:string)=>value.trim().toLowerCase()
  const candidates=logs
    .filter(log=>log.date<date&&log.outcome==='completed'&&compare(log.name)===compare(workoutName))
    .sort((a,b)=>b.date.localeCompare(a.date))
  for(const candidate of candidates) {
    // If more than one session was logged on this date, there is no reliable tie-breaker.
    if(candidates.filter(other=>other.date===candidate.date).length!==1)continue
    const entries=candidate.exercises?.filter(exercise=>compare(exercise.name)===compare(exerciseName))
    if(entries?.length!==1)continue
    const actual=entries[0]
    if(actual.sets!==null||actual.reps!==null||actual.loadKg!==null)return {date:candidate.date,actual}
  }
  return undefined
}
