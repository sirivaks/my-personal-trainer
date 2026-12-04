import type { NutrientDetails } from './nutrition';

export type Day={date:string; workout:string|null; meal:string|null};
export type ExerciseActual={name:string;sets:number|null;reps:number|null;loadKg:number|null};
export type WorkoutLog={id:string; date:string; name:string; outcome:'completed'|'modified'|'skipped'|'stopped'|'recovery_chosen'; loadKg:number|null; exercises?:ExerciseActual[]};
export const MEAL_SLOTS = ['breakfast', 'lunch', 'dinner', 'snack'] as const;
export type MealSlot=(typeof MEAL_SLOTS)[number];
export type MealLog={id:string; date:string; name:string; portion:string|null; calories:number|null; protein:number|null; carbs:number|null; fat:number|null; fibre:number|null; mealSlot?:MealSlot; nutrientDetails?:NutrientDetails};
export type StepLog={id:string; date:string; steps:number};
export type CustomWorkout={id:string;name:string;exercises:string[]};
export type ScheduledWorkout=CustomWorkout&{date:string;templateId:string};
export type Account={id:string;name:string};
export type Snapshot={days:Day[]; workouts:WorkoutLog[]; meals:MealLog[]; steps:StepLog[]; custom:CustomWorkout[]; scheduled:ScheduledWorkout[]};
export const DEMO_DATE='2026-12-07';
export const EMPTY_PREVIEW_ACCOUNT:Account={id:'empty-preview',name:''};
export const DEMO_ACCOUNTS:Account[]=[{id:'rowan',name:'Rowan'},{id:'jules',name:'Jules'}];
export const empty:Snapshot={days:[],workouts:[],meals:[],steps:[],custom:[],scheduled:[]};
export const addDays=(d:string,n:number)=>{const t=new Date(d+'T12:00:00Z');t.setUTCDate(t.getUTCDate()+n);return t.toISOString().slice(0,10);};
export const demoDays=(account:string)=>Array.from({length:7},(_,i)=>({date:addDays(DEMO_DATE,i),workout:i===0||i===4?(account==='jules'?'Mobility session':'Lower body strength'):i===2?'Fresh-air walk':null,meal:i%2?'Chana, rice and cucumber':'Dal and jeera rice'}));
export function total(records:(number|null)[]) {
 const values=records.filter((value):value is number=>value!==null);
 return {value:values.length?values.reduce((a,b)=>a+b,0):null,known:values.length,all:records.length};
}
