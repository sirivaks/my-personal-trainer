import { MEAL_SLOTS } from '../../domain/models';
import { resolveMealRotationDay,type MealRotationPlan } from '../../domain/mealRotation';

const labels={breakfast:'Breakfast',lunch:'Lunch',dinner:'Dinner',snack:'Snack'} as const;
export function LiveSyntheticNutritionPlan({plan,date}:{plan:MealRotationPlan;date:string}) {
  const day=resolveMealRotationDay(plan.rotation,date,plan.swaps);
  return <section className="meal-plan-day" aria-label="Read-only fictional menu">
    <h3>{day.menu?.name??'Flexible meal day'}</h3>
    {MEAL_SLOTS.map(slot=>{
      const meal=day.meals[slot];
      return meal&&<section className="meal-plan-slot" key={slot}>
        <h4>{labels[slot]}</h4><p>{meal.name}</p>
        {meal.portion&&<p className="small">Portion: {meal.portion}</p>}
        <details><summary>Recipe directions</summary><p>{meal.method}</p></details>
      </section>;
    })}
    {plan.targets&&<details>
      <summary>Fictional plan targets</summary>
      <dl>{([['calories','Energy','kcal'],['protein','Protein','g'],['carbs','Carbs','g'],['fat','Fat','g'],['fibre','Fibre','g']] as const)
        .map(([key,label,unit])=>plan.targets?.[key]!==undefined?
          <div key={key}><dt>{label}</dt><dd>{plan.targets[key]} {unit}</dd></div>:null)}</dl>
      <p className="small">Source: {plan.targets.source}</p>
    </details>}
  </section>;
}
