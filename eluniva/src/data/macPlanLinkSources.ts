import {safeId,type GrantSession} from './googleAuth';
import {nativeWorkout,nativeTabs} from './macNativeQaFixtures';
import {boundedJson,boundedText} from './liveSyntheticPlanTransport';
import {parseProgrammeImport} from '../domain/programmeImport';
import {validateMealRotationPlan,type MealRotationPlan} from './localMealRotation';
import {parseNativeFitness,type NativeFitnessPlan} from './nativeFitnessSource';
import {NATIVE_NUTRITION_RANGES,parseNativeNutrition,type NativeNutritionPlan} from './nutritionWorkbookImport';


export const LINK_SOURCE={
 fitness:{title:'Eluniva QA Fitness Source',mime:'application/vnd.google-apps.document'},
 nutrition:{title:'Eluniva QA Nutrition Source',mime:'application/vnd.google-apps.spreadsheet'},
} as const;
export type SourceKind=keyof typeof LINK_SOURCE;
export type LinkIds=Readonly<Record<SourceKind,string>>;
const marker='Eluniva synthetic plan linking fixture v1. No personal data.';
const nativeMarker='Eluniva native-layout synthetic fixture v1. No personal data.';
export type NativeLinkedPlans=Readonly<{fitness:NativeFitnessPlan;nutrition:NativeNutritionPlan}>;
type LinkedPlans=Readonly<{kind:'native';startDate:string;native:NativeLinkedPlans}|{kind:'legacy';startDate:string;programme:ReturnType<typeof parseProgrammeImport>;nutritionPlan:MealRotationPlan}>;
const noAccess=()=>new Error('The selected test files could not be verified. Check that both are private test files owned by this Google account.');
const obj=(v:unknown):Record<string,unknown>=>{
 if(!v||typeof v!=='object'||Array.isArray(v))throw noAccess();
 return v as Record<string,unknown>;
};

