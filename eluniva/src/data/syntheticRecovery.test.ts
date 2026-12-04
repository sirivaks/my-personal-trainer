import { describe, expect, it, vi } from 'vitest';
import { demoDays, empty } from '../domain/models';
import { syntheticActivation, withProgrammeDays } from '../domain/programmes';
import { SHEETS_VERSION, type SheetsSnapshot } from './sheetsCodec';
import { makeGoogleSheetsStore, sheetsFixtureRows, type SheetsContext } from './googleSheets';
import { rehearseSyntheticSnapshot, verifySyntheticArchiveRoundTrip } from './syntheticRecovery';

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

describe('canonical re-export into a second fresh synthetic target', () => {
  it('recovers an actual adapter export, never posts, and does not revive a tombstone', async () => {
    const subject = 'synthetic-original-owner';
    const source = sheetsFixtureRows(subject);
    const originalMeal = { ...fixture.meals[0], id: 'meal-to-delete' };
    source.push(
      [SHEETS_VERSION, 'op-save', subject, 'meals', originalMeal.id, 0, 'save', stamp, JSON.stringify(originalMeal)],
      [SHEETS_VERSION, 'op-delete', subject, 'meals', originalMeal.id, 1, 'delete', stamp, ''],
      [SHEETS_VERSION, 'op-keep', subject, 'meals', fixture.meals[0].id, 0, 'save', stamp, JSON.stringify(fixture.meals[0])],
    );
    const before = structuredClone(source);
    const context: SheetsContext = {
      subject, accessToken: 'fictional-fixture-token', sheetId: 'fictional-export-source',
      expiresAt: Date.now() + 60_000, signal: new AbortController().signal,
    };
    const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response(JSON.stringify({ values: source })));
    const store = makeGoogleSheetsStore({getContext: () => context, fetch});
    const exportJson = JSON.stringify(await store.exportSnapshot(subject));
    const verified = verifySyntheticArchiveRoundTrip(exportJson);
    expect(verified.canonicalMatch).toBe(true);
    expect(verified.recovered.meals).toEqual(fixture.meals);
    expect(verified.archive).not.toContain(originalMeal.id);
    expect(verified.archive).not.toContain(context.sheetId);
    expect(verified.archive).not.toContain(context.accessToken);
    expect(verified.archive).not.toContain(subject);
    expect(verifySyntheticArchiveRoundTrip(verified.archive).archive).toBe(verified.archive);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][1]?.method).toBe('GET');
    expect(source).toEqual(before);
  });

  it('re-exports equivalent stable records in one canonical order and keeps each attempt isolated', () => {
    const original = envelope(fixture);
    const result = verifySyntheticArchiveRoundTrip(original);
    expect(result.canonicalMatch).toBe(true);
    const reordered = envelope({ ...fixture, days: [...fixture.days].reverse(), workouts: [...fixture.workouts].reverse() });
    expect(verifySyntheticArchiveRoundTrip(reordered).archive).toBe(result.archive);
    const conflicting = envelope({ ...fixture, meals: [fixture.meals[0], fixture.meals[0]] });
    expect(() => verifySyntheticArchiveRoundTrip(conflicting)).toThrow(/No records were changed/);
    result.recovered.meals[0].name = 'Mutation to detached result';
    expect(verifySyntheticArchiveRoundTrip(original).archive).toBe(result.archive);
    expect(verifySyntheticArchiveRoundTrip(envelope(empty)).recovered).toEqual(empty);
  });
});
