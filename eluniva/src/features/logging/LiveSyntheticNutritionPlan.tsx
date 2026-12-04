import { resolveMealRotationDay, type MealRotationPlan } from '../../domain/mealRotation';
import { DAILY_MENU_SLOTS, DailyMenuRow, PlannedNutrients } from './DailyMenuRow';

export function LiveSyntheticNutritionPlan({ plan, date }: { plan: MealRotationPlan; date: string }) {
  const day = resolveMealRotationDay(plan.rotation, date, plan.swaps);
  return <section className="meal-plan-day" aria-label="Read-only fictional menu">
    <h2 className="my-menu-context">{day.menu?.name ?? 'Flexible meal day'}</h2>
    {DAILY_MENU_SLOTS.map(slot => <DailyMenuRow key={date + ':' + slot} slot={slot} recipe={day.meals[slot]}/>)}
    {plan.targets && <details className="meal-plan-targets">
      <summary>Fictional plan targets</summary>
      <PlannedNutrients values={plan.targets}/>
    </details>}
  </section>;
}
