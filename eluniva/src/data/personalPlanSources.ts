import {boundedSheetRanges,matchesSheetRange,SHEETS_GRID_FIELDS} from './sheetsGridBounds';
import {safeId,type GrantSession} from './googleAuth';
import {boundedJson,boundedText} from './liveSyntheticPlanTransport';
import {parseNativeFitness} from './nativeFitnessSource';
import {NATIVE_NUTRITION_RANGES,parseNativeNutrition} from './nutritionWorkbookImport';
import type {LinkIds,SourceKind,NativeLinkedPlans} from './macPlanLinkSources';

const MIME={fitness:'application/vnd.google-apps.document',nutrition:'application/vnd.google-apps.spreadsheet'} as const;
const denied=()=>new Error('Google did not confirm owner-only access. Choose the original private files again after checking access in Drive.');
const invalidFile=(kind:SourceKind)=>new Error(kind==='fitness'?'The Fitness document format could not be verified. Check that you selected the approved Fitness document.':'The Nutrition spreadsheet format could not be verified. Check that you selected the approved Nutrition workbook.');
const obj=(v:unknown):Record<string,unknown>=>{
 if(!v||typeof v!=='object'||Array.isArray(v))throw denied();
 return v as Record<string,unknown>;
};
export type PersonalPlanRead=NativeLinkedPlans & {versions:Readonly<Record<SourceKind,string>>};

export function makePersonalPlanSources(current:()=>GrantSession|null,fetcher:typeof fetch=globalThis.fetch.bind(globalThis)){
 function assertGrant(grant:GrantSession){
  if(current()!==grant||grant.rehearsal||grant.controller.signal.aborted||Date.now()>=grant.expiresAt||
    !safeId(grant.account.id)||!grant.verifiedEmail||!/^[A-Za-z0-9._~+/-]{8,4096}={0,2}$/.test(grant.accessToken))
   throw new Error('Google access expired or changed. Sign in again.');
 }
 async function get(grant:GrantSession,url:URL,accept='application/json'){
  assertGrant(grant);
  let response:Response;
  try{
   response=await fetcher(url,{method:'GET',headers:{Authorization:'Bearer '+grant.accessToken,Accept:accept},
    credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.any([grant.controller.signal,AbortSignal.timeout(15000)])});
  }catch{
   assertGrant(grant);
   throw new Error('Google Drive could not be reached. Check your connection and retry.');
  }
  assertGrant(grant);
  if(response.status===401)throw new Error('Google access expired. Sign in again.');
  if(response.status===403||response.status===404)throw denied();
  if(!response.ok)throw new Error('Google could not open the selected file. Retry or check it in Drive.');
  return response;
 }
 async function verify(grant:GrantSession,id:string,kind:SourceKind):Promise<string>{
  if(!safeId(id))throw denied();
  const url=new URL('https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(id));
  url.searchParams.set('fields','id,name,description,mimeType,trashed,ownedByMe,isAppAuthorized,shared,version,permissions(type,role,deleted),appProperties');
  const f=obj(await boundedJson(await get(grant,url),16000));
  if(f.id!==id||f.mimeType!==MIME[kind]||f.trashed!==false||f.ownedByMe!==true||f.isAppAuthorized!==true||f.shared!==false||
     typeof f.version!=='string'||!/^\d{1,25}$/.test(f.version)||!Array.isArray(f.permissions)||f.permissions.length!==1)throw denied();
  const owner=obj(f.permissions[0]);
  if(owner.type!=='user'||owner.role!=='owner'||owner.deleted===true)throw denied();
  if((typeof f.name==='string'&&/^Eluniva (?:QA |Synthetic |Fictional |Test )/i.test(f.name))||
     (typeof f.description==='string'&&/^Eluniva (?:native-layout )?synthetic /i.test(f.description))||
     (f.appProperties&&typeof obj(f.appProperties).elunivaEnvironment==='string'&&/synthetic|fictional|rehearsal/i.test(String(obj(f.appProperties).elunivaEnvironment))))
   throw new Error('Choose the original private plan, not a development file.');
  assertGrant(grant);
  return f.version;
 }
 async function contents(grant:GrantSession,ids:LinkIds,startDate:string):Promise<PersonalPlanRead>{
  if(ids.fitness===ids.nutrition)throw denied();
  const check=()=>Promise.all([verify(grant,ids.fitness,'fitness'),verify(grant,ids.nutrition,'nutrition')]);
  const before=await check();
  const doc=new URL('https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(ids.fitness)+'/export');
  doc.searchParams.set('mimeType','text/plain');
  const spreadsheetUrl='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(ids.nutrition);
  const grid=new URL(spreadsheetUrl);grid.searchParams.set('fields',SHEETS_GRID_FIELDS);
  const ranges=boundedSheetRanges(await boundedJson(await get(grant,grid),48000),ids.nutrition,NATIVE_NUTRITION_RANGES,()=>invalidFile('nutrition'));
  const sheet=new URL(spreadsheetUrl+'/values:batchGet');
  for(const range of ranges)sheet.searchParams.append('ranges',range.a1);
  sheet.searchParams.set('valueRenderOption','UNFORMATTED_VALUE');sheet.searchParams.set('majorDimension','ROWS');
  const [text,payload]=await Promise.all([get(grant,doc,'text/plain').then(r=>boundedText(r,180000)),get(grant,sheet).then(r=>boundedJson(r,500000))]);
  const after=await check();
  if(after.some((v,i)=>v!==before[i]))throw new Error('A source changed during reading. Review both plans again.');
  const result=obj(payload);
  if(result.spreadsheetId!==ids.nutrition||!Array.isArray(result.valueRanges)||result.valueRanges.length!==ranges.length)throw invalidFile('nutrition');
  const tabs:Record<string,unknown[][]>={};
  ranges.forEach((range,i)=>{
   const value=obj((result.valueRanges as unknown[])[i]);
   if(!matchesSheetRange(value.range,range)||(value.majorDimension!==undefined&&value.majorDimension!=='ROWS')||
      !Array.isArray(value.values)||value.values.length>range.rows||!value.values.every(row=>Array.isArray(row)&&row.length<=range.columns))throw invalidFile('nutrition');
   tabs[range.tab]=value.values as unknown[][];
  });
  let fitness,nutrition;
  try{fitness=parseNativeFitness(text,startDate);}catch{throw invalidFile('fitness');}
  try{nutrition=parseNativeNutrition(tabs);}catch{throw invalidFile('nutrition');}
  assertGrant(grant);
  return {fitness,nutrition,versions:{fitness:before[0],nutrition:before[1]}};
 }
 return {contents};
}
