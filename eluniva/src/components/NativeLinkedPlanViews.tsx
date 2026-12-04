import {JournalIcon} from './JournalIcon';
import type {NativeNutritionPlan,NativeNutritionRecipe,NativeNutrients} from '../data/nutritionWorkbookImport';

const weekday=(date:string)=>new Intl.DateTimeFormat('en-GB',{weekday:'long',timeZone:'UTC'}).format(new Date(date+'T12:00Z'));
const label=(s:string)=>s.charAt(0).toUpperCase()+s.slice(1);
const portion=(recipe:NativeNutritionRecipe)=>recipe.ingredients.flatMap(i=>i.quantity!==null&&i.unit?
 [i.quantity+' '+i.unit+' '+i.id.replace(/[_-]+/g,' ')]:[]);

export function linkedNativeMenu(plan:NativeNutritionPlan,date:string){
 const day=plan.days[weekday(date) as keyof NativeNutritionPlan['days']];
 return day ? plan.menus.find(m=>m.id===day.menuId) : undefined;
}
const nutrientLabels={calories:'Calories',protein:'Protein',carbs:'Carbohydrates',fat:'Fat',fibre:'Fibre'} as const;
function NutrientList({values}:{values:NativeNutrients}){
 return <dl className="el-metrics">{(Object.keys(nutrientLabels) as Array<keyof typeof nutrientLabels>).flatMap(key=>{
  const value=values[key];
  return value===null||value===undefined?[]:[<div key={key}><dt>{nutrientLabels[key]}</dt><dd>{value} {key==='calories'?'kcal':'g'}</dd></div>];
 })}</dl>;
}
function MealRow({recipe}:{recipe:NativeNutritionRecipe}){
 const portions=portion(recipe);
 return <section className="meal-plan-slot my-menu-row" aria-label={label(recipe.slot)}>
  <details>
   <summary className="my-menu-row-summary"><span className="my-menu-row-copy">
    <span className="my-menu-slot">{label(recipe.slot)}</span><span className="my-menu-recipe">{recipe.name}</span>
    {(recipe.nutrients.calories!==null||portions.length>0)&&<span className="my-menu-meta">
     {[recipe.nutrients.calories!==null?recipe.nutrients.calories+' kcal':null,portions[0]?(portions[0]+(portions.length>1?' + '+(portions.length-1)+' more': '')):null].filter(Boolean).join(' · ')}
    </span>}
   </span><JournalIcon name="ChevronRight"/></summary>
   <div className="my-menu-row-detail">
    {portions.length>0&&<><h3>Recommended amounts</h3><ul>{portions.map((text,i)=><li key={i}>{text}</li>)}</ul></>}
    {recipe.instructions&&<p className="my-menu-method">{recipe.instructions}</p>}
    <details><summary>Nutrition details</summary><NutrientList values={recipe.nutrients}/></details>
   </div>
  </details>
 </section>;
}
export function NativeLinkedNutrition({plan,date}:{plan:NativeNutritionPlan;date:string}){
 const menu=linkedNativeMenu(plan,date);
 const targetKeys=[['energy_kcal_approx','Energy','kcal'],['protein_g','Protein','g'],['carbs_g','Carbohydrates','g'],['fat_g','Fat','g'],['fibre_g','Fibre','g']] as const;
 return <section className="meal-plan-day" aria-label="Linked daily menu">
  <h2 className="my-menu-context">{weekday(date)}’s menu</h2>
  {menu?menu.recipes.map(recipe=><MealRow key={recipe.id} recipe={recipe}/>):<p>No menu is planned for this date.</p>}
  {menu?.totals&&<details className="meal-plan-targets"><summary>Planned daily totals</summary><NutrientList values={menu.totals}/></details>}
  <details className="meal-plan-targets"><summary>Plan targets</summary><dl className="el-metrics">
   {targetKeys.flatMap(([key,name,unit])=>{const value=plan.programme[key];return value===null||value===undefined?[]:[<div key={key}><dt>{name}</dt><dd>{value} {unit}</dd></div>];})}
  </dl></details>
  {plan.alternatives.length>0&&<details className="meal-plan-targets"><summary>Other recipes</summary>{plan.alternatives.map(recipe=><MealRow key={recipe.id} recipe={recipe}/>)}</details>}
 </section>;
}
