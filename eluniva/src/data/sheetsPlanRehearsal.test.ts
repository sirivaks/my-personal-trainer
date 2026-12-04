import { describe, expect, it, vi } from 'vitest';
import { ROTATION_WEEKDAYS } from '../domain/mealRotation';
import { makeGoogleSheetsStore, type SheetsContext } from './googleSheets';
import { decodeSheets, SHEETS_HEADER } from './sheetsCodec';
import { PLAN_ID, REHEARSAL_TOKEN, planEnvelope, type PlanKind } from './sheetsPlanRehearsal';
import { verifySyntheticArchiveRoundTrip } from './syntheticRecovery';

const date = '2026-12-14';
const programme = {
  schemaVersion: 1, id: 'fictional-block', revision: 2, name: 'Fictional training block', sessionDurationCapMinutes: 45,
  templates: [{ id: 'foundation', name: 'Fictional session', steps: [
    { id: 'warm', name: 'Warm', phase: 'warmup', durationMinutes: 5 },
    { id: 'move', name: 'Move', phase: 'training', durationMinutes: 15 },
    { id: 'cool', name: 'Cool', phase: 'cooldown', durationMinutes: 5 },
  ] }],
  weeks: Array.from({ length: 5 }, () => ({
    days: Array.from({ length: 7 }, (_, i) => i ? { kind: 'rest' } : { kind: 'session', templateId: 'foundation' }),
  })),
};
const recipes = [{ id: 'mint', name: 'Mint bowl', method: 'Mix.' }, { id: 'lime', name: 'Lime bowl', method: 'Stir.' }];
const rotation = {
  recipes, menus: [{ id: 'garden', name: 'Garden menu', meals: { lunch: 'mint' } }],
  week: Object.fromEntries(ROTATION_WEEKDAYS.map((day, i) => [
    day, i === 0 ? { kind: 'menu', menuId: 'garden' } : { kind: 'flexible' },
  ])),
};
const plan = { rotation, swaps: [{ date, slot: 'lunch', recipeId: 'lime' }] };
const envelope = (scope: SheetsContext, kind: PlanKind, plan: unknown) => ({
  id: PLAN_ID[kind], version: 1, environment: 'synthetic-sheets-rehearsal', owner: scope.subject, workbook: scope.sheetId, plan,
});
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>(done => { resolve = done; });
  return { promise, resolve };
}
function fixture() {
  const controller = new AbortController();
  const scope: SheetsContext = {
    subject: 'fixture-a', sheetId: 'fixture-book-a', signal: controller.signal,
    expiresAt: Date.now() + 60_000, accessToken: REHEARSAL_TOKEN,
  };
  const cells: unknown[][] = [[...SHEETS_HEADER]];
  let latest: SheetsContext | null = scope;
  let posts = 0;
  let dropResponse = false;
  const transport = vi.fn<typeof fetch>(async (url, opts) => {
    expect(new URL(String(url)).hostname).toBe('eluniva-fixtures.invalid');
    expect(new Headers(opts?.headers).has('Authorization')).toBe(false);
    if (opts?.method === 'POST') {
      posts++;
      cells.push(...JSON.parse(String(opts.body)).values);
      if (dropResponse) throw Error('fixture network failure after append');
    }
    return new Response(JSON.stringify({values:cells}));
  });
  const store = (allow = true) => makeGoogleSheetsStore({ getContext: () => latest, writeEnabled: allow, planRehearsalFetch: transport });
  return { scope, controller, cells, transport, store, switchTo: (next: SheetsContext | null) => { latest = next; },
    lostAppendResponse: () => { dropResponse = true; }, posts: () => posts };
}

