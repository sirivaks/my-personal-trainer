import { describe, expect, it } from 'vitest';
import { demoDays, empty } from '../domain/models';
import { syntheticActivation, withProgrammeDays } from '../domain/programmes';
import type { SheetsSnapshot } from './sheetsCodec';
import { rehearseSyntheticSnapshot } from './syntheticRecovery';

const stamp = '2026-12-04T01:02:03.000Z';
const fixture: SheetsSnapshot = {
  days: withProgrammeDays(demoDays('rowan'), syntheticActivation),
  programme: syntheticActivation,
  meals: [
    { id:'meal-1', date:'2026-12-14', name:'Fictional label', portion:null,
      mealSlot:'lunch', calories:null, protein:0, carbs:null, fat:null, fibre:null,
      nutrientDetails:{ protein:{kind:'reported',source:'Synthetic label'}, fibre:{kind:'range',low:2,high:4,source:'Synthetic range'} } },
  ],
  workouts:[
    { id:'workout-legacy', date:'2026-12-14', name:'Fictional partial', outcome:'modified', loadKg:0,
      exercises:[{ name:'Fictional band row', sets:1, reps:null, loadKg:0 }] },
    { id:'workout-stop', date:'2026-12-14', name:'Fictional stop', outcome:'stopped', loadKg:null, exercises:[] },
  ],
  steps:[{id:'steps-1', date:'2026-12-14', steps:0}],
  custom:[{id:'template-1', name:'Fictional template', exercises:['Fictional band row']}],
  scheduled:[{id:'planned-1', date:'2026-12-16', templateId:'template-1', name:'Fictional scheduled', exercises:['Fictional band row']}],
};
const envelope = (records: SheetsSnapshot) => JSON.stringify({ schemaVersion:1, exportedAt:stamp, records });

describe('isolated synthetic recovery rehearsal', () => {
  it('replays the existing export shape with no programme or preloaded records', () => {
    expect(rehearseSyntheticSnapshot(envelope(empty))).toEqual({
      schemaVersion:1, exportedAt:stamp, activatedProgramme:false, recovered:empty,
      counts:{days:0,workouts:0,meals:0,steps:0,custom:0,scheduled:0},
    });
  });

  it('reconstructs projected programme days, stored records, IDs, ranges, zero, and null', () => {
    const report = rehearseSyntheticSnapshot(envelope(fixture));
    expect(report).toMatchObject({ activatedProgramme:true, recovered:fixture,
      counts:{days:21,workouts:2,meals:1,steps:1,custom:1,scheduled:1} });
    report.recovered.meals[0].name = 'Changed in memory';
    expect(rehearseSyntheticSnapshot(envelope(fixture)).recovered.meals[0].name).toBe('Fictional label');
  });

  it('makes a prior stop dominate recovery and rejects inconsistent projected days', () => {
    const reversed = { ...fixture, workouts:[...fixture.workouts].reverse() };
    expect(rehearseSyntheticSnapshot(envelope(reversed)).recovered.workouts.at(-1)?.outcome).toBe('stopped');
    const badDays = fixture.days.map(day => day.date==='2026-12-14' ? { ...day, workout:'Unexpected' } : day);
    expect(() => rehearseSyntheticSnapshot(envelope({ ...fixture, days:badDays }))).toThrow(/No records were changed/);
  });

  it('rejects duplicate stable IDs, ledger-conflicting dates, inconsistent nutrient evidence, and excess payload', () => {
    const altered = { ...fixture.meals[0], fibre:0 };
    for (const snapshot of [
      { ...fixture, meals:[...fixture.meals, fixture.meals[0]] },
      { ...fixture, steps:[...fixture.steps, { ...fixture.steps[0], id:'step-conflict' }] },
      { ...fixture, meals:[altered] },
      { ...fixture, days:fixture.days.slice(0,-1) },
    ]) {
      expect(() => rehearseSyntheticSnapshot(envelope(snapshot))).toThrow(/No records were changed/);
    }
    for (const raw of ['not-json', envelope(empty).replace(stamp,'2026-02-30T01:02:03.000Z'),
      envelope(empty).replace('"schemaVersion":1','"schemaVersion":2'), ' '.repeat(2_000_001)]) {
      expect(() => rehearseSyntheticSnapshot(raw)).toThrow(/No records were changed/);
    }
  });
});
