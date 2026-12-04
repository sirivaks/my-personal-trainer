import type { ProgrammePhase } from '../domain/programmeImport';

export const nativeFitnessWeekdays = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'] as const;
type Weekday = typeof nativeFitnessWeekdays[number];
type Range = Readonly<{ min: number; max: number }>;
export type NativeFitnessStep = Readonly<{
  name: string; phase: ProgrammePhase; instruction: string;
  primaryMuscles: readonly string[]; secondaryMuscles: readonly string[];
  sets: number | null; reps: (Range & { qualifier: string }) | null;
  restSeconds: Range | null; durationMinutes: Range | null; optional: boolean;
}>;
type Note = Readonly<{ heading: string; text: string }>;
export type NativeFitnessDay = Readonly<{
  weekday: Weekday; label: string; kind: 'session' | 'recovery' | 'recreation' | 'rest';
  steps: readonly NativeFitnessStep[]; notes: readonly string[];
}>;
export type NativeFitnessPlan = Readonly<{
  name: string; startDate: string; weekCount: number; gymDaysPerWeek: number; sessionCapMinutes: number;
  summary: string; days: readonly NativeFitnessDay[]; notes: readonly Note[];
}>;

const invalid = (where: string): never => { throw new Error('Unsupported Fitness document layout: ' + where + '.'); };
const divider = /\s+[—–-]\s+/;
const titles = ['Five-week progression','Cardio progression','Safety and recovery rules','Weekly workout tracker'];
const explicitPhase = /^(Warm[- ]up(?:\s+and\s+activation)?|Activation|Cardio|Cooldown|Cool[- ]down|Stretching)\s*:\s*(.+)$/i;

function range(low: string, high?: string): Range | null {
  const min = Number(low), max = Number(high ?? low);
  return Number.isFinite(min) && Number.isFinite(max) && min >= 0 && max >= min ? {min,max} : null;
}
function minutes(text: string): Range | null {
  const m = /^(\d+(?:\.\d+)?)(?:\s*[-–]\s*(\d+(?:\.\d+)?))?\s*min(?:ute)?s?\.?$/i.exec(text.trim());
  return m ? range(m[1],m[2]) : null;
}
function phaseName(label: string): ProgrammePhase {
  const l=label.toLowerCase();
  if (l.startsWith('warm')) return 'warmup';
  if (l.startsWith('cool')) return 'cooldown';
  if (l.startsWith('stretch')) return 'stretching';
  return l === 'activation' ? 'activation' : 'cardio';
}
const splitMuscles = (text: string) => text.split(/[,;]/).map(item=>item.trim()).filter(Boolean);

function blankStep(name: string, phase: ProgrammePhase, instruction: string, durationMinutes: Range|null): NativeFitnessStep {
  return {name,phase,instruction,durationMinutes,primaryMuscles:[],secondaryMuscles:[],sets:null,reps:null,restSeconds:null,optional:false};
}
function trainingStep(heading: string, body: readonly string[]): NativeFitnessStep {
  const [name, ...parts] = heading.split(divider);
  if (!name || parts.length === 0) return invalid('numbered exercise prescription');
  const optional = /^optional$/i.test(parts[0]);
  const prescription = (optional ? parts.slice(1) : parts).join(' — ');
  if (!prescription) return invalid('numbered exercise prescription');
  const matched = /^(\d+)\s*[×x]\s*(\d+)(?:\s*[-–]\s*(\d+))?\s*([^·]*)(?:·|$)/i.exec(prescription);
  const qualifier = matched?.[4].trim() ?? '';
  const isTimed = /^(?:s(?:ec(?:ond)?s?)?|min(?:ute)?s?)\b/i.test(qualifier);
  const explicitSets = matched ? Number(matched[1]) : null;
  const repRange = matched && !isTimed ? range(matched[2],matched[3]) : null;
  const duration = !matched ? minutes(prescription.split('·')[0]) : null;
  const rest = /(?:^|·)\s*Rest\s+(\d+)(?:\s*[-–]\s*(\d+))?\s*(sec(?:ond)?s?|min(?:ute)?s?)\b/i.exec(prescription);
  const stretch = rest && range(rest[1],rest[2]);
  const factor = rest?.[3].toLowerCase().startsWith('min') ? 60 : 1;
  const restSeconds = stretch ? {min:stretch.min*factor,max:stretch.max*factor} : null;
  const muscleLine = body.find(line=>/^Primary\s*:/i.test(line));
  const muscles = muscleLine && /^Primary\s*:\s*(.+?)(?:\s*·\s*Secondary\s*:\s*(.*))?$/i.exec(muscleLine);
  return {
    ...blankStep(name,'training',[prescription,...body].join('\n'),duration),
    primaryMuscles:muscles ? splitMuscles(muscles[1]) : [],
    secondaryMuscles:muscles?.[2] ? splitMuscles(muscles[2]) : [],
    sets:explicitSets, reps:repRange ? {...repRange,qualifier} : null, restSeconds, optional,
  };
}
function parseDay(weekday: Weekday, label: string, rows: readonly string[]): NativeFitnessDay {
  const kind = /^(?:complete\s+)?rest\b/i.test(label) ? 'rest' :
    /\b(?:active recovery|recovery day)\b/i.test(label) ? 'recovery' :
    /\b(?:optional|recreation)\b/i.test(label) ? 'recreation' : 'session';
  const steps: NativeFitnessStep[] = [], notes: string[] = [];
  let exercise: {heading:string;body:string[]}|null = null;
  const flush=()=>{ if(exercise)steps.push(trainingStep(exercise.heading,exercise.body));exercise=null; };
  for (const row of rows){
    const numbered = /^\d+[.)]\s+(.+)$/.exec(row);
    const phase=explicitPhase.exec(row);
    const recovery=/^([^:]+):\s*(.+)$/.exec(row);
    if (numbered && kind==='session'){
      flush(); exercise={heading:numbered[1],body:[]};
    } else if (phase) {
      flush(); steps.push(blankStep(phase[1],phaseName(phase[1]),phase[2],minutes(phase[2])));
    } else if (exercise) {
      exercise.body.push(row);
    } else if (kind==='recovery' && recovery && minutes(recovery[2])) {
      steps.push(blankStep(recovery[1],'training',recovery[2],minutes(recovery[2])));
    } else {
      notes.push(row);
    }
  }
  flush();
  if (kind==='session' && !steps.some(step=>step.phase==='training')) return invalid('missing workout exercises');
  return {weekday,label,kind,steps,notes};
}

