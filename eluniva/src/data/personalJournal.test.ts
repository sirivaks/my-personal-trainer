import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {webcrypto,createHash} from 'node:crypto';
import {makePersonalJournal} from './personalJournal';
import type {GrantSession} from './googleAuth';
import {SHEETS_HEADER} from './sheetsCodec';
const subject='mock-owner-subject',sheetId='fixture-journal-sheet',recordId='walk-log-test-001';
const marker={elunivaEnvironment:'personal-journal',elunivaSchema:'1',elunivaSubject:createHash('sha256').update(subject).digest('hex')};
const user=():GrantSession=>({account:{id:subject,name:'Owner'},verifiedEmail:'owner@example.test',accessToken:'not-a-live-token',expiresAt:Date.now()+60000,controller:new AbortController()});
beforeEach(()=>{
 const values=new Map<string,string>();
 vi.stubGlobal('isSecureContext',true);vi.stubGlobal('crypto',webcrypto);
 vi.stubGlobal('navigator',{locks:{request:async(_key:string,_o:unknown,cb:()=>Promise<unknown>)=>cb()}});
 vi.stubGlobal('localStorage',{getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>values.set(k,v),removeItem:(k:string)=>values.delete(k)});
});
afterEach(()=>vi.unstubAllGlobals());
function harness(start:'bound'|'synthetic'|'absent'='bound',allowCreate=false){
 let mode=start,shared=false,props:unknown=start==='bound'?marker:start==='synthetic'?{...marker,elunivaEnvironment:'synthetic-write'}:undefined;
 const ledger:unknown[][]=[[...SHEETS_HEADER]],calls:string[]=[];
 const g=user();let current:GrantSession|null=g;
 const transport=vi.fn(async(input:URL|RequestInfo,init?:RequestInit)=>{
  const u=new URL(String(input)),method=init?.method??'GET';
  expect(init?.cache).toBe('no-store');expect(init?.credentials).toBe('omit');
  expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer not-a-live-token');
  const reply=(data:unknown)=>Response.json(data);
  if(u.hostname==='www.googleapis.com'&&u.pathname==='/drive/v3/files'&&method==='GET'){
   calls.push('discover');return reply({files:mode==='absent'?[]:[{id:sheetId}]});
  }
  if(u.hostname==='www.googleapis.com'&&u.pathname.endsWith('/'+sheetId)){
   if(method==='PATCH'){
    expect(mode).toBe('absent');props=(JSON.parse(String(init?.body)) as {appProperties:unknown}).appProperties;
    mode='bound';calls.push('bind');return reply({});
   }
   calls.push('verify');return reply({id:sheetId,name:'Eluniva Personal Journal',mimeType:'application/vnd.google-apps.spreadsheet',
    trashed:false,ownedByMe:true,isAppAuthorized:true,shared,permissions:[{type:'user',role:'owner'}],appProperties:props});
  }
  if(u.hostname==='sheets.googleapis.com'&&u.pathname==='/v4/spreadsheets'&&method==='POST'){
   calls.push('create');expect(mode).toBe('absent');
   const request=JSON.parse(String(init?.body));expect(request.sheets[0].data[0].rowData).toEqual([{values:SHEETS_HEADER.map(stringValue=>({userEnteredValue:{stringValue}}))}]);
   return reply({spreadsheetId:sheetId});
  }
  if(u.hostname==='sheets.googleapis.com'&&u.pathname.includes('/'+sheetId+'/values/')){
   if(method==='GET'){calls.push('read');return reply({values:ledger});}
   calls.push('write');expect(u.searchParams.get('valueInputOption')).toBe('RAW');
   ledger.push(...JSON.parse(String(init?.body)).values);return reply({});
  }
  throw new Error('Unexpected request');
 });
 return {g,calls,allowShare:()=>{shared=true;},disconnect:()=>{current=null;g.controller.abort();},
  journal:makePersonalJournal(()=>current,transport,{allowCreate})};
}
describe('personal journal boundary',()=>{
 it('rejects renamed test sheets without reading contents',async()=>{
  const h=harness('synthetic');await expect(h.journal.read(h.g,sheetId)).rejects.toThrow();expect(h.calls).toEqual(['verify']);
 });
 it('appends and reads only owner journal data, blocks later sharing and session change',async()=>{
  const h=harness();expect((await h.journal.read(h.g,sheetId)).steps).toEqual([]);
  const row={id:recordId,date:'2026-12-07',steps:0};
  await h.journal.save(h.g,sheetId,'steps',row);expect((await h.journal.read(h.g,sheetId)).steps).toEqual([row]);
  expect(h.calls.filter(call=>call==='write')).toHaveLength(1);
  h.allowShare();await expect(h.journal.remove(h.g,sheetId,'steps',recordId)).rejects.toThrow();
  h.disconnect();await expect(h.journal.read(h.g,sheetId)).rejects.toThrow();
  expect(h.calls.filter(call=>call==='write')).toHaveLength(1);
 });
 it('does not create by default or create another visible journal',async()=>{
  const closed=harness('absent');await expect(closed.journal.create(closed.g)).rejects.toThrow();expect(closed.calls).toEqual([]);
  const h=harness('absent',true);expect(await h.journal.create(h.g)).toBe(sheetId);
  expect(h.calls).toEqual(expect.arrayContaining(['discover','create','verify','bind','read']));
  await expect(h.journal.create(h.g)).rejects.toThrow(/already exist/);
  expect(h.calls.filter(call=>call==='create')).toHaveLength(1);
 });
});
