import { DEMO_ACCOUNTS, MEAL_SLOTS, type MealSlot } from '../domain/models';
import { NUTRIENT_LIMITS, parseNutrientSource, validNutrientAmount, type NutrientKey } from '../domain/nutrition';
import {
  ROTATION_WEEKDAYS, createMealRotation, resolveMealRotationDay, type MealRotationPlan,
  type Recipe, type RotationDay, type RotationWeekday,
} from '../domain/mealRotation';

export const MAX_ROTATION_RECIPES = 16;
export const MAX_ROTATION_MENUS = 8;
const MAX_ROTATION_SWAPS = 180;
const MAX_ROTATION_CHARS = 96_000;
const ACTIVE_SESSION_KEY = 'eluniva:synthetic:active:v1';
export type { MealPlanTargets, MealRotationPlan } from '../domain/mealRotation';
type RotationEnvelope = { version: 1; owner: string; plan: MealRotationPlan };
type LocalStore = Pick<Storage, 'getItem' | 'setItem'>;
type LocalLocks = Pick<LockManager, 'request'>;
export type RotationRead = Readonly<{ raw: string | null; plan: MealRotationPlan | null }>;

const invalid = () => new Error('The fictional meal plan could not be verified.');
function record(value: unknown, required: readonly string[], optional: readonly string[] = []): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid();
  const r = value as Record<string, unknown>;
  if (required.some(key => !Object.hasOwn(r, key)) || Object.keys(r).some(key => !required.includes(key) && !optional.includes(key))) throw invalid();
  return r;
}
function boundedText(value: unknown, limit: number): string {
  if (typeof value !== 'string' || value.length > limit || !value.trim()) throw invalid();
  return value.trim();
}
function list(value: unknown, max: number): unknown[] {
  if (!Array.isArray(value) || value.length > max) throw invalid();
  return value;
}

function readPlannedNutrition(value: unknown) {
  const nutrientKeys = Object.keys(NUTRIENT_LIMITS) as NutrientKey[];
  const raw = record(value, ['source'], nutrientKeys);
  const source = parseNutrientSource(raw.source);
  const values: Partial<Record<NutrientKey, number>> = {};
  for (const key of nutrientKeys) {
    if (!Object.hasOwn(raw, key)) continue;
    const amount = raw[key];
    if (!validNutrientAmount(amount, key) || Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-7) throw invalid();
    values[key] = amount;
  }
  if (!source || !Object.keys(values).length) throw invalid();
  return { ...values, source };
}

export function validateMealRotationPlan(value: unknown): MealRotationPlan {
  const p = record(value, ['rotation', 'swaps'], ['targets']);
  const r = record(p.rotation, ['recipes', 'menus', 'week']);
  const recipes = list(r.recipes, MAX_ROTATION_RECIPES).map(value => {
    const item = record(value, ['id', 'name', 'method'], ['portion', 'nutrition']);
    return { id: boundedText(item.id, 48), name: boundedText(item.name, 80), method: boundedText(item.method, 800),
      ...(Object.hasOwn(item, 'portion') ? { portion: boundedText(item.portion, 60) } : {}),
      ...(Object.hasOwn(item, 'nutrition') ? { nutrition: readPlannedNutrition(item.nutrition) } : {}) };
  });
  const menus = list(r.menus, MAX_ROTATION_MENUS).map(value => {
    const item = record(value, ['id', 'name', 'meals']);
    const meals = record(item.meals, [], MEAL_SLOTS);
    const clean: Partial<Record<MealSlot, string>> = {};
    for (const slot of MEAL_SLOTS) if (Object.hasOwn(meals, slot)) clean[slot] = boundedText(meals[slot], 48);
    return { id: boundedText(item.id, 48), name: boundedText(item.name, 80), meals: clean };
  });
  const week = {} as Record<RotationWeekday, RotationDay>;
  const days = record(r.week, ROTATION_WEEKDAYS);
  for (const day of ROTATION_WEEKDAYS) {
    const item = record(days[day], ['kind'], ['menuId']);
    if (item.kind === 'flexible' && !Object.hasOwn(item, 'menuId')) week[day] = { kind: 'flexible' };
    else if (item.kind === 'menu') week[day] = { kind: 'menu', menuId: boundedText(item.menuId, 48) };
    else throw invalid();
  }
  const rotation = createMealRotation({ menus, recipes, week });
  const used = new Set<string>();
  const swaps = list(p.swaps, MAX_ROTATION_SWAPS).map(value => {
    const item = record(value, ['date', 'slot', 'recipeId']);
    const date = boundedText(item.date, 10);
    resolveMealRotationDay(rotation, date);
    const slot = MEAL_SLOTS.find(slot => slot === item.slot);
    const recipeId = boundedText(item.recipeId, 48);
    if (!slot || !recipes.some(recipe => recipe.id === recipeId) || used.has(date + ':' + slot)) throw invalid();
    used.add(date + ':' + slot);
    return { date, slot, recipeId };
  });
  return { rotation, swaps, ...(Object.hasOwn(p, 'targets') ? { targets: readPlannedNutrition(p.targets) } : {}) };
}

