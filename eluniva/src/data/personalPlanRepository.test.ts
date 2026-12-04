import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {webcrypto} from 'node:crypto';
import {openPersonalPlanRepository} from './personalPlanRepository';

const mock=vi.hoisted(()=>({authorize:vi.fn(),picker:vi.fn(),contents:vi.fn()}));
vi.mock('./googleAuth',async original=>({...(await original<typeof import('./googleAuth')>()),authorizeGoogle:mock.authorize,preloadGoogle:vi.fn()}));
vi.mock('./macGooglePicker',()=>({pickMacPlanFile:mock.picker}));
vi.mock('./personalPlanSources',()=>({makePersonalPlanSources:()=>({contents:mock.contents})}));
const a='owner_subject_1234',b='other_subject_1234',owner='owner@example.test',other='other@example.test';
const client='0123456789-abcdefghijklmnopqrst.apps.googleusercontent.com',pickerKey='AIza012345678901234567890123456789';
const fitnessId='private_doctype_123',nutritionId='private_sheetid_123',date='2026-12-07';
const token='not-a-live-access-token';
const payload=(v='1')=>({fitness:{name:'Example Workout',days:[{weekday:'Monday',label:'Training day'}]},nutrition:{days:{Monday:{menuId:'a'}},menus:[{id:'a',recipes:[]}]},versions:{fitness:v,nutrition:'1'}});
function authAs(id=a,email=owner){mock.authorize.mockImplementation(async (_client:string,controller:AbortController)=>({account:{id,name:''},controller,verifiedEmail:email,accessToken:token,expiresAt:Date.now()+3600000}));}
let records:Map<string,string>;
beforeEach(()=>{
 vi.useFakeTimers();vi.clearAllMocks();records=new Map();authAs();mock.contents.mockResolvedValue(payload());
 mock.picker.mockImplementation(async (kind:string)=>kind==='fitness'?fitnessId:nutritionId);
 vi.stubGlobal('window',{setTimeout,clearTimeout,addEventListener:vi.fn(),removeEventListener:vi.fn()});
 vi.stubGlobal('location',{origin:'http://localhost:5173'});vi.stubGlobal('isSecureContext',true);
 vi.stubGlobal('navigator',{locks:{request:async(_key:string,_options:unknown,fn:()=>Promise<unknown>)=>fn()}});
 vi.stubGlobal('crypto',webcrypto);vi.stubGlobal('localStorage',{getItem:(key:string)=>records.get(key)??null,setItem:(key:string,value:string)=>records.set(key,value)});
});
afterEach(()=>{vi.unstubAllGlobals();vi.useRealTimers();});
const open=(enabled:boolean)=>openPersonalPlanRepository(client,pickerKey,owner,enabled);
async function choose(repo:ReturnType<typeof open>){
 const link=repo.personalPlanLink!;
 await link.pick(a,'fitness');await link.pick(a,'nutrition');await link.preview(a,date);return link;
}
describe('account-bound private plan links',()=>{
 it('blocks Picker, reads and activation before clearance and rejects other accounts',async()=>{
  const repo=open(false);await repo.authorizeSheets();
  expect((await repo.read(a)).nativeLinkedPlans).toBeUndefined();
  await expect(repo.personalPlanLink!.pick(a,'fitness')).rejects.toThrow(/not cleared/);
  await expect(repo.personalPlanLink!.confirm(a)).rejects.toThrow(/not cleared/);
  expect(mock.picker).not.toHaveBeenCalled();expect(mock.contents).not.toHaveBeenCalled();expect(records.size).toBe(0);
  authAs(b,other);await expect(repo.authorizeSheets()).rejects.toThrow(/approved Google account/);
  expect(await repo.account()).toBeNull();
 });
 it('rechecks at confirmation, stores only links, and clears the display after a source change',async()=>{
  const repo=open(true);await repo.authorizeSheets();const link=await choose(repo);
  expect(records.size).toBe(0);mock.contents.mockResolvedValue(payload('2'));
  await expect(link.confirm(a)).rejects.toThrow(/changed/);expect(records.size).toBe(0);
  await link.preview(a,date);expect((await link.confirm(a)).nativeLinkedPlans).toBeDefined();
  const [key,value]=[...records][0];expect(key).toMatch(/private-plan-links:v1:[0-9a-f]{64}$/);expect(key).not.toContain(a);
  expect(JSON.parse(value)).toEqual({schema:1,ids:{fitness:fitnessId,nutrition:nutritionId},startDate:date,versions:{fitness:'2',nutrition:'1'}});
  expect(value).not.toContain(token);expect(value).not.toContain('Workout');
  await repo.signOut();const reopened=open(true);await reopened.authorizeSheets();
  expect((await reopened.read(a)).nativeLinkedPlans).toBeDefined();
  mock.contents.mockResolvedValue(payload('3'));
  expect((await reopened.read(a)).nativeLinkedPlans).toBeUndefined();
  expect(reopened.personalPlanLink!.status(a)).toMatchObject({kind:'unavailable',reason:'files-changed'});
  expect([...records.values()]).toEqual([value]);
 });
 it('cancels unactivated selection and does not store either file',async()=>{
  const repo=open(true);await repo.authorizeSheets();const link=await choose(repo);
  link.cancel(a);await expect(link.confirm(a)).rejects.toThrow(/Review both/);
  expect(records.size).toBe(0);
 });
});
