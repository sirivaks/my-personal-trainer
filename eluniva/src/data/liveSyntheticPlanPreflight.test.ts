import { describe,expect,it,vi } from 'vitest';
import {
  LIVE_SYNTHETIC_PLAN_ENV,LIVE_SYNTHETIC_PLAN_HEADER,LIVE_SYNTHETIC_PLAN_RANGE,LIVE_SYNTHETIC_PLAN_TITLE,
  liveSyntheticPlanBinding,makeLiveSyntheticPlanPreflight,type LiveSyntheticPlanSession,
} from './liveSyntheticPlanPreflight';
import { planEnvelope } from './sheetsPlanRehearsal';
import { decodeSheets,SHEETS_HEADER } from './sheetsCodec';

const subject='verified-qa-user-123', sheetId='fictional-google-style-sheet-456';
const scope={subject,sheetId};
const dates='2026-12-07';
const training={startDate:dates,programme:{
  schemaVersion:1,id:'preflight-lantern',revision:1,name:'Lantern practice',sessionDurationCapMinutes:12,
  templates:[{id:'step',name:'Lantern session',steps:[{id:'walking',name:'Easy walk',phase:'training',durationMinutes:9}]}],
  weeks:[{days:[{kind:'session',templateId:'step'},...Array.from({length:6},()=>({kind:'rest'}))]}],
}};
const food={rotation:{
  recipes:[{id:'garden',name:'Garden bowl',portion:'1 bowl',method:'Mix cooked greens.'}],
  menus:[{id:'first-menu',name:'Garden menu',meals:{lunch:'garden'}}],
  week:Object.fromEntries(['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday']
    .map((d,i)=>[d,i===0?{kind:'menu',menuId:'first-menu'}:{kind:'flexible'}])),
},swaps:[],targets:{calories:1800,protein:100,fibre:28,source:'Fictional goals'}};
const entry=(kind:'importedProgramme'|'nutritionPlan',data:unknown)=>
  [1,LIVE_SYNTHETIC_PLAN_ENV,subject,sheetId,kind,kind==='importedProgramme'?'imported-programme':'nutrition-plan',JSON.stringify(data)];
const rows=()=>[entry('importedProgramme',training),entry('nutritionPlan',food)];
const response=(values:unknown[]=rows())=>({range:LIVE_SYNTHETIC_PLAN_RANGE,majorDimension:'ROWS',values:[LIVE_SYNTHETIC_PLAN_HEADER,...values]});
const file=async()=>({id:sheetId,name:LIVE_SYNTHETIC_PLAN_TITLE,mimeType:'application/vnd.google-apps.spreadsheet',
  trashed:false,ownedByMe:true,isAppAuthorized:true,shared:false,
  permissions:[{type:'user',role:'owner'}],appProperties:await liveSyntheticPlanBinding(scope)});
const getSession=()=>({...scope,signal:new AbortController().signal,expiresAt:Date.now()+300000});
async function setup() {
  let session:LiveSyntheticPlanSession|null=getSession();
  const metadata=await file();
  const verifyMetadata=vi.fn<(session:LiveSyntheticPlanSession)=>Promise<unknown>>(async()=>metadata);
  const readRange=vi.fn<(session:LiveSyntheticPlanSession,range:string)=>Promise<unknown>>(async()=>response());
  const read=makeLiveSyntheticPlanPreflight(()=>session,{verifyMetadata,readRange});
  return {metadata,verifyMetadata,readRange,read,switchTo(next:LiveSyntheticPlanSession|null){session=next;}};
}