function dayHeading(line:string): {weekday:Weekday;label:string}|null {
  const [prefix,...label] = line.split(divider);
  const weekday=nativeFitnessWeekdays.find(value=>value===prefix);
  if (!weekday || !label.length || !label.join('').trim()) return null;
  return {weekday,label:label.join(' — ')};
}

/** Maps a native, plain-text Fitness source. Does not fetch, store, activate, or infer a timed workout. */
export function parseNativeFitness(text:string,startDate:string):NativeFitnessPlan {
  if(typeof text!=='string'||text.length>128*1024||new TextEncoder().encode(text).byteLength>128*1024||
    Array.from(text).some(character=>{
      const n=character.codePointAt(0)!;
      return (n<32&&n!==9&&n!==10&&n!==13)||(n>=127&&n<=159)||(n>=8234&&n<=8238)||(n>=8294&&n<=8297);
    })) return invalid('invalid or oversized document');
  if(!/^20\d{2}-\d{2}-\d{2}$/.test(startDate)) return invalid('invalid Monday start date');
  const date=new Date(startDate+'T12:00:00Z');
  if(Number.isNaN(+date)||date.toISOString().slice(0,10)!==startDate||date.getUTCDay()!==1) return invalid('invalid Monday start date');
  const rows=text.replace(/^\uFEFF/,'').split(/\r\n?|\n/).map(line=>line.trim()).filter(Boolean);
  if(rows.length>900||rows.some(line=>line.length>1800)) return invalid('invalid or oversized document');
  const first=rows.findIndex(row=>/^weekly schedule$/i.test(row));
  if(first<2||first>12||rows[0].length>160) return invalid('missing name or weekly schedule');
  const summary=rows.slice(1,first).join('\n');
  const weeks=/\b(\d+)[ -]+weeks?\b/i.exec(summary);
  const gym=/\b(\d+)\s+gym\s+days?\s*(?:\/|per\s+)week\b/i.exec(summary);
  const cap=/\b(?:maximum|max\.?|up to)\s*:?\s*(\d+)\s*min(?:ute)?s?\b/i.exec(summary);
  const weekCount=Number(weeks?.[1]),gymDaysPerWeek=Number(gym?.[1]),sessionCapMinutes=Number(cap?.[1]);
  if(!weeks||!gym||!cap||weekCount<1||weekCount>12||gymDaysPerWeek<1||gymDaysPerWeek>7||
    sessionCapMinutes<1||sessionCapMinutes>240) return invalid('missing or invalid programme limits');
  const schedule=rows.slice(first+1,first+8).map((row,index)=>{
    const item=dayHeading(row);
    if(!item||item.weekday!==nativeFitnessWeekdays[index]) return invalid('weekly schedule must list Monday through Sunday');
    return item;
  });
  if(schedule.length!==7) return invalid('incomplete weekly schedule');
  const byDay=new Map<Weekday,string[]>();
  const notes: {heading:string;lines:string[]}[]=[];
  let dest:string[]|null=null;
  const knownNotes = (line:string)=> titles.some(title=>title.toLowerCase()===line.toLowerCase()) ||
    /^(?:\d+[- ]week|[a-z]+-week)\s+progression$/i.test(line) || /^Saturday\s*&\s*Sunday$/i.test(line);
  for(const row of rows.slice(first+8)){
    const heading=dayHeading(row);
    if(heading && schedule.some(item=>item.weekday===heading.weekday)){
      if(byDay.has(heading.weekday)) return invalid('duplicate workout section');
      const summaryDay=schedule.find(item=>item.weekday===heading.weekday);
      dest=summaryDay?.label===heading.label?[]:[heading.label];byDay.set(heading.weekday,dest);
    } else if(knownNotes(row)){
      if(notes.some(n=>n.heading.toLowerCase()===row.toLowerCase()))return invalid('duplicate programme notes');
      dest=[];notes.push({heading:row,lines:dest});
    } else if (dest) {
      dest.push(row);
    } else {
      return invalid('missing workout section');
    }
  }
  const days=schedule.map(item=>parseDay(item.weekday,item.label,byDay.get(item.weekday)??[]));
  if(days.filter(day=>day.kind==='session').length!==gymDaysPerWeek) return invalid('workout count does not match weekly schedule');
  return {name:rows[0],startDate,weekCount,gymDaysPerWeek,sessionCapMinutes,summary,days,
    notes:notes.map(({heading,lines})=>({heading,text:lines.join('\n')}))};
}
