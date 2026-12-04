/** Serialization constraints, not targets or recommended training amounts. */
export const WORKOUT_ACTUAL_MAX = { sets: 50, reps: 1000, loadKg: 500 } as const
export type WorkoutActualField = keyof typeof WORKOUT_ACTUAL_MAX

/** Blank means intentionally unrecorded; undefined means invalid. */
export function parseWorkoutActual(field: WorkoutActualField, raw: string): number | null | undefined {
  const value = raw.trim()
  if (!value) return null
  if (field !== 'loadKg' && !/^\d+$/.test(value)) return undefined
  const amount = Number(value)
  return Number.isFinite(amount) && amount >= 0 && amount <= WORKOUT_ACTUAL_MAX[field] ? amount : undefined
}
