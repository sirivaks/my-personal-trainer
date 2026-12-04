import type { MealLog } from './models';

export const NUTRIENT_LIMITS = { calories: 20_000, protein: 1_000, carbs: 1_000, fat: 1_000, fibre: 500 } as const;
export type NutrientKey = keyof typeof NUTRIENT_LIMITS;
export type NutrientDetail =
  | { kind: 'reported'; source: string }
  | { kind: 'estimated'; source: string }
  | { kind: 'range'; low: number; high: number; source: string };
export type NutrientDetails = Partial<Record<NutrientKey, NutrientDetail>>;

const keys = Object.keys(NUTRIENT_LIMITS) as NutrientKey[];
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
export const validNutrientAmount = (v: unknown, key: NutrientKey): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= NUTRIENT_LIMITS[key];
export function parseNutrientSource(raw: unknown): string | null {
  if (typeof raw !== 'string' || Array.from(raw).some(character => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)) return null;
  const source = raw.trim();
  return source.length > 0 && source.length <= 120 ? source : null;
}

/** Normalizes known metadata keys for stable storage/retry comparison; never silently drops corrupt evidence. */
export function normalizeNutrientDetails(
  raw: unknown, values: Pick<MealLog, NutrientKey>,
): { ok: true; details?: NutrientDetails } | { ok: false } {
  if (raw === undefined) return { ok: true };
  if (!isObject(raw) || Object.keys(raw).some(k => !Object.hasOwn(NUTRIENT_LIMITS, k))) return { ok: false };
  const details: NutrientDetails = {};
  for (const key of keys) {
    if (!Object.hasOwn(raw, key)) continue;
    const value = raw[key];
    if (!isObject(value)) return { ok: false };
    const source = parseNutrientSource(value.source);
    if (!source) return { ok: false };
    switch (value.kind) {
      case 'reported': case 'estimated':
        if (!validNutrientAmount(values[key], key)) return { ok: false };
        details[key] = { kind: value.kind, source };
        break;
      case 'range': {
        const { low, high } = value;
        if (values[key] !== null || !validNutrientAmount(low, key) || !validNutrientAmount(high, key) || low >= high) {
          return { ok: false };
        }
        details[key] = { kind: 'range', low, high, source };
        break;
      }
      default: return { ok: false };
    }
  }
  return Object.keys(details).length ? { ok: true, details } : { ok: true };
}

export function summarizeNutrient(meals: readonly MealLog[], key: NutrientKey) {
  let subtotal = 0, supplied = 0, estimated = 0, rangeOnly = 0;
  for (const meal of meals) {
    const detail = meal.nutrientDetails?.[key];
    if (detail?.kind === 'range') {
      if (meal[key] === null && validNutrientAmount(detail.low, key) && validNutrientAmount(detail.high, key) && detail.low < detail.high) rangeOnly++;
      continue;
    }
    const value = meal[key];
    if (!validNutrientAmount(value, key)) continue;
    supplied++;
    subtotal += value;
    if (detail?.kind === 'estimated') estimated++;
  }
  return { subtotal: supplied ? Math.round(subtotal * 100) / 100 : null, supplied, eligible: meals.length, estimated, rangeOnly };
}
export function formatNutrientSubtotal(summary: ReturnType<typeof summarizeNutrient>, unit: string) {
  return summary.subtotal === null ? 'Not recorded' : (summary.estimated ? '~' : '') + summary.subtotal + ' ' + unit;
}
