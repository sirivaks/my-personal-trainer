import { expect, it } from 'vitest';
import { createMealRotation, resolveMealRotationDay, swapPlannedMeal, type MealRotation } from './mealRotation';

const repeat: MealRotation = {
  recipes: [
    { id: 'a', name: 'Fictional oats', method: 'Stir and serve.' },
    { id: 'b', name: 'Fictional soup', method: 'Warm and serve.' },
    { id: 'c', name: 'Fictional rice bowl', method: 'Assemble and serve.' },
  ],
  menus: [
    { id: 'a', name: 'Menu A', meals: { lunch: 'a', dinner: 'b' } },
    { id: 'b', name: 'Menu B', meals: { lunch: 'b' } },
    { id: 'c', name: 'Menu C', meals: { lunch: 'c' } },
  ],
  week: {
    Monday: { kind: 'menu', menuId: 'a' }, Tuesday: { kind: 'menu', menuId: 'b' },
    Wednesday: { kind: 'menu', menuId: 'c' }, Thursday: { kind: 'menu', menuId: 'a' },
    Friday: { kind: 'menu', menuId: 'b' }, Saturday: { kind: 'menu', menuId: 'c' },
    Sunday: { kind: 'flexible' },
  },
};

it('resolves authored slots by civil date across year and week boundaries', () => {
  const rotation = createMealRotation(repeat);
  expect(['2025-12-29', '2025-12-30', '2025-12-31', '2026-01-01', '2026-01-02', '2026-01-03', '2026-01-04', '2026-01-05']
    .map(date => resolveMealRotationDay(rotation, date).menu?.id)).toEqual(['a', 'b', 'c', 'a', 'b', 'c', undefined, 'a']);
  expect(() => resolveMealRotationDay(rotation, '2026-02-30')).toThrow('calendar date');
});

it('allows a different user to choose different flexible days and repeat a different menu', () => {
  const rotation = createMealRotation({ ...repeat, week: { ...repeat.week, Monday: { kind: 'flexible' }, Sunday: { kind: 'menu', menuId: 'c' } } });
  expect(resolveMealRotationDay(rotation, '2026-01-04').meals.lunch?.id).toBe('c');
  expect(resolveMealRotationDay(rotation, '2026-01-05').meals).toEqual({});
});

it('swaps one dated slot without changing another slot, date or base menu; can reset', () => {
  const rotation = createMealRotation(repeat);
  const date = '2026-01-05';
  const swaps = swapPlannedMeal(rotation, [], date, 'lunch', 'c');
  expect(resolveMealRotationDay(rotation, date, swaps).meals).toMatchObject({ lunch: { id: 'c' }, dinner: { id: 'b' } });
  expect(swapPlannedMeal(rotation, swaps, date, 'lunch', 'c')).toBe(swaps);
  expect(resolveMealRotationDay(rotation, '2026-01-12', swaps).meals.lunch?.id).toBe('a');
  expect(resolveMealRotationDay(rotation, date).meals.lunch?.id).toBe('a');
  expect(resolveMealRotationDay(rotation, date, swapPlannedMeal(rotation, swaps, date, 'lunch', null)).meals.lunch?.id).toBe('a');
  const flexible = swapPlannedMeal(rotation, swaps, '2026-01-04', 'dinner', 'b');
  expect(resolveMealRotationDay(rotation, '2026-01-04', flexible)).toMatchObject({ day: { kind: 'flexible' }, meals: { dinner: { id: 'b' } } });
  expect(() => swapPlannedMeal(rotation, flexible, date, 'lunch', 'absent')).toThrow('this collection');
});

it('rejects missing references and duplicate recipe or menu IDs', () => {
  expect(() => createMealRotation({ ...repeat, recipes: [...repeat.recipes, repeat.recipes[0]] })).toThrow('duplicate recipe');
  expect(() => createMealRotation({ ...repeat, menus: [...repeat.menus, repeat.menus[0]] })).toThrow('duplicate menu');
  expect(() => createMealRotation({ ...repeat, menus: [{ ...repeat.menus[0], meals: { lunch: 'absent' } }] })).toThrow('Unknown meal');
  expect(() => createMealRotation({ ...repeat, week: { ...repeat.week, Monday: { kind: 'menu', menuId: 'absent' } } })).toThrow('known menu');
});
