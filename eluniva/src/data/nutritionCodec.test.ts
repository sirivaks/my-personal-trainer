import { describe, expect, it } from 'vitest';
import type { MealLog } from '../domain/models';
import { cleanSheetsRow, decodeSheets, SHEETS_HEADER } from './sheetsCodec';

const base: MealLog = { id: 'food-1', date: '2026-12-07', name: 'Synthetic food', portion: null,
  calories: 0, protein: 12.5, carbs: null, fibre: null, fat: null, mealSlot: 'snack' };
const event = (meal: MealLog) => ['1', 'op-A', 'profile-a', 'meals', meal.id, 0, 'save', '2026-12-07T00:00:00.000Z', JSON.stringify(meal)];

describe('Sheets nutrition evidence', () => {
  it('reads existing rows unchanged and round-trips estimated, known-zero, range-only and unknown values', () => {
    expect(cleanSheetsRow('meals', base)).toEqual(base);
    const row: MealLog = { ...base, nutrientDetails: {
      calories: { kind: 'reported', source: 'Fictional package label v1' },
      protein: { kind: 'estimated', source: 'Fictional manual estimate' },
      fibre: { kind: 'range', low: 2, high: 4, source: 'Fictional range v1' },
    } };
    expect(decodeSheets([SHEETS_HEADER, event(row)], 'profile-a').snapshot.meals).toEqual([row]);
    expect(cleanSheetsRow('meals', row)).toEqual(row);
  });

  it('rejects a range carrying a scalar and forged malformed provenance', () => {
    const conflicting: MealLog = { ...base, nutrientDetails: {
      protein: { kind: 'range', low: 2, high: 4, source: 'Fictional range v1' },
    } };
    expect(() => cleanSheetsRow('meals', conflicting)).toThrow(/compatible/);
    expect(() => cleanSheetsRow('meals', { ...base, nutrientDetails: { fat: { kind: 'estimated', source: 'Fictional source' } } })).toThrow(/compatible/);
  });
});
