import type {NativeFitnessPlan} from './nativeFitnessSource';

const dayMs=86_400_000;
function civilTime(date:string){
 const time=Date.parse(date+'T12:00:00Z');
 return /^20\d{2}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(time)&&new Date(time).toISOString().slice(0,10)===date?time:NaN;
}
export function isNativePlanDate(date:unknown):date is string{
 return typeof date==='string'&&Number.isFinite(civilTime(date));
}
export function nativePlanDate(start:string,offset:number){
 return new Date(civilTime(start)+offset*dayMs).toISOString().slice(0,10);
}
export function nativePlanDayIndex(plan:NativeFitnessPlan,date:string){
 const offset=(civilTime(date)-civilTime(plan.startDate))/dayMs;
 return Number.isInteger(offset)&&offset>=0&&offset<plan.weekCount*7?offset:undefined;
}
/** The first authored day is day 1, regardless of the calendar weekday chosen at activation. */
export function linkedNativeWorkout(plan:NativeFitnessPlan,date:string){
 const index=nativePlanDayIndex(plan,date);
 return index===undefined?undefined:plan.days[index%7];
}
