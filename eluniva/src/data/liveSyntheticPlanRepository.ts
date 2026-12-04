import type { Repository, RepositorySnapshot } from './repository';
import { allowedLiveSyntheticPlanOrigin } from './googlePilotOrigin';
import { authorizeGoogle, ownerOnly, preloadGoogle, safeId, type GrantSession } from './googleAuth';
import {
  LIVE_SYNTHETIC_PLAN_ENV as mode,LIVE_SYNTHETIC_PLAN_HEADER as header,LIVE_SYNTHETIC_PLAN_TAB as tab,
  LIVE_SYNTHETIC_PLAN_TITLE as title, liveSyntheticPlanBinding, type LiveSyntheticPlanScope, type LiveSyntheticPlanSnapshot,
} from './liveSyntheticPlanPreflight';
import { boundedJson,makeGoogleLiveSyntheticPlanReader } from './liveSyntheticPlanTransport';
import { parseProgrammeImport } from '../domain/programmeImport';
import { validateMealRotationPlan } from './localMealRotation';
import { withImportedProgrammeDays,type ImportedProgrammeActivation } from './importedProgrammeLocal';
import { DEMO_DATE,empty,type Account } from '../domain/models';

const slots=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'] as const;
const programme=parseProgrammeImport(JSON.stringify({
  schemaVersion:1,id:'lantern-qa',revision:1,name:'Lantern QA programme',sessionDurationCapMinutes:15,
  templates:[{id:'circuit',name:'Lantern circuit',steps:[{id:'walk',name:'Easy walking',phase:'training',durationMinutes:10}]}],
  weeks:[{days:[{kind:'session',templateId:'circuit'},...slots.slice(1).map(()=>({kind:'rest'}))]}],
}));
const nutritionPlan=validateMealRotationPlan({
  rotation:{week:Object.fromEntries(slots.map((d,i)=>[d,i===0?{kind:'menu',menuId:'orchard'}:{kind:'flexible'}])),
    menus:[{id:'orchard',name:'Orchard QA menu',meals:{lunch:'grain'}}],
    recipes:[{id:'grain',name:'Fictional grain bowl',portion:'1 sample bowl',method:'Combine cooked grains with greens.'}]},
  swaps:[],targets:{calories:2020,protein:86,source:'Bundled fictional QA'},
});
const expected:LiveSyntheticPlanSnapshot={importedProgramme:{startDate:DEMO_DATE,programme},nutritionPlan};
const fields='id,name,mimeType,trashed,ownedByMe,isAppAuthorized,shared,permissions(type,role,deleted),appProperties';
const drive='https://www.googleapis.com/drive/v3/files';
const sheets='https://sheets.googleapis.com/v4/spreadsheets';
const invalid=()=>new Error('The fictional planning workbook could not be verified.');
const uncertain=()=>new Error('Workbook setup could not be confirmed. Check Google Drive before creating another sheet.');
const shape=(value:unknown):Record<string,unknown>=>{
  if(!value||typeof value!=='object'||Array.isArray(value))throw invalid();
  return value as Record<string,unknown>;
};
const trustedId=(id:unknown):id is string=>safeId(id)&&!id.startsWith('fixture-');
const hasNoAppProperties=(value:unknown)=>value===undefined||
  (value!==null&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===0);
const bookUrl=(id:string)=>drive+'/'+encodeURIComponent(id)+'?fields='+encodeURIComponent(fields);

