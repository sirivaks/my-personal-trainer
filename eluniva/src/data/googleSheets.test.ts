import { describe, expect, it, vi } from 'vitest';
import { makeGoogleSheetsStore, sheetsFixtureRows, type SheetsContext } from './googleSheets';
import { decodeSheets, SHEETS_HEADER } from './sheetsCodec';

const subject = '100000000000000000001';
const time = '2026-12-03T00:00:00.000Z';
const date = '2026-12-07';
const meal = { id:'meal-1', date, name:'Unsweetened black tea', portion:null, calories:0, protein:null, carbs:null, fat:null, fibre:null };
const row = (op:string, base:number, value:unknown = meal, owner=subject, action: 'save'|'delete'='save') => [
  1,op,owner,'meals',meal.id,base,action,time,JSON.stringify(value),
];
const response = (values:unknown) => new Response(JSON.stringify({values}));
const context = (overrides:Partial<SheetsContext>={}) => ({
  accessToken:'synthetic-token',subject,sheetId:'synthetic-selected-file',expiresAt:Date.now()+60000,
  signal:new AbortController().signal,...overrides,
});
const fetchMock = (handler: (url: RequestInfo | URL, options: RequestInit | undefined)=>Response|Promise<Response>) =>
  vi.fn<typeof fetch>((url,options)=>Promise.resolve(handler(url,options)));
const code = (err:string) => ({name:'SheetsError',code:err});

describe('Google Sheets codec',()=>{
  it('accepts exact versioned rows, preserving explicit zero versus unknown and replaying same operation once',()=>{
    const first = row('op-a',0), duplicate = [...first];
    duplicate[7] = '2026-12-03T00:00:01.000Z';
    const parsed = decodeSheets([...sheetsFixtureRows(subject),first,duplicate],subject);
    expect(parsed.snapshot.days).toHaveLength(7);
    expect(parsed.snapshot.meals).toEqual([meal]);
    expect(parsed.entries.get('meals:meal-1')?.revision).toBe(1);
  });

  it.each(['breakfast','lunch','dinner','snack'])('retains the optional %s meal category in v1 payloads', mealSlot => {
    const categorized = {...meal, mealSlot};
    const parsed = decodeSheets([SHEETS_HEADER,row('op-a',0),row('op-b',1,categorized)],subject);
    expect(parsed.snapshot.meals).toEqual([categorized]);
    expect(parsed.snapshot.meals[0].calories).toBe(0);
    expect(parsed.snapshot.meals[0].protein).toBeNull();
  });

  it.each([null, '', 'snacks', 'Breakfast', 0])('rejects a malformed meal category: %j', mealSlot => {
    expect(()=>decodeSheets([SHEETS_HEADER,row('op-a',0,{...meal,mealSlot})],subject)).toThrow(expect.objectContaining(code('schema')));
  });

  it('does not assign categories to legacy rows', () => {
    const [legacy] = decodeSheets([SHEETS_HEADER,row('op-a',0)],subject).snapshot.meals;
    expect(legacy).not.toHaveProperty('mealSlot');
  });

  it('fails closed on bad header, account mismatch, formula cells, impossible dates and replay forks',()=>{
    expect(()=>decodeSheets([['not the schema']],subject)).toThrow(expect.objectContaining(code('schema')));
    expect(()=>decodeSheets([SHEETS_HEADER,row('op-a',0,meal,'other')],subject)).toThrow(expect.objectContaining(code('schema')));
    expect(()=>decodeSheets([SHEETS_HEADER,[...row('op-a',0).slice(0,8),'=SOMEFORMULA()']],subject)).toThrow(expect.objectContaining(code('schema')));
    expect(()=>decodeSheets([SHEETS_HEADER,row('op-a',0,{...meal,date:'2026-02-31'})],subject)).toThrow(expect.objectContaining(code('schema')));
    expect(()=>decodeSheets([SHEETS_HEADER,row('op-a',0),row('op-b',0,{...meal,calories:10})],subject)).toThrow(expect.objectContaining(code('conflict')));
  });

  it('disallows unsafe completion appended after a stop and retaining duplicate activity dates',()=>{
    const w=(op:string,id:string,outcome:string)=>[1,op,subject,'workouts',id,0,'save',time,JSON.stringify({id,date,name:'Fixture',outcome,loadKg:null})];
    expect(()=>decodeSheets([SHEETS_HEADER,w('w-a','a','stopped'),w('w-b','b','completed')],subject)).toThrow(expect.objectContaining(code('conflict')));
    const steps=(id:string)=>[1,'op-'+id,subject,'steps',id,0,'save',time,JSON.stringify({id,date,steps:0})];
    expect(()=>decodeSheets([SHEETS_HEADER,steps('a'),steps('b')],subject)).toThrow(expect.objectContaining(code('conflict')));
  });
});

