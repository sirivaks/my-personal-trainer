import { describe, expect, it } from 'vitest';
import type { MealLog } from './models';
import { formatNutrientSubtotal, normalizeNutrientDetails, summarizeNutrient } from './nutrition';

const meal = (id: string, changes: Partial<MealLog> = {}): MealLog => ({
  id, name: 'Fictional meal', date: '2026-12-07', portion: null, calories: null,
  protein: null, carbs: null, fat: null, fibre: null, ...changes,
});

describe('nutrition evidence and totals', () => {
  it('covers explicit zero and user estimates but excludes range-only and unknown from scalar coverage', () => {
    const totals = summarizeNutrient([
      meal('estimate', { fibre: 3, nutrientDetails: { fibre: { kind: 'estimated', source: 'Synthetic estimate v1' } } }),
      meal('zero', { fibre: 0 }),
      meal('range', { nutrientDetails: { fibre: { kind: 'range', low: 2, high: 4, source: 'Synthetic range v1' } } }),
      meal('unknown'),
    ], 'fibre');
    expect(totals).toEqual({ subtotal: 3, supplied: 2, eligible: 4, estimated: 1, rangeOnly: 1 });
    expect(formatNutrientSubtotal(totals, 'g')).toBe('~3 g');
    expect(formatNutrientSubtotal(summarizeNutrient([meal('zero', { fibre: 0 })], 'fibre'), 'g')).toBe('0 g');
    expect(formatNutrientSubtotal(summarizeNutrient([], 'fibre'), 'g')).toBe('Not recorded');
    expect(summarizeNutrient([meal('range', { nutrientDetails: { fibre: { kind: 'range', low: 2, high: 4, source: 'Synthetic fixture' } } })], 'fibre'))
      .toEqual({ subtotal: null, supplied: 0, estimated: 0, rangeOnly: 1, eligible: 1 });
  });
  it('normalizes reported, estimated, and bounded range provenance without altering supplied precision', () => {
    const values = meal('validated', { calories: 42, fibre: 0 });
    const raw = {
      fibre: { kind: 'reported', source: 'Synthetic label v2  ' },
      calories: { kind: 'estimated', source: ' Synthetic source v1' },
      protein: { kind: 'range', low: 0, high: 12.34, source: 'Synthetic range v2' },
    };
    const result = normalizeNutrientDetails(raw, values);
    expect(result).toEqual({ ok: true, details: {
      calories: { kind: 'estimated', source: 'Synthetic source v1' },
      protein: { kind: 'range', low: 0, high: 12.34, source: 'Synthetic range v2' },
      fibre: { kind: 'reported', source: 'Synthetic label v2' },
    } });
    expect(result.ok && Object.keys(result.details!)).toEqual(['calories', 'protein', 'fibre']);
  });
  it('rejects unsupported source entries rather than quietly altering their interpretation', () => {
    const values = meal('invalid', { protein: 3 });
    for (const raw of [
      { fibre: { kind: 'range', low: 4, high: 2, source: 'Synthetic' } },
      { fibre: { kind: 'range', low: 2, high: 500.1, source: 'Synthetic' } },
      { fibre: { kind: 'range', low: 2, high: 5, source: '' } },
      { fibre: { kind: 'estimated', source: 'No scalar' } },
      { fibre: { kind: 'unknown', source: 'Synthetic' } },
      { protein: { kind: 'range', low: 0, high: 3, source: 'Conflict with scalar' } },
      { protein: { kind: 'estimated', source: '\nSynthetic' } },
      { unrelated: { kind: 'estimated', source: 'Unknown metric' } },
    ]) expect(normalizeNutrientDetails(raw, values)).toEqual({ ok: false });
    expect(normalizeNutrientDetails(undefined, values)).toEqual({ ok: true });
  });
});
