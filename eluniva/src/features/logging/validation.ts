export const nutrientFields = [
  ['cal', 'Calories', 'kcal'],
  ['protein', 'Protein', 'g'],
  ['carbs', 'Carbs', 'g'],
  ['fat', 'Fat', 'g'],
  ['fibre', 'Fibre', 'g'],
] as const;

export type NutrientField = (typeof nutrientFields)[number][0];
export type SuppliedNutrients = Record<NutrientField, number | null>;
export type NutritionInput = Record<NutrientField, string>;

export function parseNutrient(input: string):
  | { ok: true; value: number | null }
  | { ok: false; error: string } {
  const raw = input.trim();
  if (raw === '') return { ok: true, value: null };
  const n = Number(raw);
  if (!/^(?:[0-9]+(?:\.[0-9]{1,2})?|\.[0-9]{1,2})$/.test(raw) || !Number.isFinite(n) || n > 100_000) {
    return { ok: false, error: 'Enter 0 to 100,000 with up to two decimal places, or leave blank.' };
  }
  return { ok: true, value: n };
}

export function parseManualSteps(input: string):
  | { ok: true; value: number | null }
  | { ok: false; error: string } {
  const raw = input.trim();
  if (raw === '') return { ok: true, value: null };
  const n = Number(raw);
  if (!/^\d{1,6}$/.test(raw) || n > 100_000) {
    return { ok: false, error: 'Enter a whole number from 0 to 100,000, or leave blank.' };
  }
  return { ok: true, value: n };
}

export function numericCoverage(values: readonly unknown[]) {
  const supplied = values.filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
  return {
    subtotal: supplied.length ? Math.round(supplied.reduce((sum, value) => sum + value, 0) * 100) / 100 : null,
    supplied: supplied.length,
    eligible: values.length,
  };
}
