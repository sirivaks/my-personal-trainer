import type { WorkoutLog } from './models';

export function countFinishedWorkouts(workouts: readonly WorkoutLog[]): number {
  return workouts.filter(({ outcome }) => outcome === 'completed' || outcome === 'modified').length;
}
