import { describe, expect, it } from 'vitest';
import {parseNativeFitness} from './nativeFitnessSource';
import {linkedNativeWorkout,nativePlanDayIndex} from './nativeFitnessSchedule';

const fixture = [
  'Orchard sample programme', 'Synthetic programme | 2 weeks | 2 gym days/week | 4 planned workouts | Maximum 35 minutes/session',
  'Weekly schedule', 'Monday — Upper movement', 'Tuesday — Active recovery', 'Wednesday — Rest',
  'Thursday — Lower movement','Friday — Rest','Saturday — Optional recreation','Sunday — Rest',
  'Monday — Upper movement','Warm-up and activation: Move gently for 2–4 minutes.',
  '1. Band row — 3 × 8–12 each arm · Rest 45–60 sec',
  'Primary: Upper back, shoulders · Secondary: Arms',
  'Keep the handle in line with your wrist.',
  '2. Seated hold — optional — 2 × 20–25 sec · Rest 1 min',
  'Only if comfortable.',
  'Cardio: 5 min','Cooldown: Easy walk and stretch.',
  'Tuesday — Active recovery','Easy walk: 8–10 min','Choose a comfortable pace.',
  'Thursday — Lower movement','1. Step-up — 2 × 6 each side','Use low elevation.',
  'Saturday & Sunday','Recreation is optional.','Rest on Sunday.',
  'Two-week progression','Week 2: Repeat, or use a gentler pace.',
  'Cardio progression','Add no time if tired.',
  'Safety and recovery rules','Stop on new pain.',
  'Weekly workout tracker','Record actual repetitions separately.',
].join('\n');

describe('native Fitness document (synthetic only)',()=>{
  it('reads the schedule and preserves prescribed ranges, descriptions, optional steps and notes',()=>{
    const plan=parseNativeFitness(fixture,'2026-12-07');
    expect(plan).toMatchObject({name:'Orchard sample programme',startDate:'2026-12-07',weekCount:2,gymDaysPerWeek:2,sessionCapMinutes:35});
    expect(plan.days.map(day=>day.kind)).toEqual(['session','recovery','rest','session','rest','recreation','rest']);
    expect(plan.days[0].steps.map(step=>step.phase)).toEqual(['warmup','training','training','cardio','cooldown']);
    expect(plan.days[0].steps[1]).toMatchObject({
      name:'Band row',sets:3,reps:{min:8,max:12,qualifier:'each arm'},restSeconds:{min:45,max:60},durationMinutes:null,
      primaryMuscles:['Upper back','shoulders'],secondaryMuscles:['Arms'],
      instruction:'3 × 8–12 each arm · Rest 45–60 sec\nPrimary: Upper back, shoulders · Secondary: Arms\nKeep the handle in line with your wrist.',
    });
    expect(plan.days[0].steps[2]).toMatchObject({optional:true,reps:null,sets:2,restSeconds:{min:60,max:60}});
    expect(plan.days[0].steps[3].durationMinutes).toEqual({min:5,max:5});
    expect(plan.days[1].steps[0].durationMinutes).toEqual({min:8,max:10});
    expect(plan.days[1].notes).toEqual(['Choose a comfortable pace.']);
    expect(plan.notes[1]).toEqual({heading:'Two-week progression',text:'Week 2: Repeat, or use a gentler pace.'});
    expect(plan.notes[3]).toEqual({heading:'Safety and recovery rules',text:'Stop on new pain.'});
  });
  it('starts the authored day 1 on a non-Monday and keeps the finite programme sequence',()=>{
    const plan=parseNativeFitness(fixture,'2026-12-08');
    expect(linkedNativeWorkout(plan,'2026-12-07')).toBeUndefined();
    expect(linkedNativeWorkout(plan,'2026-12-08')?.label).toBe('Upper movement');
    expect(linkedNativeWorkout(plan,'2026-12-09')?.kind).toBe('recovery');
    expect(linkedNativeWorkout(plan,'2026-12-15')?.label).toBe('Upper movement');
    expect(nativePlanDayIndex(plan,'2026-12-21')).toBe(13);
    expect(linkedNativeWorkout(plan,'2026-12-22')).toBeUndefined();
    expect(linkedNativeWorkout(plan,'2026-02-30')).toBeUndefined();
  });
  it('fails closed for ambiguous layouts and unsafe inputs without echoing the source',()=>{
    expect(()=>parseNativeFitness(fixture.replace('Wednesday — Rest','Monday — Rest'),'2026-12-07')).toThrow(/must list Monday through Sunday/);
    expect(()=>parseNativeFitness(fixture.replace('1. Step-up — 2 × 6 each side','Secret actual value'),'2026-12-07')).toThrow(/^Unsupported Fitness document layout: missing workout exercises\.$/);
    expect(()=>parseNativeFitness(fixture.replace('2 gym days','3 gym days'),'2026-12-07')).toThrow(/count does not match/);
    expect(()=>parseNativeFitness(fixture,'2026-02-30')).toThrow(/invalid start date/);
    expect(()=>parseNativeFitness(fixture+'\x00','2026-12-07')).toThrow(/invalid or oversized/);
  });
});
