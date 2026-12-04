import { useRef, useState } from 'react';
import {
  ROTATION_WEEKDAYS, createMealRotation, resolveMealRotationDay, swapPlannedMeal,
  type Recipe, type RotationDay,
} from '../../domain/mealRotation';
import { MEAL_SLOTS, type MealSlot } from '../../domain/models';
import {
  deleteRotationRecipe, MAX_ROTATION_MENUS, MAX_ROTATION_RECIPES, putRotationRecipe, readLocalMealRotation,
  writeLocalMealRotation, type MealRotationPlan, type RotationRead,
} from '../../data/localMealRotation';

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

const blankRecipe = { id: '', name: '', method: '' };
const getLocalPlan = (owner: string): RotationRead | null => {
  try { return readLocalMealRotation(window.localStorage, owner); } catch { return null; }
};

export function MealRotationPreview({ date, owner }: { date: string; owner: string }) {
  const [saved, setSaved] = useState(() => getLocalPlan(owner));
  const [week, setWeek] = useState(saved?.plan?.rotation.week ?? example.week);
  const [slot, setSlot] = useState<MealSlot>('lunch');
  const [recipeId, setRecipeId] = useState('');
  const [recipeDraft, setRecipeDraft] = useState<Recipe>(blankRecipe);
  const [menuId, setMenuId] = useState('');
  const [menuName, setMenuName] = useState('');
  const [menuMeals, setMenuMeals] = useState<Readonly<Partial<Record<MealSlot, string>>>>({});
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const writing = useRef(false);
  const configured = saved?.plan;
  const rotation = configured?.rotation;
  const swaps = configured?.swaps ?? [];
  const plan = rotation ? resolveMealRotationDay(rotation, date, swaps) : null;
  const hasSwap = swaps.some(swap => swap.date === date && swap.slot === slot);

  async function persist(propose: () => MealRotationPlan, after?: () => void) {
    if (writing.current || !saved) return;
    writing.current = true;
    setPending(true);
    setStatus('');
    setError('');
    try {
      const next = await writeLocalMealRotation(window.localStorage, navigator.locks, owner, saved, propose());
      setSaved(next);
      setStatus('Fictional plan saved in this browser.');
      after?.();
    } catch (cause) {
      const detail = cause instanceof Error ? cause.message : '';
      setError(/^(?:Remove this recipe|The fictional meal plan|This browser cannot safely)/.test(detail)
        ? detail : 'The fictional meal plan was not saved. Check the entries and try again.');
    } finally {
      writing.current = false;
      setPending(false);
    }
  }

  const load = () => void persist(() => ({ rotation: example, swaps: [] }), () => setWeek(example.week));
  function editMenu(selected: string) {
    const menu = rotation?.menus.find(menu => menu.id === selected);
    setMenuId(selected);
    setMenuName(menu?.name ?? '');
    setMenuMeals(menu?.meals ?? {});
  }
  return <details className="meal-rotation-trial">
    <summary>Try a fictional meal rotation</summary>
    <p>Use fictional entries only. This plan stays in this browser and never logs food or saves to Google Sheets.</p>
    {!saved && <p role="alert">The fictional meal plan could not be read safely. No changes were made.</p>}
    {!!error && <p role="alert">{error}</p>}
    {!!status && <p role="status">{status}</p>}
    {saved && (!configured || !rotation || !plan ? <button disabled={pending} type="button" className="secondary" onClick={load}>Load fictional rotation</button> : <>
      <details>
        <summary>Choose a menu for each weekday</summary>
        <form onSubmit={event => {
          event.preventDefault();
          void persist(() => ({ rotation: createMealRotation({ ...rotation, week }), swaps }));
        }}>
          <fieldset disabled={pending}>
            {ROTATION_WEEKDAYS.map(day => {
              const choice = week[day];
              return <label key={day}>{day} menu
                <select value={choice.kind === 'menu' ? choice.menuId : ''} onChange={event => {
                  const nextMenuId = event.currentTarget.value;
                  setWeek(previous => ({ ...previous, [day]: nextMenuId ? { kind: 'menu', menuId: nextMenuId } : flexible }));
                }}>
                  <option value="">Flexible</option>
                  {rotation.menus.map(menu => <option key={menu.id} value={menu.id}>{menu.name}</option>)}
                </select>
              </label>;
            })}
            <button type="submit" className="secondary">Apply fictional rotation</button>
          </fieldset>
        </form>
      </details>
      <section aria-label="Fictional planned menu">
        <h3>{plan.weekday}: {plan.menu?.name ?? 'Flexible day'}</h3>
        <p>For {date}. This is planned food, not food eaten.</p>
        <ul>{MEAL_SLOTS.map(mealSlot => <li key={mealSlot}>{mealSlot}: {plan.meals[mealSlot]?.name ?? 'No recipe planned'}</li>)}</ul>
        <form key={date} onSubmit={event => {
          event.preventDefault();
          if (recipeId) void persist(() => ({ rotation, swaps: swapPlannedMeal(rotation, swaps, date, slot, recipeId) }));
        }}>
          <fieldset disabled={pending}>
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
              void persist(() => ({ rotation, swaps: swapPlannedMeal(rotation, swaps, date, slot, null) }))}>Reset this swap</button>}
          </fieldset>
        </form>
        <details>
          <summary>Fictional recipe collection</summary>
          <ul>{rotation.recipes.map(recipe => <li key={recipe.id}><strong>{recipe.name}</strong>: {recipe.method}{' '}
            <button className="secondary" type="button" disabled={pending} aria-label={'Edit recipe ' + recipe.name} onClick={() => setRecipeDraft(recipe)}>Edit</button>
            {' '}<button className="secondary" type="button" disabled={pending} aria-label={'Remove recipe ' + recipe.name} onClick={() => {
              void persist(() => deleteRotationRecipe(configured, recipe.id), () => {
                if (recipeId === recipe.id) setRecipeId('');
                if (recipeDraft.id === recipe.id) setRecipeDraft(blankRecipe);
                setMenuMeals(previous => Object.fromEntries(Object.entries(previous).filter(([, value]) => value !== recipe.id)));
              });
            }}>Remove</button>
          </li>)}</ul>
          <form onSubmit={event => {
            event.preventDefault();
            void persist(() => putRotationRecipe(configured, { ...recipeDraft, id: recipeDraft.id || crypto.randomUUID() }), () => setRecipeDraft(blankRecipe));
          }}>
            <fieldset disabled={pending}>
              <legend>{recipeDraft.id ? 'Edit a fictional recipe' : 'Add a fictional recipe'}</legend>
              <label>Recipe name<input value={recipeDraft.name} required maxLength={80} onChange={event => setRecipeDraft({ ...recipeDraft, name: event.currentTarget.value })} /></label>
              <label>Recipe method<textarea value={recipeDraft.method} required maxLength={800} onChange={event => setRecipeDraft({ ...recipeDraft, method: event.currentTarget.value })} /></label>
              <button className="secondary" type="submit" disabled={!recipeDraft.id && rotation.recipes.length >= MAX_ROTATION_RECIPES}>Save recipe</button>
              {recipeDraft.id && <button className="secondary" type="button" onClick={() => setRecipeDraft(blankRecipe)}>Cancel recipe edit</button>}
            </fieldset>
          </form>
        </details>
      </section>
      <details>
        <summary>Configure fictional menus</summary>
        <form key={menuId} onSubmit={event => {
          event.preventDefault();
          void persist(() => {
            const entry = { id: menuId || crypto.randomUUID(), name: menuName, meals: menuMeals };
            const menus = menuId ? rotation.menus.map(menu => menu.id === menuId ? entry : menu) : [...rotation.menus, entry];
            return { rotation: createMealRotation({ ...rotation, menus }), swaps };
          }, () => editMenu(''));
        }}>
          <fieldset disabled={pending}>
            <label>Menu to edit<select value={menuId} onChange={event => editMenu(event.currentTarget.value)}>
              <option value="">Add a menu</option>{rotation.menus.map(menu => <option key={menu.id} value={menu.id}>{menu.name}</option>)}
            </select></label>
            <label>Menu name<input value={menuName} maxLength={80} required onChange={event => setMenuName(event.currentTarget.value)} /></label>
            {MEAL_SLOTS.map(menuSlot => <label key={menuSlot}>{menuSlot} recipe<select value={menuMeals[menuSlot] ?? ''} onChange={event => {
              const value = event.currentTarget.value;
              setMenuMeals(previous => {
                const next = { ...previous };
                if (value) next[menuSlot] = value;
                else delete next[menuSlot];
                return next;
              });
            }}><option value="">No recipe</option>{rotation.recipes.map(recipe => <option value={recipe.id} key={recipe.id}>{recipe.name}</option>)}</select></label>)}
            <button className="secondary" type="submit" disabled={!menuId && rotation.menus.length >= MAX_ROTATION_MENUS}>Save menu</button>
          </fieldset>
        </form>
      </details>
    </>)}
  </details>;
}
