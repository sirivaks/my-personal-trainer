import { afterEach, describe, expect, it, vi } from 'vitest'
import { localImportedProgrammeKey, readImportedProgramme } from './importedProgrammeLocal'
import { makeLocal } from './repository'

const session={kind:'session',templateId:'fixture-routine'}
const source=JSON.stringify({
  schemaVersion:1,id:'tide-training-fiction',revision:3,name:'Tide training (fictional)',sessionDurationCapMinutes:30,
  templates:[{id:'fixture-routine',name:'Fictional exercise',steps:[{id:'easy-move',name:'Easy move',phase:'training',durationMinutes:10}]}],
  weeks:[{days:[session,{kind:'rest'},{kind:'recovery'},session,{kind:'recreation'},{kind:'rest'},{kind:'rest'}]}],
})
const date='2027-01-19'
const account='rowan'
const memory=()=>{
  const m=new Map<string,string>()
  return {
    getItem:(k:string)=>m.get(k)??null,
    setItem:(k:string,v:string)=>void m.set(k,v),
    removeItem:(k:string)=>void m.delete(k),
  }
}
function useLock(){
  let prior=Promise.resolve()
  const request=vi.fn((_:string,work:()=>unknown)=>{
    const next=prior.then(work)
    prior=next.then(()=>undefined,()=>undefined)
    return next
  })
  vi.stubGlobal('navigator',{locks:{request}})
  vi.stubGlobal('sessionStorage',memory())
  return request
}
afterEach(()=>vi.unstubAllGlobals())

describe('synthetic-local imported programme activation',()=>{
  it('persists one account-bound immutable record, makes concurrent identical requests idempotent and projects the authored dates', async()=>{
    const lock=useLock(), storage=memory(), repo=makeLocal(storage)
    await repo.signIn(account,'')
    const [first,again]=await Promise.all([repo.activateImportedProgramme!(account,source,date),repo.activateImportedProgramme!(account,source,date)])
    expect(first).toEqual(again)
    const key=localImportedProgrammeKey(account), saved=storage.getItem(key)
    expect(first.days.find(item=>item.date===date)?.workout).toBe('Fictional exercise')
    expect(first.days.find(item=>item.date==='2027-01-20')?.workout).toBeNull()
    expect(first.days.some(item=>item.date==='2027-01-25')).toBe(true)
    expect(lock).toHaveBeenCalledTimes(2)
    expect(readImportedProgramme(saved!,account).programme.revision).toBe(3)
    expect(()=>readImportedProgramme(saved!,'jules')).toThrow()
    await expect(repo.activateImportedProgramme!(account,source,'2027-02-01')).rejects.toThrow(/already active/)
    expect(storage.getItem(key)).toBe(saved)
    await repo.signOut()
    await repo.signIn('jules','')
    await expect(repo.activateImportedProgramme!(account,source,date)).rejects.toThrow(/Session changed/)
    expect((await repo.read('jules')).importedProgramme).toBeUndefined()
    await repo.signOut()
    await repo.signIn(account,'')
    expect((await repo.read(account)).importedProgramme).toEqual(first.importedProgramme)
  })
  it('rejects plan, workout, safety and unfinished draft conflicts without modifying the source journal',async()=>{
    useLock()
    const storage=memory(), repo=makeLocal(storage)
    await repo.signIn(account,'')
    const key=localImportedProgrammeKey(account)
    await expect(repo.activateImportedProgramme!(account,source,'2026-12-07')).rejects.toThrow(/already have plans or records/)
    await repo.save(account,'workouts',{id:'existing-row',date,name:'Preserved actual',outcome:'completed',loadKg:10})
    await expect(repo.activateImportedProgramme!(account,source,date)).rejects.toThrow(/already have plans or records/)
    storage.setItem('eluniva:synthetic:safety:v1:'+account,JSON.stringify(['2027-02-01']))
    await expect(repo.activateImportedProgramme!(account,source,'2027-02-01')).rejects.toThrow(/already have plans or records/)
    storage.setItem('eluniva:synthetic:workout-draft:v1:'+account,JSON.stringify({anchor:{date:'2027-03-01'}}))
    await expect(repo.activateImportedProgramme!(account,source,'2027-03-01')).rejects.toThrow(/already have plans or records/)
    expect(storage.getItem(key)).toBeNull()
    expect((await repo.read(account)).workouts).toEqual([{id:'existing-row',date,name:'Preserved actual',outcome:'completed',loadKg:10}])
  })
  it('fails closed if lock is missing, storage discards writes, or a malformed prior activation exists',async()=>{
    vi.stubGlobal('navigator',{})
    vi.stubGlobal('sessionStorage',memory())
    const storage=memory(),repo=makeLocal(storage),key=localImportedProgrammeKey(account)
    await repo.signIn(account,'')
    await expect(repo.activateImportedProgramme!(account,source,date)).rejects.toThrow(/lock/)
    expect(storage.getItem(key)).toBeNull()
    useLock()
    const noWrite={...storage,setItem:(k:string,v:string)=>{if(k!==key)storage.setItem(k,v)}}
    await expect(makeLocal(noWrite).activateImportedProgramme!(account,source,date)).rejects.toThrow(/could not be verified/)
    storage.setItem(key,'{"schemaVersion":1}')
    await expect(repo.activateImportedProgramme!(account,source,date)).rejects.toThrow(/could not be verified/)
    expect(storage.getItem(key)).toBe('{"schemaVersion":1}')
    expect((await repo.read(account)).days).toHaveLength(7)
  })
  it('blocks a regular custom workout from replacing any authored day',async()=>{
    useLock()
    const storage=memory(),repo=makeLocal(storage)
    await repo.signIn(account,'')
    await repo.activateImportedProgramme!(account,source,date)
    for (const target of [date,'2027-01-20']) {
      await expect(repo.save(account,'scheduled',{id:'new-schedule',templateId:'local-template',name:'Another plan',exercises:['Easy walk'],date:target})).rejects.toThrow(/eligible/)
    }
    expect((await repo.read(account)).scheduled).toEqual([])
  })
})
