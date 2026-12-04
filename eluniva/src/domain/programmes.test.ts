import { describe, expect, it } from 'vitest';
import { makeLocal } from '../data/repository';
import { datedProgramme, readProgrammeActivation, syntheticActivation, withProgrammeDays } from './programmes';

describe('versioned programme', () => {
  it('materializes stable version-bound sessions and explicit rest across two weeks', () => {
    const days = datedProgramme(syntheticActivation);
    const reloaded = readProgrammeActivation(JSON.parse(JSON.stringify(syntheticActivation)));
    expect(datedProgramme(reloaded)).toEqual(days);
    expect(days).toHaveLength(14);
    expect(days.filter(day => day.kind === 'rest').length).toBe(8);
    expect(days[0]).toMatchObject({
      kind: 'session', programmeId: 'studio-foundations', programmeVersion: 1,
      date: '2026-12-14', sessionId: 'studio-foundations:v1:2026-12-14:2026-12-14',
    });
    expect(days[1]).toMatchObject({ kind: 'rest', date: '2026-12-15', sessionId: null });
    expect(days[8]).toMatchObject({ kind: 'rest', date: '2026-12-22', sessionId: null });
    expect(new Set(days.flatMap(day => day.sessionId ? [day.sessionId] : [])).size).toBe(6);
    expect(datedProgramme({ ...syntheticActivation, startDate: '2027-01-04' })[0].sessionId).not.toBe(days[0].sessionId);
  });

  it('rejects unknown versions, non-Mondays and impossible dates', () => {
    expect(() => datedProgramme({ ...syntheticActivation, version: 2 })).toThrow();
    expect(() => datedProgramme({ ...syntheticActivation, startDate: '2026-12-15' })).toThrow();
    expect(() => datedProgramme({ ...syntheticActivation, startDate: '2026-02-30' })).toThrow();
  });

  it('leaves pre-existing days untouched and does not add days outside the programme', () => {
    const existing = { date: '2026-12-14', workout: null, meal: 'Custom meal' };
    const result = withProgrammeDays([existing], syntheticActivation);
    expect(result[0]).toBe(existing);
    expect(result.at(-1)?.date).toBe('2026-12-27');
    expect(result).toHaveLength(14);
  });
});

const memoryStorage = () => {
  const rows = new Map<string, string>();
  return {
    getItem: (key: string) => rows.get(key) ?? null,
    setItem: (key: string, value: string) => { rows.set(key, value); },
    removeItem: (key: string) => { rows.delete(key); },
  };
};
describe('synthetic activation storage', () => {
  it('activates explicitly and idempotently, isolates accounts, and preserves history with a manual override', async () => {
    const storage = memoryStorage();
    const repo = makeLocal(storage);
    await repo.signIn('rowan', '');
    const original = await repo.read('rowan');
    expect(original.programme).toBeUndefined();
    expect(original.days).toHaveLength(7);
    const log = { id: 'earlier', date: '2026-12-07', name: 'Previous workout', outcome: 'stopped', loadKg: null } as const;
    await repo.save('rowan', 'workouts', log);
    const activated = await repo.activateProgramme!('rowan');
    expect(activated.days.slice(0, 7)).toEqual(original.days);
    expect(activated.days).toHaveLength(21);
    expect(await repo.activateProgramme!('rowan')).toEqual(activated);
    await repo.save('rowan', 'scheduled', { id: 'copy', templateId: 'saved-template', date: '2026-12-16', name: 'My routine', exercises: ['Chair squat'] });
    const refreshed = await makeLocal(storage).read('rowan');
    expect(refreshed.programme).toEqual(syntheticActivation);
    expect(refreshed.workouts).toEqual([log]);
    expect(refreshed.days.find(day => day.date === '2026-12-16')?.workout).toBe('Fresh-air walk');
    expect(refreshed.scheduled[0]?.name).toBe('My routine');
    await repo.signIn('jules', '');
    await expect(repo.activateProgramme!('rowan')).rejects.toThrow('Session changed');
    expect((await repo.read('jules')).programme).toBeUndefined();
  });

  it('does not replace dates which already have actual workout records', async () => {
    const repo = makeLocal(memoryStorage());
    await repo.signIn('rowan', '');
    await repo.save('rowan', 'workouts', { id: 'protected', date: '2026-12-14', name: 'Historical manual', outcome: 'completed', loadKg: null });
    await expect(repo.activateProgramme!('rowan')).rejects.toThrow('already have workout records');
    expect((await repo.read('rowan')).programme).toBeUndefined();
    expect((await repo.read('rowan')).workouts).toHaveLength(1);
  });
});
