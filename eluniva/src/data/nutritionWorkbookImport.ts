import { MEAL_SLOTS, type MealSlot } from '../domain/models';
import { ROTATION_WEEKDAYS, type RotationWeekday } from '../domain/mealRotation';
import { validNutrientAmount, type NutrientKey } from '../domain/nutrition';

/** Native workbook structure only; no account identity or plan values are built into the reader. */
export const NATIVE_NUTRITION_RANGES = [
  'Programme!A1:B129', 'Rotation!A1:B16', 'Recipes!A1:J257', 'Ingredients!A1:I1025',
  'Daily_totals!A1:F65', 'Coffee!A1:E129',
] as const;

export type NativeNutrients = Readonly<Record<NutrientKey, number | null>>;
type Scalar = string | number | null;
type NativeRow = readonly unknown[];
export type NativeNutritionTabs = Readonly<Record<string, readonly NativeRow[]>>;
export type NativeNutritionIngredient = Readonly<{
  id: string; quantity: number | null; unit: string | null; nutrients: NativeNutrients;
}>;
export type NativeNutritionRecipe = Readonly<{
  id: string; slot: MealSlot | 'alternative'; name: string; instructions: string | null;
  nutrients: NativeNutrients; ingredients: readonly NativeNutritionIngredient[];
}>;
export type NativeNutritionMenu = Readonly<{ id: string; recipes: readonly NativeNutritionRecipe[]; totals: NativeNutrients | null }>;
export type NativeNutritionPlan = Readonly<{
  version: string;
  programme: Readonly<Record<string, Scalar>>;
  targets: NativeNutrients;
  targetLabels: Readonly<Record<NutrientKey, string | null>>;
  days: Readonly<Record<RotationWeekday, Readonly<{ menuId: string; flexible: boolean }>>>;
  menus: readonly NativeNutritionMenu[];
  alternatives: readonly NativeNutritionRecipe[];
  coffee: readonly Readonly<{ item: string; quantity: number | null; unit: string | null; calories: number | null; note: string | null }>[];
}>;

const nutritionColumns = ['kcal', 'protein_g', 'carbs_g', 'fat_g', 'fibre_g'] as const;
type FoodColumn = (typeof nutritionColumns)[number];
const fields = {
  Programme: ['field', 'value'], Rotation: ['weekday', 'menu_id'],
  Recipes: ['recipe_id', 'menu_id', 'meal_slot', 'name', 'instructions', ...nutritionColumns],
  Ingredients: ['recipe_id', 'ingredient_id', 'quantity', 'unit', ...nutritionColumns],
  Daily_totals: ['menu_id', ...nutritionColumns],
  Coffee: ['item', 'quantity', 'unit', 'kcal', 'note'],
} as const;
type TabName = keyof typeof fields;
const limits: Record<TabName, number> = { Programme: 128, Rotation: 15, Recipes: 256, Ingredients: 1024, Daily_totals: 64, Coffee: 128 };
function invalid(): never {
  throw new Error('The Nutrition workbook could not be read in its saved format.');
}
const blank = (value: unknown) => value == null || (typeof value === 'string' && value.trim() === '');
function text(value: unknown, max: number): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max ||
      Array.from(value).some(character => {
        const code = character.charCodeAt(0);
        return (code < 32 && code !== 9 && code !== 10 && code !== 13) || code === 127;
      })) return invalid();
  return value.trim();
}
const optionalText = (value: unknown, max: number): string | null => blank(value) ? null : text(value, max);
function identifier(value: unknown): string {
  const id = text(value, 120);
  return /^[a-z0-9][a-z0-9_.-]*$/i.test(id) ? id : invalid();
}
function decimal(value: unknown): number | null {
  if (blank(value)) return null;
  if (typeof value === 'string' && !/^\d+(?:\.\d+)?$/.test(value.trim())) return invalid();
  if (typeof value !== 'number' && typeof value !== 'string') return invalid();
  const result = Number(value);
  return Number.isFinite(result) && result >= 0 ? result : invalid();
}
function nutrient(value: unknown, key: NutrientKey): number | null {
  const amount = decimal(value);
  return amount === null || validNutrientAmount(amount, key) ? amount : invalid();
}
function nutrients(get: (column: FoodColumn) => unknown): NativeNutrients {
  return {
    calories: nutrient(get('kcal'), 'calories'), protein: nutrient(get('protein_g'), 'protein'),
    carbs: nutrient(get('carbs_g'), 'carbs'), fat: nutrient(get('fat_g'), 'fat'), fibre: nutrient(get('fibre_g'), 'fibre'),
  };
}
function quantity(value: unknown): number | null {
  const amount = decimal(value);
  return amount === null || amount <= 100_000 ? amount : invalid();
}
function rows<K extends TabName>(tabs: NativeNutritionTabs, name: K): Record<(typeof fields)[K][number], unknown>[] {
  const input = Object.hasOwn(tabs, name) ? tabs[name] : undefined;
  const expected: readonly string[] = fields[name];
  if (!Array.isArray(input) || input.length === 0 || input.length > limits[name]) return invalid();
  const [headers, ...entries] = input;
  if (!Array.isArray(headers) || headers.length !== expected.length ||
      headers.some(key => typeof key !== 'string' || !expected.includes(key)) || new Set(headers).size !== expected.length) return invalid();
  const out: Record<(typeof fields)[K][number], unknown>[] = [];
  for (const row of entries) {
    if (!Array.isArray(row) || row.length > expected.length) return invalid();
    if (row.every(blank)) continue;
    out.push(Object.fromEntries(expected.map(key => [key, row[headers.indexOf(key)]])) as Record<(typeof fields)[K][number], unknown>);
  }
  return out;
}

