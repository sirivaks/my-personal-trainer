import assert from 'node:assert/strict'
import { createServer } from 'vite'
const vite = await createServer({ configFile: false, optimizeDeps:{noDiscovery:true,include:[]}, server: { middlewareMode:true, ws:false }, appType: 'custom' })
try {
  const { makeLocal } = await vite.ssrLoadModule('/src/data/repository.ts')
  const { DEMO_DATE, total } = await vite.ssrLoadModule('/src/domain/models.ts')
  const map = new Map()
  const storage = { getItem: k => map.get(k) ?? null, setItem:(k,v) => map.set(k,v), removeItem:k => map.delete(k) }
  let api=makeLocal(storage)
  assert.equal(await api.account(),null)
  await assert.rejects(api.read('rowan'),/Session changed/)
  await api.signIn('rowan','')
  const meal={id:'meal-a',date:DEMO_DATE,name:'Synthetic meal',portion:'1 bowl',calories:0,protein:null,carbs:null,fat:null,fibre:null}
  await api.save('rowan','meals',meal)
  await api.save('rowan','meals',{...meal,portion:'1.5 bowls'})
  await api.save('rowan','steps',{id:'steps-a',date:DEMO_DATE,steps:3217})
  await api.save('rowan','workouts',{id:'move-a',date:DEMO_DATE,name:'Synthetic move',outcome:'completed',loadKg:null})
  api=makeLocal(storage)
  assert.equal((await api.account()).id,'rowan')
  assert.deepEqual((await api.read('rowan')).meals,[{...meal,portion:'1.5 bowls'}])
  assert.equal((await api.read('rowan')).steps[0].steps,3217)
  assert.equal((await api.read('rowan')).workouts[0].loadKg,null)
  assert.deepEqual(total([meal.calories,meal.protein]),{value:0,known:1,all:2})
  await api.signOut()
  try { await api.read('rowan'); assert.fail('pre-signin read not rejected') } catch(e) { assert.match(e.message,/Session changed/) }
  await api.signIn('jules','')
  assert.deepEqual((await api.read('jules')).meals,[])
  assert.deepEqual((await api.read('jules')).steps,[])
  assert.deepEqual((await api.read('jules')).workouts,[])
  await assert.rejects(api.read('rowan'),/Session changed/)
  await assert.rejects(api.save('rowan','meals',meal),/Session changed/)
  await assert.rejects(api.remove('rowan','meals',meal.id),/Session changed/)
  await api.save('jules','workouts',{id:'move-b',date:DEMO_DATE,name:'Synthetic stop',outcome:'stopped',loadKg:null})
  assert.equal((await makeLocal(storage).read('jules')).workouts[0].outcome,'stopped')
  await api.signOut()
  await api.signIn('rowan','')
  assert.equal((await api.read('rowan')).workouts[0].outcome,'completed')
  await api.remove('rowan','meals',meal.id)
  assert.deepEqual((await makeLocal(storage).read('rowan')).meals,[])
  console.log('PASS actual synthetic repository with two identities, durable edit/reload, typed unknown vs zero and anonymous/stale access rejection. In-memory Storage harness; not browser or RLS.')
} finally {
  await vite.close()
}
