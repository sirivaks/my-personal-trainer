import { useId, useLayoutEffect, useRef, useState } from 'react';
import {
  ROTATION_WEEKDAYS, createMealRotation, resolveMealRotationDay, swapPlannedMeal,
  type Recipe, type RotationDay,
} from '../../domain/mealRotation';
import { MEAL_SLOTS, type MealSlot } from '../../domain/models';
import {
  deleteRotationRecipe, MAX_ROTATION_MENUS, MAX_ROTATION_RECIPES, putRotationRecipe, readLocalMealRotation,
  writeLocalMealRotation, type MealRotationPlan, type RotationRead,
} from '../../data/localMealRotation';
import { DAILY_MENU_SLOTS, DailyMenuRow, PlannedNutrients, dailyMealLabel as mealLabel } from './DailyMenuRow';
import './planned-menu.css';

const flexible: RotationDay = { kind: 'flexible' };
// A fictional, opt-in example, not a configured plan for a personal profile.
const example = createMealRotation({
  recipes: [
    { id: 'fruit-oats', name: 'Fruit and oats', portion: '1 bowl', method: 'Stir cooked oats with chopped fruit.', nutrition: { calories: 290, protein: 8, carbs: 48, fat: 7, fibre: 6, source: 'Fictional recipe fixture' } },
    { id: 'carrot-soup', name: 'Carrot soup', portion: '1 cup', method: 'Simmer carrots until tender, then blend.', nutrition: { calories: 160, protein: 4, carbs: 24, fat: 5, fibre: 5, source: 'Fictional recipe fixture' } },
    { id: 'bean-wrap', name: 'Bean and cucumber wrap', portion: '1 wrap', method: 'Fold cooked beans and cucumber into a wrap.', nutrition: { calories: 330, protein: 13, carbs: 52, fat: 8, fibre: 9, source: 'Fictional recipe fixture' } },
    { id: 'herbed-chickpeas', name: 'Herbed chickpeas', portion: '½ cup', method: 'Toss cooked chickpeas with chopped herbs and lemon.', nutrition: { calories: 145, protein: 7, carbs: 21, fat: 3, fibre: 5, source: 'Fictional recipe fixture' } },
  ],
  menus: [
    { id: 'garden', name: 'Garden menu', meals: { breakfast: 'fruit-oats', lunch: 'carrot-soup', snack: 'herbed-chickpeas', dinner: 'bean-wrap' } },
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


export type RehearsalRotation = { plan: MealRotationPlan|null; save: (previous:MealRotationPlan|null,next:MealRotationPlan)=>Promise<MealRotationPlan> };

export function MealRotationPreview({ date, owner, onDraft, actionsDisabled = false, rehearsal, manage = false, onManage, onSetupDone }: {
  date: string; owner: string; actionsDisabled?: boolean; rehearsal?: RehearsalRotation;
  manage?: boolean; onManage: () => void; onSetupDone: () => void;
  onDraft: (slot: MealSlot, recipe: Recipe, origin: HTMLButtonElement) => void;
}) {
  const pickerId = useId();
  const picker = useRef<HTMLInputElement>(null);
  const dayHeading = useRef<HTMLHeadingElement>(null);
  const slotButton = useRef<HTMLButtonElement | null>(null);
  const slotDisclosures = useRef<Partial<Record<MealSlot, HTMLElement>>>({});
  const [swap, setSwap] = useState<{ date: string; slot: MealSlot } | null>(null);
  if (swap && swap.date !== date) setSwap(null);
  const activeSlot = swap?.date === date ? swap.slot : null;
  useLayoutEffect(() => { if (activeSlot) picker.current?.focus(); }, [activeSlot]);
  const [local, setLocal] = useState(() => rehearsal ? null : getLocalPlan(owner));
  const saved = rehearsal ? {raw:null,plan:rehearsal.plan} : local;
  const [week, setWeek] = useState(saved?.plan?.rotation.week ?? example.week);
  const [recipeId, setRecipeId] = useState('');
  const [recipeDraft, setRecipeDraft] = useState<Recipe>(blankRecipe);
  const [menuId, setMenuId] = useState('');
  const [menuName, setMenuName] = useState('');
  const [menuMeals, setMenuMeals] = useState<Readonly<Partial<Record<MealSlot, string>>>>({});
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const writing = useRef(false);
  // The local Rowan demo can be explored immediately. The sample is never written on view.
  // A verified saved rotation always wins, and other accounts/rehearsals still start empty.
  const configured: MealRotationPlan | null = saved?.plan ?? (saved && owner === 'rowan' && !rehearsal ? { rotation: example, swaps: [] } : null);
  const rotation = configured?.rotation;
  const swaps = configured?.swaps ?? [];
  const plan = rotation ? resolveMealRotationDay(rotation, date, swaps) : null;

  async function persist(propose: () => MealRotationPlan, after?: () => void) {
    if (writing.current || !saved) return;
    writing.current = true;
    setPending(true);
    setStatus('');
    setError('');
    try {
      if (rehearsal) await rehearsal.save(saved.plan,propose());
      else setLocal(await writeLocalMealRotation(window.localStorage,navigator.locks,owner,saved,propose()));
      setStatus('Meal plan saved.');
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

  const load = () => { if (rehearsal) void persist(() => ({ rotation: example, swaps: [], ...(rehearsal?{targets:{calories:1975,protein:91,carbs:215,fat:60,fibre:31,source:'Fictional QA plan'}}:{}) }), () => {
    setWeek(example.week);
    onSetupDone();
    requestAnimationFrame(() => dayHeading.current?.focus());
  }); };
  function editMenu(selected: string) {
    const menu = rotation?.menus.find(menu => menu.id === selected);
    setMenuId(selected);
    setMenuName(menu?.name ?? '');
    setMenuMeals(menu?.meals ?? {});
  }
  function closeSwap(slot = activeSlot) {
    setSwap(null);
    setRecipeId('');
    const returnTo = slotButton.current;
    requestAnimationFrame(() => {
      if (returnTo?.isConnected) returnTo.focus();
      else (slot && slotDisclosures.current[slot] || dayHeading.current)?.focus();
    });
  }
  function renderSlot(slot: MealSlot) {
    if (!plan || !rotation || !configured) return null;
    const recipe = plan.meals[slot];
    const changed = swaps.some(value => value.date === date && value.slot === slot);
    const canChoose = rotation.recipes.some(value => value.id !== recipe?.id);
    const directChoice = !recipe && canChoose && !actionsDisabled;
    const options = <>
      {(recipe || changed) && <div className="row meal-plan-actions">
        {recipe && canChoose && <button type="button" className="secondary" disabled={pending || actionsDisabled}
          aria-label={'Swap ' + mealLabel[slot].toLowerCase()}
          aria-expanded={activeSlot === slot} aria-controls={activeSlot === slot ? pickerId : undefined}
          onClick={event => {
            if (activeSlot === slot) { closeSwap(); return; }
            slotButton.current = event.currentTarget;
            setRecipeId('');
            setSwap({ date, slot });
          }}>Swap</button>}
        {changed && <button className="secondary" type="button" disabled={pending || actionsDisabled}
          aria-label={'Reset ' + mealLabel[slot].toLowerCase() + ' change'}
          onClick={event => {
            slotButton.current = event.currentTarget.parentElement?.querySelector('button[aria-expanded]') ?? null;
            void persist(() => ({ ...configured, rotation, swaps: swapPlannedMeal(rotation, swaps, date, slot, null) }), () => closeSwap(slot));
          }}>Reset</button>}
        {recipe && <button className="secondary" type="button" disabled={pending || actionsDisabled}
          aria-label={'Draft ' + mealLabel[slot].toLowerCase() + ' log'}
          onClick={event => onDraft(slot, recipe, event.currentTarget)}>Draft log</button>}
      </div>}
      {activeSlot === slot && <form className="my-menu-chooser" id={pickerId} key={date + ':' + slot} onSubmit={event => {
        event.preventDefault();
        if (recipeId) void persist(() => ({ ...configured, rotation, swaps: swapPlannedMeal(rotation, swaps, date, slot, recipeId) }), () => closeSwap(slot));
      }}>
        <fieldset disabled={pending || actionsDisabled}>
          <legend>Choose a {mealLabel[slot].toLowerCase()} recipe</legend>
          <div className="my-menu-chooser-options">
            {rotation.recipes.filter(value => value.id !== recipe?.id).map((value, index) => (
              <label className="my-menu-chooser-option" key={value.id}>
                <input ref={index === 0 ? picker : undefined} type="radio" name={pickerId} value={value.id}
                  checked={recipeId === value.id} onChange={() => setRecipeId(value.id)} />
                <span>{value.name}</span>
              </label>))}
          </div>
          <div className="my-menu-chooser-actions">
            <button type="button" className="secondary" onClick={() => {
              if (directChoice) slotDisclosures.current[slot]?.closest('details')?.removeAttribute('open');
              closeSwap(slot);
            }}>Cancel</button>
            <button type="submit" disabled={!recipeId}>Save change</button>
          </div>
        </fieldset>
      </form>}
    </>;
    return <DailyMenuRow slot={slot} recipe={recipe} changed={changed} key={date + ':' + slot} summaryRef={element => {
      if (element) slotDisclosures.current[slot] = element;
      else delete slotDisclosures.current[slot];
    }} onDisclosureChange={expanded => {
      if (expanded) {
        if (!directChoice) return;
        slotButton.current = null;
        setRecipeId('');
        setSwap({ date, slot });
      } else if (activeSlot === slot) {
        setRecipeId('');
        setSwap(current => current?.date === date && current.slot === slot ? null : current);
      }
    }}>{(directChoice || changed || recipe) ? options : undefined}</DailyMenuRow>;
  }
  return <div className="meal-rotation-trial">
    {!saved && <p role="alert">The meal plan could not be read safely. No changes were made.</p>}
    {!!error && <p role="alert">{error}</p>}
    <p className="meal-plan-feedback" role="status">{status}</p>
    {saved && (!configured || !rotation || !plan ? (manage
      && rehearsal ? <section className="meal-plan-settings" aria-label="Set up planned meals">
        <p>Use fictional entries only. This setup uses a simulated private workbook.</p>
        <button disabled={pending || actionsDisabled} type="button" onClick={load}>Load fictional rotation</button>
      </section>
      : <div className="my-menu-empty"><p>No menu has been set for this day.</p>
        {rehearsal && <button type="button" onClick={onManage}>Set up planned meals</button>}
      </div>) : !manage ? <>
      <section aria-label="Menu for the selected day" className="meal-plan-day">
        <h2 className="my-menu-context" ref={dayHeading} tabIndex={-1}>{plan.menu?.name ?? 'Flexible day'}</h2>
        {DAILY_MENU_SLOTS.map(renderSlot)}
        {configured.targets && <details className="meal-plan-targets">
          <summary>Planned nutrition targets</summary>
          <PlannedNutrients values={configured.targets} />
        </details>}
      </section>
      <button className="secondary my-menu-manage" type="button" onClick={onManage}>Manage meal plan</button>
    </> :
      <section className="meal-plan-settings" aria-label="Meal plan settings">
        <p>Changes to the rotation affect the menu, not the diary.</p>
        <details>
          <summary>Choose a menu for each weekday</summary>
          <form onSubmit={event => {
            event.preventDefault();
            void persist(() => ({ ...configured, rotation: createMealRotation({ ...rotation, week }), swaps }));
          }}>
            <fieldset disabled={pending || actionsDisabled}>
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

        <details>
          <summary>Fictional recipe collection</summary>
          <ul>{rotation.recipes.map(recipe => <li key={recipe.id}><strong>{recipe.name}</strong>: {recipe.method}{' '}
            <button className="secondary" type="button" disabled={pending || actionsDisabled} aria-label={'Edit recipe ' + recipe.name} onClick={() => setRecipeDraft(recipe)}>Edit</button>
            {' '}<button className="secondary" type="button" disabled={pending || actionsDisabled} aria-label={'Remove recipe ' + recipe.name} onClick={() => {
              void persist(() => deleteRotationRecipe(configured, recipe.id), () => {
                if (recipeId === recipe.id) setRecipeId('');
                if (recipeDraft.id === recipe.id) setRecipeDraft(blankRecipe);
                setMenuMeals(previous => Object.fromEntries(Object.entries(previous).filter(([, value]) => value !== recipe.id)));
              });
            }}>Remove</button>
          </li>)}</ul>
          <form onSubmit={event => {
            event.preventDefault();
            const { portion, nutrition, ...recipe } = recipeDraft;
            const original = rotation.recipes.find(value => value.id === recipe.id);
            const keepNutrition = nutrition && original?.portion === (portion?.trim() || undefined) && original?.method === recipe.method.trim();
            void persist(() => putRotationRecipe(configured, { ...recipe, id: recipe.id || crypto.randomUUID(),
              ...(portion?.trim() ? { portion: portion.trim() } : {}), ...(keepNutrition ? { nutrition } : {}) }), () => setRecipeDraft(blankRecipe));
          }}>
            <fieldset disabled={pending || actionsDisabled}>
              <legend>{recipeDraft.id ? 'Edit a fictional recipe' : 'Add a fictional recipe'}</legend>
              <label>Recipe name<input value={recipeDraft.name} required maxLength={80} onChange={event => setRecipeDraft({ ...recipeDraft, name: event.currentTarget.value })} /></label>
              <label>Recipe portion (optional)<input value={recipeDraft.portion ?? ''} maxLength={60} onChange={event => setRecipeDraft({ ...recipeDraft, portion: event.currentTarget.value })} /></label>
              {recipeDraft.nutrition && <p className="meal-plan-source">Changing the portion or recipe method clears its unverified nutrition values.</p>}
              <label>Recipe method<textarea value={recipeDraft.method} required maxLength={800} onChange={event => setRecipeDraft({ ...recipeDraft, method: event.currentTarget.value })} /></label>
              <button className="secondary" type="submit" disabled={!recipeDraft.id && rotation.recipes.length >= MAX_ROTATION_RECIPES}>Save recipe</button>
              {recipeDraft.id && <button className="secondary" type="button" onClick={() => setRecipeDraft(blankRecipe)}>Cancel recipe edit</button>}
            </fieldset>
          </form>
        </details>
        <details>
          <summary>Configure fictional menus</summary>
          <form key={menuId} onSubmit={event => {
            event.preventDefault();
            void persist(() => {
              const entry = { id: menuId || crypto.randomUUID(), name: menuName, meals: menuMeals };
              const menus = menuId ? rotation.menus.map(menu => menu.id === menuId ? entry : menu) : [...rotation.menus, entry];
              return { ...configured, rotation: createMealRotation({ ...rotation, menus }), swaps };
            }, () => editMenu(''));
          }}>
            <fieldset disabled={pending || actionsDisabled}>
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
      </section>)}
  </div>;
}
