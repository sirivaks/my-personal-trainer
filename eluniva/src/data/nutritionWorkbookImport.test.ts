import { describe, expect, it } from 'vitest';
import { NATIVE_NUTRITION_RANGES, parseNativeNutrition } from './nutritionWorkbookImport';

const headers = ['kcal', 'protein_g', 'carbs_g', 'fat_g', 'fibre_g'];
function workbook(): Record<string, unknown[][]> {
  return {
    Programme: [
      ['field', 'value'], ['version', 'fixture-3'], ['schema', 'invented-test'], ['energy_kcal_approx', 1984],
      ['protein_g', '65–83'], ['carbs_g', 'near 194'], ['fat_g', '56'], ['fibre_g', null], ['coffee_baseline_kcal', 0],
    ],
    Rotation: [
      ['weekday', 'menu_id'],
      ['Monday', 'T'], ['Tuesday', 'U'], ['Wednesday', 'V'], ['Thursday', 'T'],
      ['Friday', 'U'], ['Saturday', 'V'], ['Sunday', 'W'],
    ],
    Recipes: [
      ['recipe_id', 'menu_id', 'meal_slot', 'name', 'instructions', ...headers],
      ['fixture-pancake', 'T', 'breakfast', 'Cloud pancakes', 'Cook on both sides.', 135.75, 2, 21.5, 0, null],
      ['fixture-test-lunch', 'T', 'lunch', 'Wind-season pot', 'Heat gently.'],
      ['fixture-test-snack', 'T', 'snack', 'Star fruit', '', 22, 0.5, 4.5, 0.75, 0],
      ['fixture-test-dinner', 'T', 'dinner', 'Moondust bowl', 'Cook both grains.'],
      ['fixture-porridge', 'U', 'breakfast', 'Rain porridge', 'Stir slowly.'],
      ['fixture-soup', 'V', 'lunch', 'Dawn soup', 'Simmer.'],
      ['fixture-platter', 'W', 'dinner', 'Weekend platter', 'Arrange on plate.'],
      ['fixture-quick', 'X', 'alternative', 'Easy stack', 'Toast.'],
    ],
    Ingredients: [
      ['recipe_id', 'ingredient_id', 'quantity', 'unit', ...headers],
      ['fixture-pancake', 'test-flour', 24.25, 'g', 30, 2, 20, 0, null],
      ['fixture-pancake', 'test-water', 65, 'ml', 0, 0, 0, 0, 0],
      ['fixture-pancake', 'test-sauce', null, 'g'],
      ['fixture-quick', 'test-crisp', 4, 'g', 5.3, 0.75],
    ],
    Daily_totals: [['menu_id', ...headers], ['T', 799.752, 18, 162, 0], ['U', 413]],
    Coffee: [['item', 'quantity', 'unit', 'kcal', 'note'], ['Practice brew', 123.45, 'ml', 0, 'Optional example.']],
  };
}

describe('native Nutrition workbook parser', () => {
  it('retains the source-defined rotation including the assigned Sunday menu', () => {
    const plan = parseNativeNutrition(workbook());
    expect(plan.version).toBe('fixture-3');
    expect(plan.days.Monday).toEqual({ menuId: 'T', flexible: false });
    expect(plan.days.Thursday).toEqual(plan.days.Monday);
    expect(plan.days.Sunday.menuId).toBe('W');
    expect(plan.menus.find(x => x.id === 'W')?.recipes.map(x => x.name)).toEqual(['Weekend platter']);
    expect(plan.menus.find(x => x.id === 'T')?.recipes.map(x => x.slot)).toEqual(['breakfast', 'lunch', 'snack', 'dinner']);
    expect(plan.alternatives[0]).toMatchObject({ id: 'fixture-quick', slot: 'alternative', instructions: 'Toast.' });
  });
  it('preserves quantities, exact range labels and numeric totals without mistaking unknown for zero', () => {
    const plan = parseNativeNutrition(workbook());
    expect(plan.targets).toEqual({ calories: 1984, protein: null, carbs: null, fat: 56, fibre: null });
    expect(plan.targetLabels).toEqual({ calories: null, protein: '65–83', carbs: 'near 194', fat: '56', fibre: null });
    expect(plan.programme.coffee_baseline_kcal).toBe(0);
    expect(plan.menus[0].totals).toEqual({ calories: 799.752, protein: 18, carbs: 162, fat: 0, fibre: null });
    expect(plan.menus.find(x => x.id === 'V')?.totals).toBeNull();
    const pancake = plan.menus[0].recipes[0];
    expect(pancake.nutrients).toEqual({ calories: 135.75, protein: 2, carbs: 21.5, fat: 0, fibre: null });
    expect(pancake.ingredients[0]).toMatchObject({ id: 'test-flour', quantity: 24.25, unit: 'g' });
    expect(pancake.ingredients[1]).toMatchObject({ quantity: 65, unit: 'ml', nutrients: { calories: 0 } });
    expect(pancake.ingredients[2].quantity).toBeNull();
    expect(plan.coffee[0]).toMatchObject({ quantity: 123.45, calories: 0 });
  });
  it('reads by column names, not by positional assumptions', () => {
    const input = workbook();
    input.Rotation = input.Rotation.map(row => [...row].reverse());
    expect(parseNativeNutrition(input).days.Thursday.menuId).toBe('T');
  });
  it('fails closed for missing days, unknown links, extra meal slots and bad headers', () => {
    const missing = workbook();
    missing.Rotation.pop();
    const dangling = workbook();
    dangling.Ingredients.push(['unmapped-recipe', 'test-extra', 3, 'g']);
    const extra = workbook();
    extra.Recipes.push(['fixture-other-lunch', 'T', 'lunch', 'Second unrepresentable lunch', 'Heat.']);
    const columns = workbook();
    columns.Recipes[0][8] = 'not_fat_g';
    const repeats = workbook();
    repeats.Daily_totals.push(['T', 1]);
    for (const broken of [missing, dangling, extra, columns, repeats]) {
      expect(() => parseNativeNutrition(broken)).toThrow('The Nutrition workbook could not be read in its saved format.');
    }
  });
  it('rejects unintended shapes, numbers and oversized readbacks without echoing the content', () => {
    const formula = workbook();
    formula.Ingredients[1][2] = '=SECRETFORMULA()';
    expect(() => parseNativeNutrition(formula)).toThrow(/^The Nutrition workbook could not be read in its saved format\.$/);
    const invalidNumber = workbook();
    invalidNumber.Recipes[1][5] = Infinity;
    expect(() => parseNativeNutrition(invalidNumber)).toThrow();
    const tooMany = workbook();
    tooMany.Coffee.push(...Array.from({ length: 128 }, () => ['practice brew', 1, 'ml', 0, '']));
    expect(() => parseNativeNutrition(tooMany)).toThrow();
    expect(NATIVE_NUTRITION_RANGES).toContain('Recipes!A1:J257');
  });
});
