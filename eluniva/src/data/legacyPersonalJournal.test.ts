import {expect,it} from 'vitest';
import {parseLegacyHistory} from './legacyPersonalJournal';
it('preserves repeated archived meals, does not invent nutrient information or sessions, and uses the last check-in',async()=>{
 const d='2026-12-07',food=[d,'Lunch','Example meal',0,'',5];
 const r=await parseLegacyHistory({
  Plans:[['date','workout','nutrition','calorieTarget','proteinTarget'],[d,'Old plan']],
  Workouts:[['date','exercise','sets','reps','load','minutes','completed','notes'],[d,'Example exercise',2,3,'',4,'Completed','Earlier note']],
  Food:[['date','meal','food','calories','protein','carbs','fat'],food,food],
  Checkins:[['date','weight','sleep','steps','water','soreness','energy','notes'],[d,0,0,200],[d,0,0,0]],
 },'fictional-owner-and-source-scope');
 expect(r.meals.map(({id,...m})=>({hasId:!!id,...m}))).toEqual(Array(2).fill({hasId:true,date:d,name:'Example meal',
  portion:null,calories:0,protein:null,carbs:5,fat:null,fibre:null,mealSlot:'lunch'}));
 expect(r.meals[0].id).not.toBe(r.meals[1].id);expect(r.steps[0].steps).toBe(0);
 expect(r.workouts).toEqual([]);expect(r.days).toEqual([]);
 expect(r.legacyWorkouts[0]).toMatchObject({notes:'Earlier note',minutes:4,outcome:'Completed'});
});
