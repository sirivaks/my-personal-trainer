import { useState, type ReactNode, type Ref } from 'react';
import type { PlannedNutrition, Recipe } from '../../domain/mealRotation';
import type { MealSlot } from '../../domain/models';

export const DAILY_MENU_SLOTS: readonly MealSlot[] = ['breakfast', 'lunch', 'snack', 'dinner'];
export const dailyMealLabel: Record<MealSlot, string> = { breakfast: 'Breakfast', lunch: 'Lunch', snack: 'Snack', dinner: 'Dinner' };
const nutrientFields = [
  ['calories', 'Energy', 'kcal'], ['protein', 'Protein', 'g'], ['carbs', 'Carbohydrates', 'g'], ['fat', 'Fat', 'g'], ['fibre', 'Fibre', 'g'],
] as const;

// Only the exact illustrated fictional recipes may request these static assets.
const recipeImages = {
  'fruit-oats': ['Fruit and oats', 'Stir cooked oats with chopped fruit.'],
  'carrot-soup': ['Carrot soup', 'Simmer carrots until tender, then blend.'],
  'herbed-chickpeas': ['Herbed chickpeas', 'Toss cooked chickpeas with chopped herbs and lemon.'],
  'bean-wrap': ['Bean and cucumber wrap', 'Fold cooked beans and cucumber into a wrap.'],
} as const;

function RecipePhoto({ recipe }: { recipe: Recipe }) {
  const [unavailable, setUnavailable] = useState(false);
  const id = recipe.id as keyof typeof recipeImages;
  const description = Object.hasOwn(recipeImages, id) ? recipeImages[id] : undefined;
  if (unavailable || !description || recipe.name !== description[0] ||
    recipe.method !== description[1] || recipe.nutrition?.source !== 'Fictional recipe fixture') return null;
  const base = import.meta.env.BASE_URL + 'visuals/images/recipe-' + id;
  return <figure className="my-menu-recipe-photo">
    <img src={base + '-480.webp'} srcSet={base + '-480.webp 480w, ' + base + '-960.webp 960w'}
      sizes="(max-width: 640px) calc(100vw - 40px), 600px" alt="" width={480} height={270}
      loading="lazy" decoding="async" onError={() => setUnavailable(true)}/>
  </figure>;
}

export function PlannedNutrients({ values }: { values: PlannedNutrition }) {
  return <>
    <dl className="meal-plan-nutrients">{nutrientFields.map(([key, label, unit]) => values[key] === undefined ? null :
      <div key={key}><dt>{label}</dt><dd>{values[key]} {unit}</dd></div>)}</dl>
    <p className="meal-plan-source">Source: {values.source}</p>
  </>;
}

export function DailyMenuRow({ slot, recipe, changed, summaryRef, onDisclosureChange, children }: {
  slot: MealSlot; recipe?: Recipe; changed?: boolean; summaryRef?: Ref<HTMLElement>; onDisclosureChange?: (open: boolean) => void; children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const portion = recipe?.portion;
  const calories = recipe?.nutrition?.calories;
  const copy = <span className="my-menu-row-copy">
    <span className="my-menu-slot">{dailyMealLabel[slot]}</span>
    <span className={'my-menu-recipe'+(recipe?'':' my-menu-unplanned')}>{recipe?.name ?? 'Nothing planned'}</span>
    {recipe && <span className="my-menu-meta">
      {portion && <span>Portion: {portion}</span>}
      {portion && calories !== undefined && <span aria-hidden="true"> · </span>}
      {calories !== undefined && <span>{calories} kcal planned</span>}
    </span>}
  </span>;
  return <section className="meal-plan-slot my-menu-row" aria-label={dailyMealLabel[slot]}>
    {recipe || children ? <details name="my-menu-recipe" onToggle={event => { const expanded = event.currentTarget.open; setOpen(expanded); onDisclosureChange?.(expanded); }}>
      <summary ref={summaryRef} className="my-menu-row-summary">{copy}
        <svg width={20} height={20} viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m9 6 6 6-6 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
      </summary>
      <div className="my-menu-row-detail">
        {open && recipe && <RecipePhoto key={recipe.id} recipe={recipe}/>}
        {recipe && <p className="my-menu-method">{recipe.method}</p>}
        {recipe?.nutrition ? <PlannedNutrients values={recipe.nutrition}/>
          : recipe && <p className="meal-plan-source">Nutrition not listed.</p>}
        {changed && <p className="meal-plan-source">Changed for this date.</p>}
        {children}
      </div>
    </details> : <div className="my-menu-row-summary">{copy}</div>}
  </section>;
}
