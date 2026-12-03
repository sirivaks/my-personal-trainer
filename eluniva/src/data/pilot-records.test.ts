import { expect, it, vi } from 'vitest';
import { makeGoogleSheetsStore, sheetsFixtureRows, type SheetsContext } from './googleSheets';
import { decodeSheets } from './sheetsCodec';
import type { CustomWorkout, ScheduledWorkout, StepLog, WorkoutLog } from '../domain/models';

const subject = 'synthetic-records-owner';
const date = '2026-12-09';
const workout: WorkoutLog = {
  id: 'fixture-workout', date, name: 'Fixture workout', outcome: 'skipped',
  loadKg: null, exercises: [{ name: 'Fixture movement', sets: 1, reps: null, loadKg: 0 }],
};
const steps: StepLog = { id: 'fixture-steps', date, steps: 0 };
const custom: CustomWorkout = { id: 'fixture-template', name: 'Fixture template', exercises: ['Fixture movement'] };
const scheduled: ScheduledWorkout = { ...custom, id: 'fixture-scheduled', templateId: custom.id, date: '2026-12-11' };
function fixture() {
  const ledger: unknown[] = sheetsFixtureRows(subject);
  const appended: unknown[][] = [];
  const transport = vi.fn<typeof fetch>(async (_url, init) => {
    if (init?.method === 'POST') {
      const [event] = JSON.parse(String(init.body)).values;
      ledger.push(event); appended.push(event);
      return new Response('{}');
    }
    return new Response(JSON.stringify({ values: ledger }));
  });
  const open = (accessToken = 'fixture-token') => {
    const context: SheetsContext = {
      subject, accessToken, sheetId: 'fixture-sheet', expiresAt: Date.now() + 60_000, signal: new AbortController().signal,
    };
    return makeGoogleSheetsStore({ getContext: () => context, fetch: transport, writeEnabled: true });
  };
  return { open, appended, ledger };
}

it('persists versioned programme, partial workout, activity and frozen scheduled template across fresh simulated sessions', async () => {
  const { open, appended } = fixture();
  const store = open();
  const initial = await store.read(subject);
  const programme = (await store.activateProgramme(subject)).programme;
  expect(programme?.version).toBe(1);
  await store.save(subject, 'workouts', workout);
  await store.save(subject, 'workouts', workout);
  await store.save(subject, 'steps', steps);
  await store.save(subject, 'custom', custom);
  await store.save(subject, 'scheduled', scheduled);

  const fresh = open('fixture-fresh-token');
  expect(await fresh.read(subject)).toMatchObject({ programme, workouts: [workout], steps: [steps], custom: [custom], scheduled: [scheduled] });
  expect((await fresh.read(subject)).days.slice(0, initial.days.length)).toEqual(initial.days);
  await fresh.save(subject, 'workouts', { ...workout, loadKg: 0 });
  await fresh.save(subject, 'steps', { ...steps, steps: 1000 });
  await fresh.save(subject, 'custom', { ...custom, name: 'Edited template', exercises: ['New fixture movement'] });
  await expect(fresh.save(subject, 'workouts', { ...workout, date: '2026-12-10' })).rejects.toMatchObject({ code: 'conflict' });
  await expect(fresh.save(subject, 'steps', { ...steps, id: 'another-id' })).rejects.toMatchObject({ code: 'conflict' });
  await expect(fresh.save(subject, 'scheduled', { ...scheduled, name: 'Changed historic schedule' })).rejects.toMatchObject({ code: 'conflict' });
  const exported = (await fresh.exportSnapshot(subject)).records;
  expect(exported.workouts).toEqual([{ ...workout, loadKg: 0 }]);
  expect(exported.steps).toEqual([{ ...steps, steps: 1000 }]);
  expect(exported.custom[0].name).toBe('Edited template');
  expect(exported.scheduled).toEqual([scheduled]);
  await fresh.remove(subject, 'custom', custom.id);
  await expect(fresh.remove(subject, 'scheduled', scheduled.id)).rejects.toMatchObject({ code: 'conflict' });
  expect((await fresh.read(subject)).scheduled).toEqual([scheduled]);
  expect(appended.filter(row => row[3] === 'workouts')).toHaveLength(2);
});

it('rejects post-delete replays even after a fresh connection, but permits a genuinely new ID', async () => {
  const { open, appended, ledger } = fixture();
  const store = open();
  await store.read(subject);
  await store.save(subject, 'workouts', workout);
  await store.remove(subject, 'workouts', workout.id);
  const reopened = open('fixture-fresh-token');
  await reopened.read(subject);
  await reopened.remove(subject, 'workouts', workout.id); // retry is a no-op
  await expect(reopened.save(subject, 'workouts', workout)).rejects.toMatchObject({ code: 'conflict' });
  const replacement = { ...workout, id: 'new-fixture-workout' };
  await reopened.save(subject, 'workouts', replacement);
  expect(appended.map(row => [row[4], row[6]])).toEqual([
    [workout.id, 'save'], [workout.id, 'delete'], [replacement.id, 'save'],
  ]);
  expect(decodeSheets(ledger, subject).snapshot.workouts).toEqual([replacement]);
});

it('prevents edit, deletion or bypass of a stopped record, preserving partial history on the same day', async () => {
  const { open, appended } = fixture();
  const store = open();
  await store.read(subject);
  const stopped = { ...workout, outcome: 'stopped' as const };
  await store.save(subject, 'workouts', stopped);
  await expect(store.remove(subject, 'workouts', stopped.id)).rejects.toMatchObject({ code: 'conflict' });
  await expect(store.save(subject, 'workouts', { ...stopped, loadKg: 0 })).rejects.toMatchObject({ code: 'conflict' });
  await expect(store.save(subject, 'workouts', { ...workout, id: 'different-attempt' })).rejects.toMatchObject({ code: 'conflict' });
  expect((await store.exportSnapshot(subject)).records.workouts).toEqual([stopped]);
  expect(appended).toHaveLength(1);
});