describe('isolated Sheets plan envelopes', () => {
  it('round-trips a five-week programme and a configurable rotation without creating actual records', async () => {
    const f = fixture();
    const activation = planEnvelope('importedProgramme', f.scope, envelope(f.scope,'importedProgramme',{ startDate: date, programme }));
    const nutrition = planEnvelope('nutritionPlan', f.scope, envelope(f.scope,'nutritionPlan',plan));
    const store = f.store();
    await store.read(f.scope.subject);
    f.lostAppendResponse();
    await store.saveRehearsalPlan(f.scope.subject,'importedProgramme',activation);
    await store.saveRehearsalPlan(f.scope.subject,'importedProgramme',activation);
    await store.saveRehearsalPlan(f.scope.subject,'nutritionPlan',nutrition);
    expect(f.posts()).toBe(2);
    const second = f.store();
    const snapshot = await second.read(f.scope.subject);
    expect(snapshot.rehearsalPlans).toEqual({ importedProgramme: activation, nutritionPlan: nutrition });
    expect(snapshot.days).toEqual([]);
    expect(snapshot.workouts).toEqual([]);
    expect(snapshot.meals).toEqual([]);
    const edited = planEnvelope('nutritionPlan', f.scope, envelope(f.scope,'nutritionPlan',{ rotation, swaps: [] }));
    await second.saveRehearsalPlan(f.scope.subject,'nutritionPlan',edited);
    expect((await second.read(f.scope.subject)).rehearsalPlans?.nutritionPlan).toEqual(edited);
    await expect(store.saveRehearsalPlan(f.scope.subject,'nutritionPlan',nutrition)).rejects.toMatchObject({code:'conflict'});
    expect(f.posts()).toBe(3);
    expect(() => decodeSheets(f.cells,f.scope.subject)).toThrow();
    const moved = { ...f.scope, sheetId: 'fixture-moved-book' };
    expect(() => decodeSheets(f.cells,f.scope.subject,moved)).toThrow();
    const other = { ...f.scope, subject: 'fixture-other' };
    expect(() => decodeSheets(f.cells,other.subject,other)).toThrow();
  });

  it('refuses live adapter use, invalid session and cross-environment/owner writes before append', async () => {
    const f = fixture();
    const value = planEnvelope('nutritionPlan', f.scope, envelope(f.scope,'nutritionPlan',plan));
    const live = makeGoogleSheetsStore({ getContext: () => f.scope, writeEnabled: true, fetch: f.transport });
    await expect(live.saveRehearsalPlan(f.scope.subject,'nutritionPlan',value)).rejects.toMatchObject({code:'read-only'});
    await expect(f.store(false).saveRehearsalPlan(f.scope.subject,'nutritionPlan',value)).rejects.toMatchObject({code:'read-only'});
    expect(f.transport).not.toHaveBeenCalled();
    const store = f.store();
    await store.read(f.scope.subject);
    for (const override of [{ owner:'fixture-b' }, { workbook:'fixture-book-b' }, { environment:'synthetic-local' }, { version:2 }]) {
      await expect(store.saveRehearsalPlan(f.scope.subject,'nutritionPlan',{...value,...override} as typeof value)).rejects.toMatchObject({code:'schema'});
    }
    f.switchTo({ ...f.scope, accessToken: 'not-a-fixture-token' });
    await expect(store.read(f.scope.subject)).rejects.toMatchObject({code:'session'});
    f.switchTo(f.scope);
    f.controller.abort();
    await expect(store.saveRehearsalPlan(f.scope.subject,'nutritionPlan',value)).rejects.toMatchObject({code:'session'});
    expect(f.posts()).toBe(0);
  });

  it('rejects an occupied date, an oversized cell and invalid recipe references before append', async () => {
    const f = fixture();
    const store = f.store();
    const mealOnDate = [1,'fixture-day-save',f.scope.subject,'days',date,0,'save','2026-12-04T00:00:00.000Z',JSON.stringify({date,workout:null,meal:'Existing'})];
    f.cells.push(mealOnDate);
    await store.read(f.scope.subject);
    const activation = planEnvelope('importedProgramme', f.scope, envelope(f.scope,'importedProgramme',{ startDate: date, programme }));
    await expect(store.saveRehearsalPlan(f.scope.subject,'importedProgramme',activation)).rejects.toMatchObject({code:'conflict'});
    const base = planEnvelope('nutritionPlan', f.scope, envelope(f.scope,'nutritionPlan',plan));
    const invalid = { ...base, plan: { ...base.plan, swaps: [{ date, slot: 'lunch' as const, recipeId: 'missing' }] } };
    await expect(store.saveRehearsalPlan(f.scope.subject,'nutritionPlan',invalid)).rejects.toMatchObject({code:'schema'});
    const large = { ...base, plan: { ...base.plan, rotation: { ...base.plan.rotation,
      recipes: [...recipes, ...Array.from({length:10},(_,i) => ({
        id:'big-'+i, name:'Fictional meal', method:'界'.repeat(799),
      }))],
    } } };
    await expect(store.saveRehearsalPlan(f.scope.subject,'nutritionPlan',large)).rejects.toMatchObject({code:'schema'});
    expect(f.posts()).toBe(0);
  });

  it('exports a detached fixture snapshot without credentials and refuses to silently downgrade it to a legacy archive', async () => {
    const f = fixture();
    const store = f.store();
    await store.read(f.scope.subject);
    const value = planEnvelope('nutritionPlan', f.scope, envelope(f.scope,'nutritionPlan',plan));
    await store.saveRehearsalPlan(f.scope.subject,'nutritionPlan',value);
    const exported = await store.exportSnapshot(f.scope.subject);
    expect(exported).toMatchObject({
      schemaVersion: 1,
      records: { meals: [], rehearsalPlans: { nutritionPlan: value } },
    });
    const archive = JSON.stringify(exported);
    expect(archive).not.toContain(REHEARSAL_TOKEN);
    expect(archive).not.toMatch(/accessToken|expiresAt|"signal"|authorization/i);
    expect(() => verifySyntheticArchiveRoundTrip(archive)).toThrow(/No records were changed/);
    delete exported.records.rehearsalPlans;
    expect((await store.read(f.scope.subject)).rehearsalPlans?.nutritionPlan).toEqual(value);
    expect(f.posts()).toBe(1);
  });

  it.each([
    { subject: 'fixture-b', sheetId: 'fixture-book-b' },
    { subject: 'fixture-a', sheetId: 'fixture-book-b' },
  ])('withholds a pending fixture export after switching to $subject/$sheetId', async changed => {
    const f = fixture();
    const store = f.store();
    await store.read(f.scope.subject);
    const value = planEnvelope('nutritionPlan', f.scope, envelope(f.scope,'nutritionPlan',plan));
    await store.saveRehearsalPlan(f.scope.subject,'nutritionPlan',value);
    const started = deferred();
    const released = deferred();
    f.transport.mockImplementationOnce(async () => {
      started.resolve();
      await released.promise;
      return new Response(JSON.stringify({values:f.cells}));
    });
    const pending = store.exportSnapshot(f.scope.subject);
    await started.promise;
    // The injected fixture transport does not cooperate with cancellation.
    // The adapter still must not return old-workbook records to the new context.
    f.switchTo({ ...f.scope, ...changed });
    released.resolve();
    await expect(pending).rejects.toMatchObject({code:'session'});
    await expect(store.exportSnapshot(changed.subject)).rejects.toMatchObject({code:'schema'});
    expect(f.posts()).toBe(1);
  });
});
