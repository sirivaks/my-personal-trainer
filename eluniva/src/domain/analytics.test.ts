import { expect, it } from 'vitest';
import { countFinishedWorkouts } from './analytics';
import type { WorkoutLog } from './models';

it('counts completed or modified actuals, never stopped or skipped partials or recovery', () => {
  const log = (outcome: WorkoutLog['outcome']): WorkoutLog => ({
    id: outcome, date: '2026-12-07', name: 'Fixture', outcome, loadKg: null,
    exercises: [{ name: 'Fixture movement', sets: 1, reps: 5, loadKg: null }],
  });
  expect(countFinishedWorkouts([log('stopped'), log('skipped'), log('recovery_chosen')])).toBe(0);
  expect(countFinishedWorkouts([log('completed'), log('modified'), log('stopped'), log('skipped')])).toBe(2);
});
