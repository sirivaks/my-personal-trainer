import { useState } from 'react';
import {
  ROTATION_WEEKDAYS, createMealRotation, resolveMealRotationDay, swapPlannedMeal,
  type MealRotation, type PlannedMealSwap, type RotationDay,
} from '../../domain/mealRotation';
import { MEAL_SLOTS, type MealSlot } from '../../domain/models';

const flexible: RotationDay = { kind: 'flexible' };
// A fictional, opt-in example, not a configured plan for a personal profile.
const example = createMealRotation({
  recipes: [
    { id: 'fruit-oats', name: 'Fruit and oats', method: 'Stir cooked oats with chopped fruit.' },
    { id: 'carrot-soup', name: 'Carrot soup', method: 'Simmer carrots until tender, then blend.' },
    { id: 'bean-wrap', name: 'Bean and cucumber wrap', method: 'Fold cooked beans and cucumber into a wrap.' },
  ],
  menus: [
    { id: 'garden', name: 'Garden menu', meals: { lunch: 'carrot-soup', dinner: 'bean-wrap' } },
    { id: 'pantry', name: 'Pantry menu', meals: { breakfast: 'fruit-oats', lunch: 'bean-wrap' } },
  ],
  week: {
    Monday: { kind: 'menu', menuId: 'garden' }, Tuesday: flexible, Wednesday: { kind: 'menu', menuId: 'pantry' },
    Thursday: { kind: 'menu', menuId: 'garden' }, Friday: flexible, Saturday: { kind: 'menu', menuId: 'pantry' }, Sunday: flexible,
  },
});

export function MealRotationPreview({ date }: { date: string }) {
  const [rotation, setRotation] = useState<MealRotation | null>(null);
  const [week, setWeek] = useState(example.week);
  const [swaps, setSwaps] = useState<readonly PlannedMealSwap[]>([]);
  const [slot, setSlot] = useState<MealSlot>('lunch');
  const [recipeId, setRecipeId] = useState('');
  const plan = rotation ? resolveMealRotationDay(rotation, date, swaps) : null;
  const hasSwap = swaps.some(swap => swap.date === date && swap.slot === slot);
  return <details>
    <summary>Try a fictional meal rotation</summary>
    <p>This example stays on this screen. It does not log food or save to Google Sheets.</p>
    <details>
      <summary>Choose a menu for each weekday</summary>
      <form onSubmit={event => {
        event.preventDefault();
        setRotation(createMealRotation({ ...example, week }));
      }}>
        {ROTATION_WEEKDAYS.map(day => {
          const choice = week[day];
          return <label key={day}>{day} menu
            <select value={choice.kind === 'menu' ? choice.menuId : ''} onChange={event => {
              const menuId = event.currentTarget.value;
              setWeek(previous => ({ ...previous, [day]: menuId ? { kind: 'menu', menuId } : flexible }));
            }}>
              <option value="">Flexible</option>
              {example.menus.map(menu => <option key={menu.id} value={menu.id}>{menu.name}</option>)}
            </select>
          </label>;
        })}
        <button type="submit" className="secondary">Apply fictional rotation</button>
      </form>
    </details>
    {!rotation ? <button type="button" className="secondary" onClick={() => setRotation(example)}>Load fictional rotation</button> : plan &&
      <section aria-label="Fictional planned menu">
        <h3>{plan.weekday}: {plan.menu?.name ?? 'Flexible day'}</h3>
        <p>For {date}. This is planned food, not food eaten.</p>
        <ul>{MEAL_SLOTS.map(mealSlot => <li key={mealSlot}>{mealSlot}: {plan.meals[mealSlot]?.name ?? 'No recipe planned'}</li>)}</ul>
        <form key={date} onSubmit={event => {
          event.preventDefault();
          if (recipeId) setSwaps(previous => swapPlannedMeal(rotation, previous, date, slot, recipeId));
        }}>
          <label>Meal slot
            <select value={slot} onChange={event => setSlot(event.currentTarget.value as MealSlot)}>
              {MEAL_SLOTS.map(value => <option value={value} key={value}>{value}</option>)}
            </select>
          </label>
          <label>Swap to recipe
            <select value={recipeId} onChange={event => setRecipeId(event.currentTarget.value)}>
              <option value="">Select a recipe</option>
              {rotation.recipes.map(recipe => <option value={recipe.id} key={recipe.id}>{recipe.name}</option>)}
            </select>
          </label>
          <button type="submit" className="secondary" disabled={!recipeId}>Swap this planned meal</button>
          {hasSwap && <button type="button" className="secondary" onClick={() =>
            setSwaps(previous => swapPlannedMeal(rotation, previous, date, slot, null))}>Reset this swap</button>}
        </form>
        <details>
          <summary>Fictional recipe collection</summary>
          <ul>{rotation.recipes.map(recipe => <li key={recipe.id}><strong>{recipe.name}</strong>: {recipe.method}</li>)}</ul>
        </details>
      </section>}
  </details>;
}