export function makeMacLinkSources(current:()=>GrantSession|null, fetcher:typeof fetch){
 function assertGrant(grant:GrantSession){
  if(current()!==grant||grant.rehearsal||grant.controller.signal.aborted||Date.now()>=grant.expiresAt||
    !safeId(grant.account.id)||!/^[A-Za-z0-9._~+/-]{8,4096}={0,2}$/.test(grant.accessToken))throw noAccess();
 }
 async function get(grant:GrantSession,url:URL,accept='application/json'){
  assertGrant(grant);
  const response=await fetcher(url,{method:'GET',headers:{Authorization:'Bearer '+grant.accessToken,Accept:accept},
   credentials:'omit',redirect:'error',cache:'no-store',
   signal:AbortSignal.any([grant.controller.signal,AbortSignal.timeout(15000)])});
  assertGrant(grant);
  return response;
 }
 async function verify(grant:GrantSession,id:string,kind:SourceKind){
  if(!safeId(id))throw noAccess();
  const url=new URL('https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(id));
  url.searchParams.set('fields','id,name,description,mimeType,trashed,ownedByMe,isAppAuthorized,shared,version,permissions(type,role,deleted)');
  const f=obj(await boundedJson(await get(grant,url),16000)),expected=LINK_SOURCE[kind];
  if(f.id!==id||f.name!==expected.title||(f.description!==marker&&f.description!==nativeMarker)||f.mimeType!==expected.mime||f.trashed!==false||
   f.ownedByMe!==true||f.isAppAuthorized!==true||f.shared!==false||
   !Array.isArray(f.permissions)||f.permissions.length!==1)throw noAccess();
  const p=obj(f.permissions[0]);
  if(p.type!=='user'||p.role!=='owner'||p.deleted===true)throw noAccess();
  const layout=f.description===nativeMarker?'native':'legacy';
  if(layout==='native'&&(typeof f.version!=='string'||!/^\d{1,25}$/.test(f.version)))throw noAccess();
  assertGrant(grant);
  return {layout,version:f.version};
 }
 async function contents(grant:GrantSession,ids:LinkIds):Promise<LinkedPlans>{
  if(ids.fitness===ids.nutrition)throw noAccess();
  // Check both files before requesting either document body, then check again before release.
  const check=()=>Promise.all([verify(grant,ids.fitness,'fitness'),verify(grant,ids.nutrition,'nutrition')]);
  const before=await check();
  if(before[0].layout!==before[1].layout)throw noAccess();
  const unchanged=async()=>{
   const after=await check();
   if(after.some((meta,i)=>meta.layout!==before[i].layout||meta.version!==before[i].version))throw noAccess();
   assertGrant(grant);
  };
  const doc=new URL('https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(ids.fitness)+'/export');
  doc.searchParams.set('mimeType','text/plain');
  if(before[0].layout==='native'){
   const url=new URL('https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(ids.nutrition)+'/values:batchGet');
   const entries=NATIVE_NUTRITION_RANGES;
   for(const range of entries)url.searchParams.append('ranges',range);
   url.searchParams.set('valueRenderOption','UNFORMATTED_VALUE');url.searchParams.set('majorDimension','ROWS');
   const [text,payload]=await Promise.all([get(grant,doc,'text/plain').then(r=>boundedText(r,180000)),get(grant,url).then(r=>boundedJson(r,500000))]);
   const result=obj(payload);
   if(result.spreadsheetId!==ids.nutrition||!Array.isArray(result.valueRanges)||result.valueRanges.length!==entries.length)throw noAccess();
   const tabs:Record<string,unknown[][]>={};
   entries.forEach((range,i)=>{
    const tab=range.split('!')[0];
    const value=obj((result.valueRanges as unknown[])[i]);
    if(value.range!==range||!Array.isArray(value.values)||!value.values.every(row=>Array.isArray(row)))throw noAccess();
    tabs[tab]=value.values as unknown[][];
   });
   await unchanged();
   const startDate='2026-12-07'; // Synthetic native-layout preview only; not a personal programme start date.
   return {kind:'native',startDate,native:{fitness:parseNativeFitness(text,startDate),nutrition:parseNativeNutrition(tabs)}};
  }
  const sheet=new URL('https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(ids.nutrition)+'/values/'+encodeURIComponent('Eluniva_Link_QA!A1:A2'));
  sheet.searchParams.set('valueRenderOption','FORMULA');
  const [text,m]=await Promise.all([get(grant,doc,'text/plain').then(r=>boundedText(r,180000)),get(grant,sheet).then(r=>boundedJson(r,125000))]);
  const values=obj(m).values;
  if(!Array.isArray(values)||values.length!==2||!Array.isArray(values[0])||values[0].length!==1||
    values[0][0]!=='ELUNIVA_SYNTHETIC_LINK_V1'||!Array.isArray(values[1])||values[1].length!==1||
    typeof values[1][0]!=='string')throw noAccess();
  const fitness=obj(JSON.parse(text));
  if(fitness.schema!=='ELUNIVA_SYNTHETIC_LINK_V1'||Object.keys(fitness).sort().join(',')!=='programme,schema,startDate'||
   typeof fitness.startDate!=='string'||!/^20\d{2}-\d{2}-\d{2}$/.test(fitness.startDate))throw noAccess();
  const date=new Date(fitness.startDate+'T12:00:00Z');
  if(Number.isNaN(+date)||date.toISOString().slice(0,10)!==fitness.startDate||date.getUTCDay()!==1)throw noAccess();
  const programme=parseProgrammeImport(JSON.stringify(fitness.programme));
  if(!programme.id.startsWith('fixture-'))throw noAccess();
  const nutritionPlan=validateMealRotationPlan(JSON.parse(values[1][0]));
  if(nutritionPlan.rotation.recipes.some(x=>!x.id.startsWith('fixture-')))throw noAccess();
  await unchanged();
  return {kind:'legacy',startDate:fitness.startDate,programme,nutritionPlan};
 }
 const attempted=new WeakSet<GrantSession>();
 async function post(grant:GrantSession,url:URL,body:string,type='application/json'){
  assertGrant(grant);
  const response=await fetcher(url,{method:'POST',headers:{Authorization:'Bearer '+grant.accessToken,Accept:'application/json','Content-Type':type},body,
   credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.any([grant.controller.signal,AbortSignal.timeout(15000)])});
  assertGrant(grant);
  const json=obj(await boundedJson(response,16000));
  assertGrant(grant);
  return json;
 }
 async function provision(grant:GrantSession){
  assertGrant(grant);
  if(attempted.has(grant))throw noAccess();
  attempted.add(grant);
  const fileMeta=(kind:SourceKind)=>JSON.stringify({name:LINK_SOURCE[kind].title,mimeType:LINK_SOURCE[kind].mime,description:nativeMarker});
  const boundary='eluniva_qa_'+crypto.randomUUID().replace(/-/g,'');
  const docBody=['--'+boundary,'Content-Type: application/json; charset=UTF-8','',fileMeta('fitness'),
   '--'+boundary,'Content-Type: text/plain; charset=UTF-8','',nativeWorkout(false),'--'+boundary+'--',''].join('\r\n');
  const fitness=(await post(grant,new URL('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id'),
   docBody,'multipart/related; boundary='+boundary)).id;
  if(!safeId(fitness)||(await verify(grant,fitness,'fitness')).layout!=='native')throw noAccess();
  const nutrition=(await post(grant,new URL('https://www.googleapis.com/drive/v3/files?fields=id'),fileMeta('nutrition'))).id;
  if(!safeId(nutrition)||nutrition===fitness||(await verify(grant,nutrition,'nutrition')).layout!=='native')throw noAccess();
  const requests=Object.entries(nativeTabs).flatMap(([title,rows],i)=>{
   const sheetId=40000+i;
   return [{addSheet:{properties:{sheetId,title,gridProperties:{rowCount:1100,columnCount:16}}}},
    {updateCells:{start:{sheetId,rowIndex:0,columnIndex:0},rows:rows.map(row=>({values:row.map(value=>({userEnteredValue:
     typeof value==='number'?{numberValue:value}:{stringValue:value}}))})),fields:'userEnteredValue'}}];
  });
  await post(grant,new URL('https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(nutrition)+':batchUpdate'),JSON.stringify({requests}));
  const plans=await contents(grant,{fitness,nutrition});
  if(plans.kind!=='native')throw noAccess();
 }
 return {contents,provision};
}
