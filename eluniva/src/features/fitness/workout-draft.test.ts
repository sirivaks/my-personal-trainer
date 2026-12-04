import { describe, expect, it } from 'vitest'
import { readWorkoutDraft, storeWorkoutDraft, type SavedWorkoutDraft } from './workout-draft'

const key = 'synthetic-draft'
const id = '8c7cf3ec-dfa2-4a9d-a6d5-8e2ed9f314c7'
const fixture=():SavedWorkoutDraft=>({
  version:1,
  anchor:{id,date:'2026-12-07',name:'Lower body strength',guided:true,movements:[{id:'chair-squat',name:'Chair squat',target:'2 sets',cue:'Use a stable chair.'}]},
  session:{rest:false,load:'0',step:0,phase:'main',states:{'chair-squat':'done'},actuals:{'chair-squat':{name:'Chair squat',sets:'2',reps:'',loadKg:'0'}}},
  submission:{id,date:'2026-12-07',name:'Lower body strength',outcome:'stopped',loadKg:0,exercises:[{name:'Chair squat',sets:2,reps:null,loadKg:0}]},
})
function memory(){
  const boxes = new Map<string,string>()
  return {getItem:(k:string)=>boxes.get(k)??null,setItem:(k:string,v:string)=>{boxes.set(k,v)},removeItem:(k:string)=>{boxes.delete(k)}}
}

describe('browser workout recovery',()=>{
  it('retains zero, original date, optional actuals and exact unsaved stop',()=>{
    const storage=memory()
    const value=fixture()
    expect(storeWorkoutDraft(storage,key,value)).toBe(true)
    expect(readWorkoutDraft(storage,key)).toEqual(value)
    expect(storeWorkoutDraft(storage,key,null)).toBe(true)
    expect(readWorkoutDraft(storage,key)).toBeNull()
  })
  it('does not accept mismatched date, changed stable ID or unrecognised movement keys',()=>{
    const storage=memory()
    const value=fixture()
    const wrongDate={...value,submission:{...value.submission!,date:'2026-12-08'}}
    const wrongId={...value,submission:{...value.submission!,id:'ee65b39b-50b2-4bf3-9deb-ae11a7a47fcf'}}
    const unknownMovement={...value,session:{...value.session,states:{'different-exercise':'done' as const}}}
    for(const invalid of [wrongDate,wrongId,unknownMovement]){
      storage.setItem(key,JSON.stringify(invalid))
      expect(readWorkoutDraft(storage,key)).toBeNull()
    }
  })
})
