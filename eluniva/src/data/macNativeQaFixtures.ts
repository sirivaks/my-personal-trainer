/** Fabricated Mac QA fixtures. Never supply personal plans here. */
const days=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
export const nativeWorkout=(edited:boolean)=>[
 edited?'Updated Harbor test programme':'Harbor test programme',
 'Private personal programme | 1 weeks | 1 gym days/week | 1 planned workouts | Maximum 30 minutes/session',
 'Weekly schedule',...days.map((day,i)=>day+' — '+(i===0?'Harbor test workout':'Rest')),
 'Monday — Harbor test workout and technique','Warm-up and activation: Gentle treadmill walk.',
 '1. Test squat — 2 × 8–10 · Rest 45 sec','Primary: Quadriceps · Secondary: Glutes','Use a comfortable range.',
 'Cardio: Easy walking.','Cooldown: Easy breathing.'
].join('\n');
export const nativeTabs:Readonly<Record<string,readonly (readonly (number|string)[])[]>>={
 Programme:[['field','value'],['version','1.0'],['status','QA'],['energy_kcal_approx',1800],['protein_g','50–60']],
 Rotation:[['weekday','menu_id'],...days.map(d=>[d,'fruit'])],
 Recipes:[['recipe_id','menu_id','meal_slot','name','instructions','kcal','protein_g','carbs_g','fat_g','fibre_g'],
  ['r1','fruit','breakfast','Fictional cereal','Combine in a bowl',250,9,42,5,2],
  ['r2','fruit','lunch','Test grain bowl','Combine cooked grains and greens',345,12,44,8,6],
  ['r3','fruit','snack','Fictional fruit','Slice it',50,0,10,0,3],
  ['r4','fruit','dinner','Fictional soup','Heat gently',390,12,40,15,6]],
 Ingredients:[['recipe_id','ingredient_id','quantity','unit','kcal','protein_g','carbs_g','fat_g','fibre_g'],['r2','example-grain',200,'g',345,12,44,8,6]],
 Daily_totals:[['menu_id','kcal','protein_g','carbs_g','fat_g','fibre_g'],['fruit',1035,33,136,28,17]],
 Coffee:[['item','quantity','unit','kcal','note'],['Coffee',150,'ml',0,'Optional']],
};
