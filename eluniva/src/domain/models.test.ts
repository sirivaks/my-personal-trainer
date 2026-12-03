import {describe,expect,it} from 'vitest';
import {addDays,demoDays,total} from './models';
import {makeLocal} from '../data/repository';
describe('local dates and coverage',()=>{
 it('preserves local calendar days across month, year and DST boundaries',()=>{expect(addDays('2026-12-31',1)).toBe('2027-01-01');expect(addDays('2026-03-08',1)).toBe('2026-03-09');expect(demoDays('rowan')).toHaveLength(7);});
 it('does not treat unknown as zero',()=>{expect(total([null,null])).toEqual({value:null,known:0,all:2});expect(total([0,null,12])).toEqual({value:12,known:2,all:3});});
});
describe('synthetic persistence',()=>{
 it('preserves a stable record on retry and hides it across session/account changes',async()=>{
  const s=new Map<string,string>();const storage={getItem:(k:string)=>s.get(k)??null,setItem:(k:string,v:string)=>{s.set(k,v);},removeItem:(k:string)=>{s.delete(k);}};
  const repo=makeLocal(storage);
  await expect(repo.read('rowan')).rejects.toThrow();
  await repo.signIn('rowan','');
  const m={id:'m',date:'2026-12-07',name:'Tea',portion:null,calories:0,protein:null,carbs:null,fat:null,fibre:null};
  await repo.save('rowan','meals',m);
  await repo.save('rowan','meals',m);
  expect((await makeLocal(storage).read('rowan')).meals).toEqual([m]);
  await repo.signOut();
  await repo.signIn('jules','');
  await expect(repo.read('rowan')).rejects.toThrow();
  expect((await repo.read('jules')).meals).toEqual([]);
  await repo.signIn('rowan','');
  await repo.remove('rowan','meals','m');
  expect((await repo.read('rowan')).meals).toEqual([]);
 });
});