describe('Google Sheets transport contract',()=>{
  it('requests only selected fixed tab and exports without credentials or account metadata',async()=>{
    const ctx=context();
    const transport=fetchMock(()=>response([...sheetsFixtureRows(subject),row('op-a',0)]));
    const store=makeGoogleSheetsStore({getContext:()=>ctx,fetch:transport});
    const result=await store.exportSnapshot(subject);
    expect(result.records.meals).toEqual([meal]);
    expect(result.records.days).toHaveLength(7);
    expect(JSON.stringify(result)).not.toMatch(/synthetic-token|synthetic-selected-file|100000000000000000001/);
    const req=new URL(String(transport.mock.calls[0][0]));
    expect(req.origin).toBe('https://sheets.googleapis.com');
    expect(decodeURIComponent(req.pathname)).toBe("/v4/spreadsheets/synthetic-selected-file/values/'Eluniva_v1'!A1:I5002");
    expect(req.searchParams.get('valueRenderOption')).toBe('FORMULA');
    expect(transport.mock.calls[0][1]).toMatchObject({method:'GET',redirect:'error',credentials:'omit',cache:'no-store',signal:ctx.signal,headers:{Authorization:'Bearer synthetic-token'}});
    await expect(store.save(subject,'meals',meal)).rejects.toMatchObject(code('read-only'));
    expect(transport).toHaveBeenCalledTimes(1);
  });

  it('makes no API request for another or expired account and ignores a stale in-flight result',async()=>{
    let ctx=context({expiresAt:Date.now()-1});
    let finish: (r:Response)=>void = ()=>{ throw Error('not started'); };
    const transport=fetchMock(()=>new Promise<Response>(resolve=>{finish=resolve;}));
    const store=makeGoogleSheetsStore({getContext:()=>ctx,fetch:transport});
    await expect(store.read('other')).rejects.toMatchObject(code('session'));
    await expect(store.read(subject)).rejects.toMatchObject(code('session'));
    expect(transport).not.toHaveBeenCalled();
    ctx=context();
    const pending=store.read(subject);
    ctx=context({sheetId:'other-selected-file'});
    finish(response(sheetsFixtureRows(subject)));
    await expect(pending).rejects.toMatchObject(code('session'));
  });

  it('does not reuse an unauthorized bearer context and strips provider details',async()=>{
    let ctx=context();
    const transport=fetchMock(()=>new Response('provider-sensitive-details',{status:401}));
    const store=makeGoogleSheetsStore({getContext:()=>ctx,fetch:transport});
    await expect(store.read(subject)).rejects.toMatchObject(code('session'));
    await expect(store.read(subject)).rejects.toMatchObject(code('session'));
    expect(transport).toHaveBeenCalledTimes(1);
    ctx=context();
    await expect(store.read(subject)).rejects.toMatchObject(code('session'));
    expect(transport).toHaveBeenCalledTimes(2);
  });

  it('uses append-only RAW creation, versioned edit and tombstone and dedupes identical retries',async()=>{
    const ctx=context();
    const ledger: unknown[] = sheetsFixtureRows(subject);
    const posts:unknown[][]=[];
    const transport=fetchMock((url,req)=>{
      if(req?.method!=='POST')return response(ledger);
      const target=new URL(String(url));
      expect(decodeURIComponent(target.pathname)).toMatch(/'Eluniva_v1'!A:I:append$/);
      expect(target.searchParams.get('valueInputOption')).toBe('RAW');
      expect(target.searchParams.get('insertDataOption')).toBe('INSERT_ROWS');
      const [appended]=JSON.parse(String(req.body)).values;
      posts.push(appended);ledger.push(appended);
      return new Response('{}');
    });
    const store=makeGoogleSheetsStore({getContext:()=>ctx,fetch:transport,writeEnabled:true});
    await expect(store.save(subject,'meals',meal)).rejects.toMatchObject(code('conflict'));
    await store.read(subject);
    const categorized = {...meal,mealSlot:'snack' as const};
    await store.save(subject,'meals',categorized);
    await store.save(subject,'meals',categorized);
    const edited = {...categorized,portion:'Small'};
    await store.save(subject,'meals',edited);
    expect((await store.exportSnapshot(subject)).records.meals).toEqual([edited]);
    await store.remove(subject,'meals',meal.id);
    expect(posts.map(p=>[p[5],p[6]])).toEqual([[0,'save'],[1,'save'],[2,'delete']]);
    expect(new Set(posts.map(p=>p[1])).size).toBe(3);
    expect((await store.read(subject)).meals).toEqual([]);
  });

  it('reconciles a lost response by readback and does not append an externally changed baseline',async()=>{
    const ctx=context();
    const ledger: unknown[] = sheetsFixtureRows(subject);
    const transport=fetchMock((_url,req)=>{
      if(req?.method!=='POST')return response(ledger);
      ledger.push(JSON.parse(String(req.body)).values[0]);
      return new Response('synthetic lost reply',{status:503});
    });
    const store=makeGoogleSheetsStore({getContext:()=>ctx,fetch:transport,writeEnabled:true});
    await store.read(subject);
    await store.save(subject,'meals',meal);
    ledger.push(row('external-op',1,{...meal,portion:'Other client'}));
    await expect(store.save(subject,'meals',{...meal,portion:'Stale client'})).rejects.toMatchObject(code('conflict'));
    expect(transport.mock.calls.filter(call=>call[1]?.method==='POST')).toHaveLength(1);
  });

  it('surfaces a same-base concurrent append conflict, with no last-write-wins behavior',async()=>{
    const ctx=context();
    const ledger: unknown[] = sheetsFixtureRows(subject);
    const transport=fetchMock((_url,req)=>{
      if(req?.method!=='POST')return response(ledger);
      ledger.push(row('concurrent-op',0,{...meal,portion:'Concurrent'}), JSON.parse(String(req.body)).values[0]);
      return new Response('{}');
    });
    const store=makeGoogleSheetsStore({getContext:()=>ctx,fetch:transport,writeEnabled:true});
    await store.read(subject);
    await expect(store.save(subject,'meals',meal)).rejects.toMatchObject(code('conflict'));
    await expect(store.read(subject)).rejects.toMatchObject(code('conflict'));
  });
});

