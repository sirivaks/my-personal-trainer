import { describe, expect, it } from 'vitest';
import { MAX_PROGRAMME_IMPORT_BYTES, parseProgrammeImport, projectProgrammeImport } from './programmeImport';

type FixtureDay = { kind: string; templateId?: string; overrides?: { stepId: string; reps: number; loadKg: number | null }[] };
function fixture() {
  const plans: FixtureDay[] = [
    { kind: 'session', templateId: 'foundation' },
    { kind: 'rest' },
    { kind: 'recovery', templateId: 'easy' },
    { kind: 'rest' },
    { kind: 'session', templateId: 'foundation' },
    { kind: 'recreation' },
    { kind: 'rest' },
  ];
  return {
    schemaVersion: 1,
    id: 'fictional-demo',
    revision: 2,
    name: 'Fictional training block',
    sessionDurationCapMinutes: 45,
    templates: [{
      id: 'foundation', name: 'Fictional session',
      steps: [
        { id: 'easy-start', name: 'Easy start', phase: 'warmup', durationMinutes: 5 },
        {
          id: 'main', name: 'Fixture exercise', phase: 'training', durationMinutes: 30,
          sets: 3, reps: 8, restSeconds: 90, loadKg: 2.5, primaryMuscles: ['Exercise group'],
          secondaryMuscles: ['Secondary group'], technique: 'Keep a smooth tempo.', alternatives: ['Alternate setup'],
        },
        { id: 'wind-down', name: 'Wind down', phase: 'cooldown', durationMinutes: 4.75 },
        { id: 'finish', name: 'Gentle finish', phase: 'stretching', durationMinutes: 0.5 },
      ],
    }, {
      id: 'easy', name: 'Easy fixture',
      steps: [{ id: 'recovery-cardio', name: 'Easy movement', phase: 'cardio', durationMinutes: 15 }],
    }],
    weeks: Array.from({ length: 5 }, (_, i) => ({
      days: plans.map((plan, index) => i === 4 && index === 0 ? {
        ...plan, overrides: [{ stepId: 'main', reps: 9, loadKg: null }],
      } : { ...plan }),
    })),
  };
}
const parseFixture = () => parseProgrammeImport(JSON.stringify(fixture()));

