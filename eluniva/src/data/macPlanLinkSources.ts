import {safeId,type GrantSession} from './googleAuth';
import {boundedJson,boundedText} from './liveSyntheticPlanTransport';
import {parseProgrammeImport} from '../domain/programmeImport';
import {validateMealRotationPlan} from './localMealRotation';

export const LINK_SOURCE={
 fitness:{title:'Eluniva QA Fitness Source',mime:'application/vnd.google-apps.document'},
 nutrition:{title:'Eluniva QA Nutrition Source',mime:'application/vnd.google-apps.spreadsheet'},
} as const;
export type SourceKind=keyof typeof LINK_SOURCE;
export type LinkIds=Readonly<Record<SourceKind,string>>;
const marker='Eluniva synthetic plan linking fixture v1. No personal data.';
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
  url.searchParams.set('fields','id,name,description,mimeType,trashed,ownedByMe,isAppAuthorized,shared,permissions(type,role,deleted)');
  const f=obj(await boundedJson(await get(grant,url),16000)),expected=LINK_SOURCE[kind];
  if(f.id!==id||f.name!==expected.title||f.description!==marker||f.mimeType!==expected.mime||f.trashed!==false||
   f.ownedByMe!==true||f.isAppAuthorized!==true||f.shared!==false||
   !Array.isArray(f.permissions)||f.permissions.length!==1)throw noAccess();
  const p=obj(f.permissions[0]);
  if(p.type!=='user'||p.role!=='owner'||p.deleted===true)throw noAccess();
  assertGrant(grant);
 }
 async function contents(grant:GrantSession,ids:LinkIds){
  if(ids.fitness===ids.nutrition)throw noAccess();
  // Check both files before requesting either document body, then check again before release.
  await Promise.all([verify(grant,ids.fitness,'fitness'),verify(grant,ids.nutrition,'nutrition')]);
  const doc=new URL('https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(ids.fitness)+'/export');
  doc.searchParams.set('mimeType','text/plain');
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
  await Promise.all([verify(grant,ids.fitness,'fitness'),verify(grant,ids.nutrition,'nutrition')]);
  assertGrant(grant);
  return {startDate:fitness.startDate,programme,nutritionPlan};
 }
 return {contents};
}
