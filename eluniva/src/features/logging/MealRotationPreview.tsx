import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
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
    { id: 'fruit-oats', name: 'Fruit and oats', portion: '1 bowl', method: 'Stir cooked oats with chopped fruit.' },
    { id: 'carrot-soup', name: 'Carrot soup', portion: '1 cup', method: 'Simmer carrots until tender, then blend.' },
    { id: 'bean-wrap', name: 'Bean and cucumber wrap', portion: '1 wrap', method: 'Fold cooked beans and cucumber into a wrap.' },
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

const mealLabel: Record<MealSlot, string> = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snacks' };
const dayLabel = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' });

export type RehearsalRotation = { plan: MealRotationPlan|null; save: (previous:MealRotationPlan|null,next:MealRotationPlan)=>Promise<MealRotationPlan> };

export function MealRotationPreview({ date, owner, fallback, onDraft, actionsDisabled = false, rehearsal }: {
  date: string; owner: string; fallback?: ReactNode; actionsDisabled?: boolean; rehearsal?: RehearsalRotation;
  onDraft: (slot: MealSlot, recipe: Recipe, origin: HTMLButtonElement) => void;
}) {
  const pickerId = useId();
  const picker = useRef<HTMLSelectElement>(null);
  const dayHeading = useRef<HTMLHeadingElement>(null);
  const slotButton = useRef<HTMLButtonElement | null>(null);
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
  const configured = saved?.plan;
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

  const load = () => void persist(() => ({ rotation: example, swaps: [], ...(rehearsal?{targets:{calories:1975,protein:91,carbs:215,fat:60,fibre:31,source:'Fictional QA plan'}}:{}) }), () => {
    setWeek(example.week);
    requestAnimationFrame(() => dayHeading.current?.focus());
  });
  function editMenu(selected: string) {
    const menu = rotation?.menus.find(menu => menu.id === selected);
    setMenuId(selected);
    setMenuName(menu?.name ?? '');
    setMenuMeals(menu?.meals ?? {});
  }
  function closeSwap() {
    setSwap(null);
    setRecipeId('');
    const returnTo = slotButton.current;
    requestAnimationFrame(() => {
      if (returnTo?.isConnected) returnTo.focus();
      else dayHeading.current?.focus();
    });
  }
  return <div className="meal-rotation-trial">
    {!saved && <p role="alert">The meal plan could not be read safely. No changes were made.</p>}
    {!!error && <p role="alert">{error}</p>}
    <p className="meal-plan-feedback" role="status">{status}</p>
    {saved && (!configured || !rotation || !plan ? <>
      <p>No menu has been set for {dayLabel.format(new Date(date + 'T12:00Z'))}.</p>
      <details key="setup" className="meal-plan-settings">
        <summary>Set up planned meals</summary>
        <p>Use fictional entries only. {rehearsal?'This setup uses a simulated private workbook.':'This plan stays in this browser.'}</p>
        <button disabled={pending || actionsDisabled} type="button" className="secondary" onClick={load}>Load fictional rotation</button>
        {fallback}
      </details>
    </> : <>
      <section aria-label="Menu for the selected day" className="meal-plan-day">
        <p className="small"><time dateTime={date}>{dayLabel.format(new Date(date + 'T12:00Z'))}</time></p>
        <h3 ref={dayHeading} tabIndex={-1}>{plan.weekday}: {plan.menu?.name ?? 'Flexible day'}</h3>
        {plan.day.kind === 'flexible' && <p>Choose a recipe for any slot you’d like to plan.</p>}
        {configured.targets && <details>
          <summary>Planned nutrition targets</summary>
          <dl>{([['calories','Energy','kcal'],['protein','Protein','g'],['carbs','Carbs','g'],['fat','Fat','g'],['fibre','Fibre','g']] as const)
            .map(([key,label,unit]) => configured.targets?.[key] === undefined ? null :
              <div key={key}><dt>{label}</dt><dd>{configured.targets[key]} {unit}</dd></div>)}</dl>
          <p className="small">Source: {configured.targets.source}</p>
        </details>}
        {MEAL_SLOTS.map(slot => {
          const recipe = plan.meals[slot];
          const changed = swaps.some(value => value.date === date && value.slot === slot);
          const canChoose = rotation.recipes.some(value => value.id !== recipe?.id);
          return <section className="meal-plan-slot" key={slot} aria-label={mealLabel[slot]}>
            <h4>{mealLabel[slot]}</h4>
            <p>{recipe?.name ?? 'Nothing planned'}</p>
            {recipe?.portion && <p className="small">Portion: {recipe.portion}</p>}
            {rehearsal&&recipe&&<details><summary>Recipe directions</summary><p>{recipe.method}</p></details>}
            {changed && <p className="small">Changed for this date</p>}
            <div className="row">
              {canChoose && <button type="button" className="secondary" disabled={pending || actionsDisabled}
                aria-label={(recipe ? 'Swap ' : 'Choose ') + mealLabel[slot].toLowerCase()}
                aria-expanded={activeSlot === slot} aria-controls={activeSlot === slot ? pickerId : undefined}
                onClick={event => {
                  if (activeSlot === slot) { closeSwap(); return; }
                  slotButton.current = event.currentTarget;
                  setRecipeId('');
                  setSwap({ date, slot });
                }}>{recipe ? 'Swap' : 'Choose recipe'}</button>}
              {changed && <button className="secondary" type="button" disabled={pending || actionsDisabled}
                aria-label={'Reset ' + mealLabel[slot].toLowerCase() + ' change'}
                onClick={event => {
                  slotButton.current = event.currentTarget.parentElement?.querySelector('button[aria-expanded]') ?? null;
                  void persist(() => ({ ...configured, rotation, swaps: swapPlannedMeal(rotation, swaps, date, slot, null) }), closeSwap);
                }}>Reset</button>}
              {recipe && <button className="secondary" type="button" disabled={pending || actionsDisabled}
                aria-label={'Draft ' + mealLabel[slot].toLowerCase() + ' log'}
                onClick={event => onDraft(slot, recipe, event.currentTarget)}>Draft log</button>}
            </div>
            {activeSlot === slot && <form id={pickerId} key={date + ':' + slot} onSubmit={event => {
              event.preventDefault();
              if (recipeId) void persist(() => ({ ...configured, rotation, swaps: swapPlannedMeal(rotation, swaps, date, slot, recipeId) }), closeSwap);
            }}>
              <fieldset disabled={pending || actionsDisabled}>
                <label>{mealLabel[slot]} recipe for {dayLabel.format(new Date(date + 'T12:00Z'))}
                  <select ref={picker} value={recipeId} onChange={event => setRecipeId(event.currentTarget.value)}>
                    <option value="">Choose…</option>
                    {rotation.recipes.filter(value => value.id !== recipe?.id).map(value => <option key={value.id} value={value.id}>{value.name}</option>)}
                  </select>
                </label>
                <div className="row">
                  <button type="submit" className="secondary" disabled={!recipeId}>Save change</button>
                  <button type="button" className="secondary" onClick={closeSwap}>Cancel</button>
                </div>
              </fieldset>
            </form>}
          </section>;
        })}
      </section>
      <details key="edit" className="meal-plan-settings">
        <summary>Edit meal plan</summary>
        <p>Use fictional entries only. Changes to the rotation affect the menu, not the diary.</p>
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
            const { portion, ...recipe } = recipeDraft;
            void persist(() => putRotationRecipe(configured, { ...recipe, id: recipe.id || crypto.randomUUID(),
              ...(portion?.trim() ? { portion: portion.trim() } : {}) }), () => setRecipeDraft(blankRecipe));
          }}>
            <fieldset disabled={pending || actionsDisabled}>
              <legend>{recipeDraft.id ? 'Edit a fictional recipe' : 'Add a fictional recipe'}</legend>
              <label>Recipe name<input value={recipeDraft.name} required maxLength={80} onChange={event => setRecipeDraft({ ...recipeDraft, name: event.currentTarget.value })} /></label>
              <label>Recipe portion (optional)<input value={recipeDraft.portion ?? ''} maxLength={60} onChange={event => setRecipeDraft({ ...recipeDraft, portion: event.currentTarget.value })} /></label>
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
      </details>
    </>)}
  </div>;
}
