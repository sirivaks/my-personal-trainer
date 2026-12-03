// Schema-aligned types. Regenerate with supabase gen types typescript --local when the full stack is available.
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]
type Owned = { id: string; owner_id: string; created_at: string }
type Dated = Owned & { local_date: string }
type Plan = Owned & { week_start: string; time_zone: string; revision: number; days: Json; status: 'draft' | 'active' | 'superseded' }
type Workout = Dated & { workout_name: string; outcome: 'completed' | 'modified' | 'skipped' | 'recovery_chosen' | 'stopped'; load_kg: number | null; exercises: Json }
type Meal = Dated & { meal_name: string; portion: string | null; calories: number | null; protein_g: number | null; carbs_g: number | null; fat_g: number | null; fibre_g: number | null }
type Steps = Dated & { steps: number }
type WorkoutTemplate = Owned & { name: string; exercises: Json }
type ScheduledWorkout = Dated & { name: string; exercises: Json; template_id: string }
type WithDefaults<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>
type Table<Row, Insert, Update> = { Row: Row; Insert: Insert; Update: Update; Relationships: [] }
export type Database = {
  public: {
    Tables: {
      weekly_plans: Table<Plan, WithDefaults<Plan, 'owner_id' | 'created_at' | 'status'>, Partial<Pick<Plan, 'days' | 'time_zone'>>>
      workout_logs: Table<Workout, WithDefaults<Workout, 'owner_id' | 'created_at' | 'load_kg' | 'exercises'>, Partial<Pick<Workout, 'workout_name' | 'outcome' | 'load_kg' | 'exercises'>>>
      meal_logs: Table<Meal, WithDefaults<Meal, 'owner_id' | 'created_at' | 'portion' | 'calories' | 'protein_g' | 'carbs_g' | 'fat_g' | 'fibre_g'>, Partial<Pick<Meal, 'meal_name' | 'portion' | 'calories' | 'protein_g' | 'carbs_g' | 'fat_g' | 'fibre_g'>>>
      workout_templates: Table<WorkoutTemplate, WithDefaults<WorkoutTemplate, 'owner_id' | 'created_at'>, Partial<Pick<WorkoutTemplate, 'name' | 'exercises'>>>
      scheduled_workouts: Table<ScheduledWorkout, WithDefaults<ScheduledWorkout, 'owner_id' | 'created_at'>, Record<never, never>>
      steps_logs: Table<Steps, WithDefaults<Steps, 'owner_id' | 'created_at'>, Partial<Pick<Steps, 'steps'>>>
    }
    Views: Record<never, never>
    Functions: { activate_weekly_plan: { Args: { p_plan_id: string }; Returns: string } }
    Enums: Record<never, never>
    CompositeTypes: Record<never, never>
  }
}