describe('generic local programme import', () => {
  it('validates multiple reusable templates and projects 35 civil dates from a non-Monday across a leap day', () => {
    const programme = parseFixture();
    const days = projectProgrammeImport(programme, '2028-02-25');
    expect(days).toHaveLength(35);
    expect(days[0]).toMatchObject({
      date: '2028-02-25', week: 1, day: 1, kind: 'session', programmeId: 'fictional-demo', revision: 2,
    });
    expect(days[1]).toMatchObject({ kind: 'rest', date: '2028-02-26' });
    expect(days[1]).not.toHaveProperty('template');
    expect(days[2]).toMatchObject({ kind: 'recovery', template: { id: 'easy' } });
    expect(days[4].date).toBe('2028-02-29');
    expect(days[5]).toMatchObject({ kind: 'recreation' });
    expect(days.at(-1)).toMatchObject({ week: 5, day: 7, date: '2028-03-30' });
    expect(new Set(days.map(day => day.occurrenceId)).size).toBe(35);
    expect(projectProgrammeImport(programme, '2028-02-25')).toEqual(days);
    const resetIds = projectProgrammeImport(programme, '2028-02-26').map(day => day.occurrenceId);
    expect(resetIds.some(id => days.some(day => day.occurrenceId === id))).toBe(false);
  });

  it('applies only authored progression to an independent projected template without changing source or history', () => {
    const programme = parseFixture();
    const result = projectProgrammeImport(programme, '2027-12-30');
    expect(result[2].date).toBe('2028-01-01');
    expect(result[0].template?.steps[1]).toMatchObject({ sets: 3, reps: 8, loadKg: 2.5, restSeconds: 90 });
    expect(result[28].template?.steps[1]).toMatchObject({ sets: 3, reps: 9, loadKg: null, restSeconds: 90 });
    expect(programme.templates[0].steps[1]).toMatchObject({ reps: 8, loadKg: 2.5 });
    expect(result[0].template?.steps[1].primaryMuscles).not.toBe(programme.templates[0].steps[1].primaryMuscles);
  });

  it('rejects unsupported keys, duplicate and escaped duplicate JSON fields without revealing imported text', () => {
    expect(() => parseProgrammeImport('{broken')).toThrow(/expected valid JSON/);
    expect(() => parseProgrammeImport('{"name":"Fictional","n\\u0061me":"redacted"}')).toThrow(/duplicate JSON field/);
    const unknown = { ...fixture(), 'folder marker not for display': 'fictional text' };
    expect(() => parseProgrammeImport(JSON.stringify(unknown))).toThrow(/^Invalid programme at programme: unsupported field\.$/);
    expect(() => parseProgrammeImport(JSON.stringify({ ...fixture(), schemaVersion: 2 }))).toThrow(/unsupported version/);
    expect(() => parseProgrammeImport('é'.repeat(MAX_PROGRAMME_IMPORT_BYTES / 2 + 1))).toThrow(/exceeds the size limit/);
  });

  it('rejects invalid counts, unknown template references, duplicate identities and rest prescriptions', () => {
    const input = fixture();
    input.weeks[0].days.pop();
    expect(() => parseProgrammeImport(JSON.stringify(input))).toThrow(/expected 7 items/);
    input.weeks = fixture().weeks;
    input.weeks[0].days[0].templateId = 'missing';
    expect(() => parseProgrammeImport(JSON.stringify(input))).toThrow(/unknown template/);
    input.weeks = fixture().weeks;
    input.weeks[0].days[1].templateId = 'foundation';
    expect(() => parseProgrammeImport(JSON.stringify(input))).toThrow(/rest cannot have a workout/);
    input.weeks = fixture().weeks;
    input.templates.push(input.templates[0]);
    expect(() => parseProgrammeImport(JSON.stringify(input))).toThrow(/duplicate identifier/);
  });

  it('rejects duplicate or unknown override identifiers and bad numeric limits without clamping', () => {
    const input = fixture();
    const last = input.weeks[4].days[0];
    last.overrides = [{ stepId: 'main', reps: 1001, loadKg: null }];
    expect(() => parseProgrammeImport(JSON.stringify(input))).toThrow(/whole number from 1 to 1000/);
    last.overrides = [{ stepId: 'missing', reps: 9, loadKg: null }];
    expect(() => parseProgrammeImport(JSON.stringify(input))).toThrow(/unknown step/);
    last.overrides = [{ stepId: 'main', reps: 9, loadKg: null }, { stepId: 'main', reps: 10, loadKg: null }];
    expect(() => parseProgrammeImport(JSON.stringify(input))).toThrow(/duplicate identifier/);
  });

  it('rejects over-budget authored phases, impossible prescribed rest, and invalid calendar dates', () => {
    const input = fixture();
    input.sessionDurationCapMinutes = 40;
    expect(() => parseProgrammeImport(JSON.stringify(input))).toThrow(/session duration exceeds the cap/);
    input.sessionDurationCapMinutes = 45;
    input.templates[0].steps[0].durationMinutes = 1e-20;
    expect(() => parseProgrammeImport(JSON.stringify(input))).toThrow(/positive duration/);
    input.templates[0].steps[0].durationMinutes = 5;
    input.templates[0].steps[1].sets = 50;
    expect(() => parseProgrammeImport(JSON.stringify(input))).toThrow(/prescribed rest exceeds the step duration/);
    const programme = parseFixture();
    expect(() => projectProgrammeImport(programme, '2027-02-29')).toThrow(/invalid calendar date/);
    expect(() => projectProgrammeImport(programme, '2099-12-31')).toThrow(/projected dates exceed/);
  });
});
