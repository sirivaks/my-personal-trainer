import { describe, expect, it } from 'vitest';
import { describePilotDay } from './homePilotPlan';
import { ROTATION_WEEKDAYS, type MealRotationPlan, type RotationDay, type RotationWeekday } from './mealRotation';
import { parseProgrammeImport } from './programmeImport';

const accountId = 'fixture-user';
const imported = {
  accountId,
  environment: 'synthetic-sheets-rehearsal',
  startDate: '2026-12-07',
  programme: parseProgrammeImport(JSON.stringify({
    schemaVersion: 1, id: 'fixture-home-plan', revision: 1,
    name: 'Fictional fitness block', sessionDurationCapMinutes: 30,
    templates: [{ id: 'circuit', name: 'Fixture circuit',
      steps: [{ id: 'movement', name: 'Fixture movement', phase: 'training', durationMinutes: 15 }] }],
    weeks: [{ days: [{ kind: 'session', templateId: 'circuit' }, { kind: 'recreation' },
      ...Array.from({ length: 5 }, () => ({ kind: 'rest' }))] }],
  })),
};
const nutrition: MealRotationPlan = {
  rotation: {
    recipes: [
      { id: 'first', name: 'Fixture soup', method: 'Mix.', portion: '1 bowl' },
      { id: 'second', name: 'Fixture salad', method: 'Stir.', portion: '2 scoops' },
    ],
    menus: [{ id: 'lunch', name: 'Lunch menu', meals: { lunch: 'first' } }],
    week: Object.fromEntries(ROTATION_WEEKDAYS.map((day,i) => [
      day,i===0?{kind:'menu',menuId:'lunch'}:{kind:'flexible'},
    ])) as Record<RotationWeekday,RotationDay>,
  },
  swaps: [{ date:'2026-12-14', slot:'lunch', recipeId:'second' }],
  targets: { calories: 1900, protein: 90, source: 'Fictional QA plan' },
};

describe('connected pilot Home projection', () => {
  it('combines the selected date’s verified workout and planned menu without creating diary totals', () => {
    const result = describePilotDay('2026-12-07',accountId,imported,nutrition);
    expect(result).toEqual({
      workoutName:'Fixture circuit', trainingLabel:'Fixture circuit', menuLabel:'Lunch menu',
      meals:[{slot:'lunch',label:'Lunch',name:'Fixture soup',portion:'1 bowl'}],
      targets:nutrition.targets,
    });
    expect(describePilotDay('2026-12-14',accountId,imported,nutrition)).toMatchObject({
      workoutName:undefined, menuLabel:'Lunch menu', meals:[{name:'Fixture salad',portion:'2 scoops'}],
    });
    expect(describePilotDay('2026-12-08',accountId,imported,nutrition)).toMatchObject({
      workoutName:undefined, trainingLabel:'Recreation', menuLabel:'Flexible meal day', meals:[],
    });
    expect(describePilotDay('2026-12-09',accountId,imported).trainingLabel).toBe('Rest and recovery');
  });
  it('does not reuse a programme belonging to a different identity, environment, or journal date', () => {
    for (const actual of [
      describePilotDay('2026-12-07','fixture-other',imported),
      describePilotDay('2026-12-07',accountId,{...imported,environment:'synthetic-local'}),
      describePilotDay('2026-12-06',accountId,imported),
      describePilotDay('2026-12-07',accountId),
    ]) expect(actual).toEqual({workoutName:undefined,trainingLabel:undefined,menuLabel:undefined,meals:[],targets:undefined});
  });
});
