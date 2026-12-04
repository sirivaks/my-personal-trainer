import {expect,it} from 'vitest';
import {makeLegacyPersonalJournal,parseLegacyHistory} from './legacyPersonalJournal';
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

it('clamps read-only archive requests to a smaller Google Sheets grid before mapping records',async()=>{
 const id='archive-sheet-test-id';
 const g={account:{id:'private-archive-test-owner',name:''},verifiedEmail:'owner@example.test',accessToken:'not-a-live-token',controller:new AbortController(),expiresAt:Date.now()+60000};
 const head:Record<string,string[]>={
  Plans:['date','workout','nutrition','calorieTarget','proteinTarget'],
  Workouts:['date','exercise','sets','reps','load','minutes','completed','notes'],
  Food:['date','meal','food','calories','protein','carbs','fat'],
  Checkins:['date','weight','sleep','steps','water','soreness','energy','notes'],
 };
 const calls:string[]=[];
 const archive=makeLegacyPersonalJournal(()=>g,async(input,init)=>{
  expect(init?.method).toBe('GET');
  const u=new URL(String(input));
  if(u.host==='www.googleapis.com'){
   calls.push('check');
   return Response.json({id,name:'Previous private archive',mimeType:'application/vnd.google-apps.spreadsheet',
    ownedByMe:true,shared:false,trashed:false,isAppAuthorized:true,version:'7',permissions:[{role:'owner',type:'user'}]});
  }
  if(!u.pathname.endsWith('/values:batchGet')){
   calls.push('grid');
   return Response.json({spreadsheetId:id,sheets:Object.keys(head).map((title,sheetId)=>({properties:{sheetId,title,sheetType:'GRID',gridProperties:{rowCount:100,columnCount:8}}}))});
  }
  calls.push('values');
  const ranges=u.searchParams.getAll('ranges').map(r=>r.replaceAll("'",''));
  expect(ranges).toEqual(['Plans!A1:E100','Workouts!A1:H100','Food!A1:G100','Checkins!A1:H100']);
  return Response.json({spreadsheetId:id,valueRanges:ranges.map(range=>({range,values:[head[range.split('!')[0]]]}))});
 });
 await expect(archive.read(g,id)).resolves.toMatchObject({legacyWorkouts:[],meals:[],steps:[]});
 expect(calls).toEqual(['check','grid','values','check']);
});