describe('detached live-synthetic planning preflight',()=>{
  it('accepts the bounded matching workbook and returns only validated fixture plans',async()=>{
    const h=await setup();
    const result=await h.read(scope);
    expect(result).toEqual({importedProgramme:training,nutritionPlan:food});
    expect(h.verifyMetadata).toHaveBeenCalledTimes(2);
    expect(h.readRange).toHaveBeenCalledTimes(1);
    const [detached,range]=h.readRange.mock.calls[0];
    expect(Object.keys(detached).sort()).toEqual(['expiresAt','sheetId','signal','subject']);
    expect(Object.isFrozen(detached)).toBe(true);
    expect(range).toBe(LIVE_SYNTHETIC_PLAN_RANGE);
    h.readRange.mockResolvedValueOnce(response([]));
    await expect(h.read(scope)).resolves.toEqual({});
  });

  it('requires owner-only app authorization and the exact new environment and workbook binding before reading rows',async()=>{
    const edits=[
      {id:'moved-private-file-99'}, {ownedByMe:false}, {isAppAuthorized:false},
      {trashed:true}, {shared:undefined}, {shared:true},
      {permissions:[{type:'user',role:'owner'},{type:'anyone',role:'reader'}]},
      {appProperties:undefined},
    ];
    for (const patch of edits) {
      const h=await setup();h.verifyMetadata.mockResolvedValueOnce({...h.metadata,...patch});
      await expect(h.read(scope)).rejects.toMatchObject({code:'access'});
      expect(h.readRange).not.toHaveBeenCalled();
    }
    for (const patch of [{elunivaEnvironment:'synthetic-plans-rehearsal'},{elunivaSchema:'2'},{elunivaSubject:'stale-owner'},{elunivaPlanWorkbook:'copied-marker'}]) {
      const h=await setup();h.verifyMetadata.mockResolvedValueOnce({...h.metadata,appProperties:{...h.metadata.appProperties,...patch}});
      await expect(h.read(scope)).rejects.toMatchObject({code:'access'});
      expect(h.readRange).not.toHaveBeenCalled();
    }
  });

  it('rejects wrong-account scopes, mocked scopes, expired sessions and malicious range responses',async()=>{
    const empty=await setup();
    for (const x of [{subject:'other-qa-user-123',sheetId},{subject,sheetId:'fixture-private-plan'},{subject:'fixture-account-129',sheetId}]) {
      await expect(empty.read(x)).rejects.toMatchObject({code:'session'});
    }
    empty.switchTo({...getSession(),expiresAt:Date.now()-1});
    await expect(empty.read(scope)).rejects.toMatchObject({code:'session'});
    expect(empty.verifyMetadata).not.toHaveBeenCalled();
    const badRow=(i:number,value:unknown)=>entry('importedProgramme',training).map((x,n)=>n===i?value:x);
    const responses=[
      {...response(),range:'Unrelated_Tab!A1:G4'},
      {...response(),majorDimension:'COLUMNS'},
      response([badRow(1,'synthetic-sheets-rehearsal')]),
      response([badRow(2,'other-qa-user-123')]),
      response([badRow(3,'other-sheet-id-011')]),
      response([badRow(6,'={"formula":1}')]),
      response([badRow(6,'{"startDate":"2030-12-01","startDate":"2026-12-07","programme":{}}')]),
      response([badRow(6,'{"value":"'+('é'.repeat(10001))+'"}')]),
      response([entry('importedProgramme',{...training,startDate:'2026-02-30'})]),
      response([entry('nutritionPlan',{...food,targets:{calories:-1,source:'Invalid'}})]),
      response([rows()[0],rows()[0]]),response([...rows(),rows()[0]]),
    ];
    for (const wrong of responses) {
      const h=await setup();h.readRange.mockResolvedValueOnce(wrong);
      await expect(h.read(scope)).rejects.toMatchObject({code:'schema'});
    }
  });

  it('withholds the snapshot after permission changes, disconnect, or replacement during the read',async()=>{
    const h=await setup();
    h.verifyMetadata.mockResolvedValueOnce(h.metadata).mockResolvedValueOnce({...h.metadata,shared:true});
    await expect(h.read(scope)).rejects.toMatchObject({code:'access'});
    for (const replace of [null,getSession(), {...getSession(),sheetId:'new-QA-workbook-456'}]) {
      const k=await setup();
      k.readRange.mockImplementationOnce(async()=>{k.switchTo(replace);return response();});
      await expect(k.read(scope)).rejects.toMatchObject({code:'session'});
    }
    const malformed=await setup();
    malformed.readRange.mockRejectedValueOnce(new Error('private transport text'));
    await expect(malformed.read(scope)).rejects.not.toThrow('private transport text');
  });

  it('cannot enable rehearsal decoding for unbound live IDs or old readers',()=>{
    expect(()=>planEnvelope('importedProgramme',scope,{
      id:'imported-programme',version:1,environment:LIVE_SYNTHETIC_PLAN_ENV,owner:subject,workbook:sheetId,plan:training
    })).toThrow();
    expect(()=>decodeSheets([SHEETS_HEADER,[1,'op-1',subject,'importedProgramme','imported-programme',0,'save','2026-12-04T00:00:00.000Z',JSON.stringify(training)]],subject)).toThrow();
  });
});