describe('versioned Google Sheets programme activation',()=>{
  const startDate='2026-12-14';
  const activation={id:'active-programme',programmeId:'studio-foundations',version:1,startDate};
  const programme=(op='programme-create',base=0,payload:unknown=activation,action='save')=>
    [1,op,subject,'programme',activation.id,base,action,time,JSON.stringify(payload)];
  it('projects the activation after existing days and rejects malformed or mutable events',()=>{
    const cells=sheetsFixtureRows(subject);
    const first=programme();
    const saved=decodeSheets([...cells,first,first],subject).snapshot;
    expect(saved.days).toHaveLength(21);
    expect(saved.days[7]).toMatchObject({date:startDate,workout:'Lower body strength'});
    expect(saved.days[8]).toMatchObject({date:'2026-12-15',workout:null});
    expect(saved.programme).toEqual({programmeId:'studio-foundations',version:1,startDate});
    expect(()=>decodeSheets([...cells,first,programme('replace',1,{...activation,startDate:'2026-12-21'})],subject)).toThrow(expect.objectContaining(code('conflict')));
    expect(()=>decodeSheets([...cells,first,programme('tombstone',1,null,'delete')],subject)).toThrow(expect.objectContaining(code('conflict')));
    expect(()=>decodeSheets([...cells,programme('bad',0,{...activation,version:99})],subject)).toThrow(expect.objectContaining(code('schema')));
  });
  it('only appends once, recovers a lost response, and reads the same activation after a fresh session',async()=>{
    const ctx=context(), ledger:unknown[]=sheetsFixtureRows(subject);
    const transport=fetchMock((_url,req)=>{
      if(req?.method!=='POST') return response(ledger);
      ledger.push(JSON.parse(String(req.body)).values[0]);
      return new Response('synthetic lost reply',{status:503});
    });
    const original=makeGoogleSheetsStore({getContext:()=>ctx,fetch:transport,writeEnabled:true});
    await original.read(subject);
    const first=await original.activateProgramme(subject);
    const again=await original.activateProgramme(subject);
    const fresh=makeGoogleSheetsStore({getContext:()=>contextValue,fetch:transport});
    const contextValue=context({accessToken:'fresh-synthetic-token'});
    expect(first).toEqual(again);
    expect(await fresh.read(subject)).toEqual(first);
    await expect(fresh.activateProgramme(subject)).rejects.toMatchObject(code('read-only'));
    expect(transport.mock.calls.filter(call=>call[1]?.method==='POST')).toHaveLength(1);
  });
  it('refuses overlapping historical activity before any write, even if the activity was deleted',async()=>{
    const ctx=context(), ledger:unknown[]=sheetsFixtureRows(subject);
    ledger.push([1,'past-workout',subject,'workouts','prior-workout',0,'save',time,
      JSON.stringify({id:'prior-workout',date:startDate,name:'Prior example',outcome:'completed',loadKg:null})],
      [1,'delete-workout',subject,'workouts','prior-workout',1,'delete',time,'null']);
    const transport=fetchMock(()=>response(ledger));
    const store=makeGoogleSheetsStore({getContext:()=>ctx,fetch:transport,writeEnabled:true});
    await store.read(subject);
    await expect(store.activateProgramme(subject)).rejects.toMatchObject(code('conflict'));
    expect(transport.mock.calls.every(call=>call[1]?.method!=='POST')).toBe(true);
  });
});
