import {boundedSheetRanges,matchesSheetRange,SHEETS_GRID_FIELDS} from './sheetsGridBounds';
import {safeId,type GrantSession} from './googleAuth';
import {boundedJson} from './liveSyntheticPlanTransport';
import {empty,type MealLog,type Snapshot} from '../domain/models';
import {validNutrientAmount} from '../domain/nutrition';

const HEADERS={
 Plans:['date','workout','nutrition','calorieTarget','proteinTarget'],
 Workouts:['date','exercise','sets','reps','load','minutes','completed','notes'],
 Food:['date','meal','food','calories','protein','carbs','fat'],
 Checkins:['date','weight','sleep','steps','water','soreness','energy','notes'],
} as const;
const ranges=['Plans!A1:E1002','Workouts!A1:H1002','Food!A1:G1002','Checkins!A1:H1002'] as const;
type Tab=keyof typeof HEADERS;
export type LegacyWorkout=Readonly<{date:string;exercise:string;sets:number|null;reps:number|null;loadKg:number|null;minutes:number|null;outcome:string;notes:string}>;
type SheetCell=string|number|boolean|null;
export type LegacyHistory=Snapshot & {legacyWorkouts:readonly LegacyWorkout[]};
const unreadable=()=>new Error('The selected spreadsheet is not a recognized private journal.');
const s=(x:unknown,max=1200)=>typeof x==='string'&&x.length<=max&&x.trim()?x.trim():'';
const n=(x:unknown):number|null=>{
 if((typeof x!=='number'&&(typeof x!=='string'||!/^\d+(?:\.\d+)?$/.test(x.trim()))))return null;
 const v=Number(x);return Number.isFinite(v)&&v>=0?v:null;
};
const date=(x:unknown):string=>{
 const k=s(x,10);
 const d=new Date(k+'T12:00:00Z');
 if(!/^\d{4}-\d\d-\d\d$/.test(k)||!Number.isFinite(+d)||d.toISOString().slice(0,10)!==k)throw unreadable();
 return k;
};
const hash=async(s:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,'0')).join('');
function rows(raw:unknown,tab:Tab):SheetCell[][]{
 if(!Array.isArray(raw)||!Array.isArray(raw[0])||JSON.stringify(raw[0])!==JSON.stringify(HEADERS[tab])||raw.length>=1002)throw unreadable();
 return raw.slice(1).filter(r=>{
  if(!Array.isArray(r)||r.length>HEADERS[tab].length||r.some(c=>c!==null&&typeof c!=='string'&&typeof c!=='number'&&typeof c!=='boolean'))throw unreadable();
  return r.some(c=>c!==null&&c!=='');
 });
}
export async function parseLegacyHistory(tabs:Record<Tab,unknown>,scope:string):Promise<LegacyHistory>{
 rows(tabs.Plans,'Plans'); // Archived plans never replace the linked current plan.
 const seen=new Map<string,number>();
 const meals=await Promise.all(rows(tabs.Food,'Food').map(async row=>{
  const canonical=JSON.stringify(row),ordinal=seen.get(canonical)??0;
  seen.set(canonical,ordinal+1);
  const id='legacy-'+await hash(scope+':food:'+canonical+':'+ordinal);
  const name=s(row[2]);if(!name)throw unreadable();
  const slot=s(row[1],20).toLowerCase();
  const nutrient=(index:number,key:'calories'|'protein'|'carbs'|'fat')=>{
   const v=n(row[index]);return v===null||!validNutrientAmount(v,key)?null:v;
  };
  const meal:MealLog={id,date:date(row[0]),name,portion:null,
   calories:nutrient(3,'calories'),protein:nutrient(4,'protein'),carbs:nutrient(5,'carbs'),fat:nutrient(6,'fat'),fibre:null};
  if(slot==='breakfast'||slot==='lunch'||slot==='dinner'||slot==='snack')meal.mealSlot=slot;
  return meal;
 }));
 const prior=new Map<string,number|null>();
 for(const row of rows(tabs.Checkins,'Checkins')){
  const v=n(row[3]);prior.set(date(row[0]),v!==null&&Number.isInteger(v)&&v<=100000?v:null);
 }
 const steps=(await Promise.all([...prior].map(async([d,v])=>v===null?null:{date:d,steps:v,id:'legacy-'+await hash(scope+':steps:'+d)}))).filter(x=>x!==null);
 const legacyWorkouts=rows(tabs.Workouts,'Workouts').map(row=>({date:date(row[0]),exercise:s(row[1]),sets:n(row[2]),reps:n(row[3]),loadKg:n(row[4]),minutes:n(row[5]),outcome:s(row[6],80),notes:s(row[7])}));
 return {...empty,meals,steps,legacyWorkouts};
}
export function makeLegacyPersonalJournal(current:()=>GrantSession|null,fetcher:typeof fetch=globalThis.fetch.bind(globalThis)){
 const obj=(x:unknown):Record<string,unknown>=>{if(!x||typeof x!=='object'||Array.isArray(x))throw unreadable();return x as Record<string,unknown>;};
 async function get(grant:GrantSession,url:URL,limit:number){
  const active=()=>current()===grant&&!grant.rehearsal&&!!grant.verifiedEmail&&!grant.controller.signal.aborted&&Date.now()<grant.expiresAt;
  if(!active())throw new Error('Google access changed. Sign in again.');
  const r=await fetcher(url,{method:'GET',headers:{Authorization:'Bearer '+grant.accessToken,Accept:'application/json'},
   credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.any([grant.controller.signal,AbortSignal.timeout(15000)])});
  const data=await boundedJson(r,limit);
  if(!active())throw new Error('Google access changed. Sign in again.');
  return obj(data);
 }
 async function read(grant:GrantSession,id:string){
  if(!safeId(id))throw unreadable();
  const url=new URL('https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(id));
  url.searchParams.set('fields','id,name,description,mimeType,trashed,ownedByMe,isAppAuthorized,shared,version,permissions(type,role,deleted),appProperties');
  async function verify(){
   const f=await get(grant,url,16000);
   if(f.id!==id||f.mimeType!=='application/vnd.google-apps.spreadsheet'||f.trashed!==false||f.ownedByMe!==true||f.isAppAuthorized!==true||f.shared!==false||
     !Array.isArray(f.permissions)||f.permissions.length!==1||typeof f.version!=='string'||!/^\d{1,25}$/.test(f.version))throw unreadable();
   const p=obj(f.permissions[0]);if(p.role!=='owner'||p.type!=='user'||p.deleted===true)throw unreadable();
   if((typeof f.name==='string'&&/^Eluniva (?:QA |Synthetic |Fictional |Test )/i.test(f.name))||
      (typeof f.description==='string'&&/^Eluniva (?:native-layout )?synthetic /i.test(f.description))||
      (f.appProperties&&typeof obj(f.appProperties).elunivaEnvironment==='string'))throw unreadable();
   return f.version;
  }
  const before=await verify(),base='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(id);
  const grid=new URL(base);grid.searchParams.set('fields',SHEETS_GRID_FIELDS);
  const bounded=boundedSheetRanges(await get(grant,grid,48000),id,ranges,unreadable);
  const values=new URL(base+'/values:batchGet');
  for(const range of bounded)values.searchParams.append('ranges',range.a1);
  values.searchParams.set('valueRenderOption','UNFORMATTED_VALUE');
  const response=await get(grant,values,1_000_000);
  if(response.spreadsheetId!==id||!Array.isArray(response.valueRanges)||response.valueRanges.length!==ranges.length)throw unreadable();
  const vr=response.valueRanges;
  const tabs=Object.fromEntries(bounded.map((range,i)=>{
   const item=obj(vr[i]);
   if(!matchesSheetRange(item.range,range)||(item.majorDimension!==undefined&&item.majorDimension!=='ROWS')||
      !Array.isArray(item.values)||item.values.length>range.rows)throw unreadable();
   return [range.tab,item.values];
  })) as Record<Tab,unknown>;
  if(await verify()!==before)throw new Error('The archive changed while it was loading. Try again.');
  const data=await parseLegacyHistory(tabs,grant.account.id+':'+id);
  if(current()!==grant||grant.controller.signal.aborted||Date.now()>=grant.expiresAt)throw new Error('Google access changed. Sign in again.');
  return data;
 }
 return {read};
}
