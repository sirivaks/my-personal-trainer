import { MEAL_SLOTS, type MealSlot } from './models';
import type { NutrientKey } from './nutrition';

export const ROTATION_WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;
export type RotationWeekday = typeof ROTATION_WEEKDAYS[number];
export type Recipe = Readonly<{ id: string; name: string; method: string; portion?: string; nutrition?: PlannedNutrition }>;
type MenuMeals = Readonly<Partial<Record<MealSlot, string>>>;
export type RotationMenu = Readonly<{ id: string; name: string; meals: MenuMeals }>;
export type RotationDay = Readonly<{ kind: 'menu'; menuId: string } | { kind: 'flexible' }>;
export type MealRotation = Readonly<{
  recipes: readonly Recipe[];
  menus: readonly RotationMenu[];
  week: Readonly<Record<RotationWeekday, RotationDay>>;
}>;
export type PlannedMealSwap = Readonly<{ date: string; slot: MealSlot; recipeId: string }>;
export type PlannedNutrition = Readonly<Partial<Record<NutrientKey, number>> & { source: string }>;
export type MealPlanTargets = PlannedNutrition;
export type MealRotationPlan = Readonly<{ rotation: MealRotation; swaps: readonly PlannedMealSwap[]; targets?: MealPlanTargets }>;
export type ResolvedRotationDay = Readonly<{
  weekday: RotationWeekday; day: RotationDay; menu?: RotationMenu;
  meals: Readonly<Partial<Record<MealSlot, Recipe>>>;
}>;

const validId = (id: string) => /^[a-z0-9][a-z0-9-]{0,47}$/.test(id);

/** User-defined weekly assignments, not a generation rule or consumption data. */
export function createMealRotation(input: MealRotation): MealRotation {
  const recipes = new Set<string>();
  for (const { id, name, method } of input.recipes) {
    if (!validId(id) || recipes.has(id) || !name.trim() || !method.trim()) throw Error('Invalid or duplicate recipe.');
    recipes.add(id);
  }
  const menus = new Set<string>();
  for (const { id, name, meals } of input.menus) {
    if (!validId(id) || menus.has(id) || !name.trim()) throw Error('Invalid or duplicate menu.');
    for (const [slot, recipeId] of Object.entries(meals)) {
      if (!(MEAL_SLOTS as readonly string[]).includes(slot) || !recipes.has(recipeId)) throw Error('Unknown meal slot or recipe.');
    }
    menus.add(id);
  }
  for (const weekday of ROTATION_WEEKDAYS) {
    const day = input.week[weekday];
    if (!(day?.kind === 'flexible' || (day?.kind === 'menu' && menus.has(day.menuId)))) throw Error('Choose a known menu or a flexible day for every weekday.');
  }
  return {
    recipes: input.recipes.map(recipe => ({ ...recipe, ...(recipe.nutrition ? { nutrition: { ...recipe.nutrition } } : {}) })),
    menus: input.menus.map(menu => ({ ...menu, meals: { ...menu.meals } })),
    week: Object.fromEntries(ROTATION_WEEKDAYS.map(day => [day, { ...input.week[day] }])) as Record<RotationWeekday, RotationDay>,
  };
}

function weekdayFor(date: string): RotationWeekday {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw Error('Choose a valid calendar date.');
  const civil = new Date(date + 'T12:00:00.000Z');
  if (!Number.isFinite(civil.getTime()) || civil.toISOString().slice(0, 10) !== date) throw Error('Choose a valid calendar date.');
  return ROTATION_WEEKDAYS[(civil.getUTCDay() + 6) % 7];
}

export function resolveMealRotationDay(rotation: MealRotation, date: string, swaps: readonly PlannedMealSwap[] = []): ResolvedRotationDay {
  const weekday = weekdayFor(date);
  const day = rotation.week[weekday];
  const menu = day.kind === 'menu' ? rotation.menus.find(option => option.id === day.menuId) : undefined;
  const meals: Partial<Record<MealSlot, Recipe>> = {};
  for (const slot of MEAL_SLOTS) {
    const recipeId = swaps.find(entry => entry.date === date && entry.slot === slot)?.recipeId ?? menu?.meals[slot];
    const recipe = rotation.recipes.find(option => option.id === recipeId);
    if (recipe) meals[slot] = recipe;
  }
  return { weekday, day, menu, meals };
}

/** Adjusts a single dated plan slot; history/diary are deliberately not inputs or outputs. */
export function swapPlannedMeal(
  rotation: MealRotation, swaps: readonly PlannedMealSwap[], date: string, slot: MealSlot, recipeId: string | null,
): readonly PlannedMealSwap[] {
  weekdayFor(date);
  if (!(MEAL_SLOTS as readonly string[]).includes(slot)) throw Error('Unknown meal slot.');
  if (recipeId !== null && !rotation.recipes.some(recipe => recipe.id === recipeId)) throw Error('Choose a recipe from this collection.');
  const previous = swaps.find(entry => entry.date === date && entry.slot === slot);
  if (previous?.recipeId === recipeId || (!previous && recipeId === null)) return swaps;
  const others = swaps.filter(entry => entry.date !== date || entry.slot !== slot);
  return recipeId === null ? others : [...others, { date, slot, recipeId }];
}