/** Parse bounded Sheets get/batchGet values fetched with UNFORMATTED_VALUE. This never edits the sheet. */
export function parseNativeNutrition(tabs: NativeNutritionTabs): NativeNutritionPlan {
  const metadata = new Map<string, Scalar>();
  for (const row of rows(tabs, 'Programme')) {
    const key = identifier(row.field);
    if (!/^[a-z][a-z0-9_]*$/.test(key) || metadata.has(key)) return invalid();
    const raw = row.value;
    if (typeof raw === 'number' && !Number.isFinite(raw)) return invalid();
    metadata.set(key, typeof raw === 'number' ? raw : optionalText(raw, 2000));
  }
  const rawVersion = metadata.get('version');
  const version = typeof rawVersion === 'number' ? String(rawVersion) : text(rawVersion, 64);
  const targetValue = (key: FoodColumn) => metadata.get(key === 'kcal' ? 'energy_kcal_approx' : key);
  const readTarget = (key: FoodColumn) => {
    const raw = targetValue(key);
    // Source-authored ranges and qualifiers are display text, not scalar estimates.
    return typeof raw === 'string' && !/^\d+(?:\.\d+)?$/.test(raw) ? null : raw;
  };
  const targets = nutrients(readTarget);
  const asLabel = (key: FoodColumn) => {
    const value = targetValue(key);
    return typeof value === 'string' ? value : null;
  };
  const targetLabels = {
    calories: asLabel('kcal'), protein: asLabel('protein_g'), carbs: asLabel('carbs_g'),
    fat: asLabel('fat_g'), fibre: asLabel('fibre_g'),
  };

  const days = new Map<RotationWeekday, { menuId: string; flexible: boolean }>();
  for (const row of rows(tabs, 'Rotation')) {
    const weekday = ROTATION_WEEKDAYS.find(day => day === row.weekday);
    if (!weekday || days.has(weekday)) return invalid();
    const menuId = identifier(row.menu_id);
    // Native Rotation rows only assign menus. No flexible day is inferred from a weekday or a guessed ID.
    days.set(weekday, { menuId, flexible: false });
  }
  if (days.size !== ROTATION_WEEKDAYS.length) return invalid();
  const menuIds = new Set(Array.from(days.values(), day => day.menuId));

  const recipes = new Map<string, { menuId: string; recipe: NativeNutritionRecipe }>();
  const ingredients = new Map<string, NativeNutritionIngredient[]>();
  const slotsUsed = new Map<string, Set<MealSlot>>();
  for (const row of rows(tabs, 'Recipes')) {
    const id = identifier(row.recipe_id), menuId = identifier(row.menu_id);
    const slot = row.meal_slot === 'alternative' ? 'alternative' : MEAL_SLOTS.find(s => s === row.meal_slot);
    if (!slot || recipes.has(id)) return invalid();
    if (slot !== 'alternative') {
      if (!menuIds.has(menuId)) return invalid();
      const used = slotsUsed.get(menuId) ?? new Set<MealSlot>();
      if (used.has(slot)) return invalid();
      used.add(slot);
      slotsUsed.set(menuId, used);
    }
    const items: NativeNutritionIngredient[] = [];
    ingredients.set(id, items);
    recipes.set(id, { menuId, recipe: {
      id, slot, name: text(row.name, 200), instructions: optionalText(row.instructions, 4000),
      nutrients: nutrients(key => row[key]), ingredients: items,
    } });
  }
  for (const row of rows(tabs, 'Ingredients')) {
    const items = ingredients.get(identifier(row.recipe_id));
    if (!items) return invalid();
    items.push({
      id: text(row.ingredient_id, 160), quantity: quantity(row.quantity), unit: optionalText(row.unit, 48),
      nutrients: nutrients(key => row[key]),
    });
  }

  const totals = new Map<string, NativeNutrients>();
  for (const row of rows(tabs, 'Daily_totals')) {
    const id = identifier(row.menu_id);
    if (!menuIds.has(id) || totals.has(id)) return invalid();
    totals.set(id, nutrients(key => row[key]));
  }
  const menus: NativeNutritionMenu[] = [];
  for (const id of menuIds) {
    const scheduled = Array.from(recipes.values())
      .filter(entry => entry.menuId === id && entry.recipe.slot !== 'alternative').map(entry => entry.recipe);
    if (!scheduled.length) return invalid();
    menus.push({ id, recipes: scheduled, totals: totals.get(id) ?? null });
  }
  return {
    version, programme: Object.fromEntries(metadata), targets, targetLabels,
    days: Object.fromEntries(days) as Record<RotationWeekday, { menuId: string; flexible: boolean }>,
    menus,
    alternatives: Array.from(recipes.values()).filter(entry => entry.recipe.slot === 'alternative').map(entry => entry.recipe),
    coffee: rows(tabs, 'Coffee').map(row => ({
      item: text(row.item, 160), quantity: quantity(row.quantity), unit: optionalText(row.unit, 48),
      calories: nutrient(row.kcal, 'calories'), note: optionalText(row.note, 1200),
    })),
  };
}