export function openLiveSyntheticPlanRepository(clientId:string):Repository {
  if(!allowedLiveSyntheticPlanOrigin(window.location.origin,clientId,import.meta.env.DEV)||
     import.meta.env.VITE_ELUNIVA_LIVE_SYNTHETIC_PLAN_QA!=='true'||!isSecureContext||
     typeof AbortSignal.any!=='function'||typeof AbortSignal.timeout!=='function')throw invalid();
  const listeners=new Set<(a:Account|null)=>void>();
  let grant:GrantSession|null=null, pending:AbortController|null=null;
  let admitted:Parameters<typeof makeGoogleLiveSyntheticPlanReader>[0] extends ()=>infer T ? T : never=null;
  let expiry:number|undefined, starting:GrantSession|null=null;
  const getFetch=globalThis.fetch.bind(globalThis);
  const readPlans=makeGoogleLiveSyntheticPlanReader(()=>admitted,getFetch);

  function disconnect(){
    pending?.abort();pending=null;grant=null;admitted=null;starting=null;
    if(expiry!==undefined)window.clearTimeout(expiry);
    expiry=undefined;
    listeners.forEach(fn=>fn(null));
  }
  function assertActive(active:GrantSession){
    if(grant!==active||active.controller!==pending||active.controller.signal.aborted||Date.now()>=active.expiresAt||
      active.rehearsal||!trustedId(active.account.id)||!/^[A-Za-z0-9._~+/-]{8,4096}={0,2}$/.test(active.accessToken))throw invalid();
  }
  function expireIfStale(){
    if(grant&&(grant.controller.signal.aborted||grant.controller!==pending||Date.now()>=grant.expiresAt))disconnect();
  }
  async function prepareRequest(active:GrantSession,url:string,method:'GET'|'POST'|'PATCH'|'PUT',data?:unknown){
    assertActive(active);
    const response=await getFetch(url,{method,credentials:'omit',redirect:'error',cache:'no-store',
      headers:{Authorization:'Bearer '+active.accessToken,Accept:'application/json',...(data?{'Content-Type':'application/json'}:{})},
      signal:AbortSignal.any([active.controller.signal,AbortSignal.timeout(15000)]),
      ...(data?{body:JSON.stringify(data)}:{})});
    const result=shape(await boundedJson(response,16000));
    assertActive(active);
    return result;
  }
  async function find(active:GrantSession):Promise<string|null>{
    const params=new URLSearchParams({
      q:"trashed = false and 'me' in owners and mimeType = 'application/vnd.google-apps.spreadsheet' and (name = '"+title+
        "' or appProperties has { key='elunivaEnvironment' and value='"+mode+"' })",
      spaces:'drive',corpora:'user',pageSize:'2',fields:'nextPageToken,incompleteSearch,files(id)',
    });
    const payload=await prepareRequest(active,drive+'?'+params,'GET');
    if(payload.nextPageToken||payload.incompleteSearch||!Array.isArray(payload.files)||payload.files.length>1)throw invalid();
    if(!payload.files.length)return null;
    const id=shape(payload.files[0]).id;
    if(!trustedId(id))throw invalid();
    return id;
  }
  async function snapshotFor(scope:LiveSyntheticPlanScope):Promise<RepositorySnapshot>{
    const saved=await readPlans(scope);
    // Do not display a modified, manually repurposed or real-content workbook,
    // even if its original synthetic metadata and JSON shape survived.
    if(JSON.stringify(saved.importedProgramme)!==JSON.stringify(expected.importedProgramme)||
       JSON.stringify(saved.nutritionPlan)!==JSON.stringify(expected.nutritionPlan))throw invalid();
    const importedProgramme:ImportedProgrammeActivation={schemaVersion:1,environment:mode,accountId:scope.subject,...saved.importedProgramme!};
    return {...empty,days:withImportedProgrammeDays([],importedProgramme),importedProgramme,nutritionPlan:saved.nutritionPlan};
  }
  async function admit(active:GrantSession,id:string):Promise<Account>{
    assertActive(active);
    const scope={subject:active.account.id,sheetId:id};
    const binding=Object.freeze({session:Object.freeze({...scope,expiresAt:active.expiresAt,signal:active.controller.signal}),accessToken:active.accessToken});
    admitted=binding;
    try{await snapshotFor(scope);assertActive(active);if(admitted!==binding)throw invalid();}
    catch(error){if(admitted===binding)admitted=null;throw error;}
    return active.account;
  }
  async function bootstrap(active:GrantSession):Promise<Account>{
    const locks=navigator.locks;
    if(!locks)throw uncertain();
    // The marker is account-scoped, contains no grant or file ID, and is never
    // reused or cleared to retry an uncertain create. The lock is device-local;
    // an ambiguous discovery will fail closed rather than pick either workbook.
    const identity=(await liveSyntheticPlanBinding({subject:active.account.id,sheetId:'unallocated-qa'})).elunivaSubject;
    const key='eluniva:live-fictional-plan:first-setup:'+identity;
    return locks.request(key,{signal:active.controller.signal},async()=>{
      assertActive(active);
      if(await find(active)!==null||localStorage.getItem(key))throw uncertain();
      localStorage.setItem(key,'started');
      const id=(await prepareRequest(active,sheets+'?fields=spreadsheetId','POST',{
        properties:{title,locale:'en_US',timeZone:'Etc/UTC'},
        sheets:[{properties:{title:tab,gridProperties:{rowCount:4,columnCount:7,frozenRowCount:1}}}],
      })).spreadsheetId;
      if(!trustedId(id))throw uncertain();
      const privateFile=async()=>{
        const file=await prepareRequest(active,bookUrl(id),'GET');
        if(file.shared!==false||!ownerOnly(file,id,title))throw uncertain();
        return file;
      };
      if(!hasNoAppProperties((await privateFile()).appProperties))throw uncertain();
      // A second discovery catches ambiguous/raced file creation. Never write
      // to an ID discovered independently of this request's create receipt.
      if(await find(active)!==id)throw uncertain();
      const range=tab+'!A1:G3';
      const context=[1,mode,active.account.id,id];
      await prepareRequest(active,sheets+'/'+encodeURIComponent(id)+'/values/'+encodeURIComponent(range)+'?valueInputOption=RAW','PUT',{
        range,majorDimension:'ROWS',values:[header,
          [...context,'importedProgramme','imported-programme',JSON.stringify(expected.importedProgramme)],
          [...context,'nutritionPlan','nutrition-plan',JSON.stringify(expected.nutritionPlan)],
        ],
      });
      if(!hasNoAppProperties((await privateFile()).appProperties)||await find(active)!==id)throw uncertain();
      await prepareRequest(active,bookUrl(id),'PATCH',{appProperties:await liveSyntheticPlanBinding({subject:active.account.id,sheetId:id})});
      if(await find(active)!==id)throw uncertain();
      return admit(active,id);
    });
  }
  return {
    mode:'sheets',readOnly:true,liveSyntheticPlanQa:true,
    prepareSheets:()=>preloadGoogle(),
    account:async()=>{
      expireIfStale();
      return admitted&&grant&&admitted.session.subject===grant.account.id&&admitted.session.signal===grant.controller.signal?grant.account:null;
    },
    authorizeSheets:async()=>{
      disconnect();
      const controller=new AbortController();pending=controller;
      try{
        const next=await authorizeGoogle(clientId,controller);
        if(pending!==controller||controller.signal.aborted)throw invalid();
        grant=next;assertActive(next);
        expiry=window.setTimeout(()=>{if(next===grant)disconnect();},Math.max(0,next.expiresAt-Date.now()));
        const id=await find(next);
        return id?await admit(next,id):null;
      }catch(error){if(pending===controller)disconnect();throw error;}
    },
    createSheets:async()=>{
      const active=grant;
      if(!active||admitted||starting)throw uncertain();
      starting=active;
      try{return await bootstrap(active);}
      catch{if(active===grant)disconnect();throw uncertain();}
      finally{if(starting===active)starting=null;}
    },
    signIn:async()=>{throw invalid();},
    signOut:async()=>{disconnect();},
    onSessionChange(listener){
      if(!listeners.size){
        window.addEventListener('pageshow',expireIfStale);
        document.addEventListener('visibilitychange',expireIfStale);
      }
      listeners.add(listener);
      return ()=>{
        listeners.delete(listener);
        if(!listeners.size){
          window.removeEventListener('pageshow',expireIfStale);
          document.removeEventListener('visibilitychange',expireIfStale);
        }
      };
    },
    read:async account=>{
      const selected=admitted,active=grant;
      if(!selected||!active||selected.session.subject!==account)throw invalid();
      try{
        if(await find(active)!==selected.session.sheetId)throw invalid();
        return await snapshotFor(selected.session);
      }catch(error){if(grant===active&&admitted===selected)disconnect();throw error;}
    },
    save:async()=>{throw invalid();},remove:async()=>{throw invalid();},
  };
}
