import {describe,expect,it} from 'vitest';
import type {GrantSession} from './googleAuth';
import {makePersonalPlanSources} from './personalPlanSources';
import {nativeTabs,nativeWorkout} from './macNativeQaFixtures';

const fitness='fixture-fitness-1234',nutrition='fixture-nutrition-1234';
const clamped=['Programme!A1:B100','Rotation!A1:B16','Recipes!A1:J100','Ingredients!A1:I100','Daily_totals!A1:F65','Coffee!A1:E100'];
function harness(problem?:'shared'|'duplicate'|'narrow'|'wrong-range'|'overflow'){
 const grant:GrantSession={account:{id:'fixture-owner-1234',name:''},verifiedEmail:'owner@example.test',accessToken:'fixture-token-1234',expiresAt:Date.now()+60000,controller:new AbortController()};
 const trace:string[]=[];
 const source=makePersonalPlanSources(()=>grant,async(input,init)=>{
  const u=new URL(String(input));
  expect(init?.method).toBe('GET');
  expect(init?.cache).toBe('no-store');
  expect(init?.redirect).toBe('error');
  const f=u.pathname.endsWith('/'+fitness);
  if(u.hostname==='www.googleapis.com'&&u.pathname.endsWith('/export')){
   trace.push('doc');return new Response(nativeWorkout(false));
  }
  if(u.hostname==='www.googleapis.com'){
   trace.push('permissions');
   return Response.json({id:f?fitness:nutrition,mimeType:f?'application/vnd.google-apps.document':'application/vnd.google-apps.spreadsheet',trashed:false,ownedByMe:true,isAppAuthorized:true,shared:problem==='shared',version:'42',permissions:[{type:'user',role:'owner'}]});
  }
  if(u.pathname.endsWith('/'+nutrition)){
   trace.push('grid');
   expect(u.searchParams.get('fields')).toBe('spreadsheetId,sheets(properties(sheetId,title,sheetType,gridProperties(rowCount,columnCount)))');
   const sheets=Object.keys(nativeTabs).map((title,sheetId)=>({properties:{title,sheetId,sheetType:'GRID',gridProperties:{rowCount:100,columnCount:problem==='narrow'&&title==='Recipes'?2:12}}}));
   if(problem==='duplicate')sheets.push(sheets[0]);
   return Response.json({spreadsheetId:nutrition,sheets});
  }
  trace.push('values');
  const ranges=u.searchParams.getAll('ranges');
  expect(ranges.map(v=>v.replaceAll("'",''))).toEqual(clamped);
  return Response.json({spreadsheetId:nutrition,valueRanges:ranges.map((range,i)=>{
   const [tab,coords]=range.replaceAll("'",'').split('!');
   const values=problem==='overflow'&&i===0?Array.from({length:101},()=>[]):nativeTabs[tab];
   return {range:problem==='wrong-range'&&i===0?tab+'!A1:B101':i%2?range:tab+'!'+coords,majorDimension:'ROWS',values};
  })});
 });
 return {trace,read:()=>source.contents(grant,{fitness,nutrition},'2026-12-07')};
}
describe('personal plan nutrition grid bounds',()=>{
 it('checks owner access before clamped reads and accepts equivalent exact A1 ranges',async()=>{
  const h=harness();await expect(h.read()).resolves.toMatchObject({versions:{fitness:'42',nutrition:'42'}});
  expect(h.trace.slice(0,3)).toEqual(['permissions','permissions','grid']);
  expect(h.trace.slice(-2)).toEqual(['permissions','permissions']);
 });
 it.each(['shared','duplicate','narrow'] as const)('fails closed before content if %s',async(problem)=>{
  const h=harness(problem);await expect(h.read()).rejects.toThrow();
  expect(h.trace).not.toContain('doc');expect(h.trace).not.toContain('values');
  if(problem==='shared')expect(h.trace).not.toContain('grid');
 });
 it.each(['wrong-range','overflow'] as const)('rejects %s response',async(problem)=>{
  await expect(harness(problem).read()).rejects.toThrow(/Nutrition spreadsheet format/);
 });
});