/** A recipe ID is stable; refuse deletion until all planned uses have been removed. */
export function putRotationRecipe(plan: MealRotationPlan, item: Recipe): MealRotationPlan {
  const recipes = plan.rotation.recipes.some(recipe => recipe.id === item.id) ?
    plan.rotation.recipes.map(recipe => recipe.id === item.id ? item : recipe) : [...plan.rotation.recipes, item];
  return validateMealRotationPlan({ ...plan, rotation: { ...plan.rotation, recipes } });
}
export function deleteRotationRecipe(plan: MealRotationPlan, id: string): MealRotationPlan {
  if (plan.swaps.some(swap => swap.recipeId === id) || plan.rotation.menus.some(menu => Object.values(menu.meals).includes(id))) {
    throw new Error('Remove this recipe from menus and dated swaps before deleting it.');
  }
  return validateMealRotationPlan({ ...plan, rotation: { ...plan.rotation, recipes: plan.rotation.recipes.filter(recipe => recipe.id !== id) } });
}

export function localMealRotationKey(owner: string): string {
  if (!DEMO_ACCOUNTS.some(account => owner === account.id)) throw invalid();
  return 'eluniva:synthetic:meal-rotation:v1:' + owner;
}
export function readLocalMealRotation(storage: LocalStore, owner: string): RotationRead {
  const key = localMealRotationKey(owner);
  if (storage.getItem(ACTIVE_SESSION_KEY) !== owner) throw new Error('The fictional meal plan session changed. Sign in again.');
  const raw = storage.getItem(key);
  if (raw === null) return { raw, plan: null };
  if (raw.length > MAX_ROTATION_CHARS) throw invalid();
  const value = record(JSON.parse(raw), ['version', 'owner', 'plan']);
  if (value.version !== 1 || value.owner !== owner) throw invalid();
  return { raw, plan: validateMealRotationPlan(value.plan) };
}

export async function writeLocalMealRotation(
  storage: LocalStore, locks: LocalLocks | undefined, owner: string, previous: RotationRead, proposal: MealRotationPlan,
): Promise<RotationRead> {
  const key = localMealRotationKey(owner);
  if (storage.getItem(ACTIVE_SESSION_KEY) !== owner) throw new Error('The fictional meal plan session changed. Sign in again.');
  if (!locks) throw new Error('This browser cannot safely save the fictional meal plan.');
  const next: RotationEnvelope = { version: 1, owner, plan: validateMealRotationPlan(proposal) };
  const raw = JSON.stringify(next);
  if (raw.length > MAX_ROTATION_CHARS) throw invalid();
  return locks.request(key, async () => {
    const current = readLocalMealRotation(storage, owner);
    if (current.raw !== previous.raw) throw new Error('The fictional meal plan changed in another tab. Reopen Nutrition and try again.');
    if (current.raw !== raw) storage.setItem(key, raw);
    const verified = readLocalMealRotation(storage, owner);
    if (verified.raw !== raw) throw new Error('The fictional meal plan save could not be verified.');
    return verified;
  });
}
