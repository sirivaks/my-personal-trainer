import { describe, expect, it } from 'vitest';
import { ROTATION_WEEKDAYS, type MealRotation, type RotationDay, type RotationWeekday } from '../domain/mealRotation';
import {
  deleteRotationRecipe, localMealRotationKey, putRotationRecipe, readLocalMealRotation,
  validateMealRotationPlan, writeLocalMealRotation, type MealRotationPlan,
} from './localMealRotation';

const rotation: MealRotation = {
  recipes: [{ id: 'mint', name: 'Mint bowl', method: 'Mix fictional ingredients.' }, { id: 'lime', name: 'Lime soup', method: 'Stir.' }],
  menus: [{ id: 'garden', name: 'Garden menu', meals: { lunch: 'mint' } }],
  week: Object.fromEntries(ROTATION_WEEKDAYS.map((day, i) => [
    day, i === 0 ? { kind: 'menu', menuId: 'garden' } : { kind: 'flexible' }
  ])) as Record<RotationWeekday, RotationDay>,
};
const plan: MealRotationPlan = { rotation, swaps: [{ date: '2026-12-14', slot: 'lunch', recipeId: 'lime' }] };
function fixture() {
  const map = new Map<string, string>([['eluniva:synthetic:active:v1', 'rowan']]);
  const storage = { getItem: (key: string) => map.get(key) ?? null, setItem: (key: string, value: string) => { map.set(key, value); } };
  const locks = { request: async (key: string, callback: LockGrantedCallback<unknown>) => callback({ name: key, mode: 'exclusive' }) } as Pick<LockManager, 'request'>;
  return { map, storage, locks };
}
describe('fictional meal planning persistence', () => {
  it('keeps separate demo accounts, verifies readback and rejects a stale tab', async () => {
    const { map, storage, locks } = fixture();
    const empty = readLocalMealRotation(storage, 'rowan');
    const first = await writeLocalMealRotation(storage, locks, 'rowan', empty, plan);
    expect(first.plan).toEqual(plan);
    expect(readLocalMealRotation(storage, 'rowan')).toEqual(first);
    expect(() => readLocalMealRotation(storage, 'jules')).toThrow(/session changed/);
    map.set('eluniva:synthetic:active:v1','jules');
    expect(readLocalMealRotation(storage, 'jules')).toEqual({ raw: null, plan: null });
    map.set('eluniva:synthetic:active:v1','rowan');
    expect(() => localMealRotationKey('real-user')).toThrow();
    const update = await writeLocalMealRotation(storage, locks, 'rowan', first, { rotation, swaps: [] });
    await expect(writeLocalMealRotation(storage, locks, 'rowan', first, plan)).rejects.toThrow(/changed in another tab/);
    expect(readLocalMealRotation(storage, 'rowan')).toEqual(update);
  });
  it('can create and edit a recipe but will not remove menu or swap references', () => {
    const added = putRotationRecipe(plan, { id: 'teal', name: 'Teal platter', method: 'Mix.' });
    const edited = putRotationRecipe(added, { id: 'teal', name: 'Teal plate', method: 'Stir.' });
    expect(edited.rotation.recipes).toHaveLength(3);
    expect(edited.rotation.recipes.find(recipe => recipe.id === 'teal')?.name).toBe('Teal plate');
    expect(deleteRotationRecipe(edited, 'teal')).toEqual(plan);
    for (const id of ['mint', 'lime']) expect(() => deleteRotationRecipe(plan, id)).toThrow(/Remove this recipe/);
  });
  it('rejects corruption, unknown references, duplicate slots and oversized collections', async () => {
    const { map, storage, locks } = fixture();
    expect(() => validateMealRotationPlan({ ...plan, swaps: [...plan.swaps, ...plan.swaps] })).toThrow();
    expect(() => validateMealRotationPlan({ ...plan, swaps: [{ ...plan.swaps[0], recipeId: 'not-in-library' }] })).toThrow();
    expect(() => validateMealRotationPlan({ ...plan, rotation: { ...rotation, recipes: Array.from({ length: 17 }, (_, i) => ({ id: 'test-' + i, name: 'Test', method: 'Mix' })) } })).toThrow();
    await expect(writeLocalMealRotation(storage, undefined, 'rowan', { raw: null, plan: null }, plan)).rejects.toThrow(/cannot safely save/);
    expect(map.has(localMealRotationKey('rowan'))).toBe(false);
    map.set(localMealRotationKey('rowan'), JSON.stringify({ version: 1, owner: 'jules', plan }));
    expect(() => readLocalMealRotation(storage, 'rowan')).toThrow();
    await expect(writeLocalMealRotation(storage, locks, 'rowan', { raw: null, plan: null }, plan)).rejects.toThrow();
  });
  it('rejects a queued write after the active session switches', async () => {
    const { storage, map } = fixture();
    const queued = { request: async (key: string, callback: LockGrantedCallback<unknown>) => {
      map.set('eluniva:synthetic:active:v1','jules');
      return callback({ name: key, mode: 'exclusive' });
    } } as Pick<LockManager, 'request'>;
    await expect(writeLocalMealRotation(storage, queued, 'rowan', { raw: null, plan: null }, plan)).rejects.toThrow(/session changed/);
    expect(map.has(localMealRotationKey('rowan'))).toBe(false);
  });
  it('does not report success when the browser drops the write', async () => {
    const { storage, locks } = fixture();
    const fake = { getItem: storage.getItem, setItem: () => undefined };
    await expect(writeLocalMealRotation(fake, locks, 'rowan', { raw: null, plan: null }, plan)).rejects.toThrow(/could not be verified/);
  });
});

describe('authored nutrition targets', () => {
  it('round-trips only explicit amounts and their source, preserving legacy payloads without targets', async () => {
    const { storage, locks } = fixture();
    const proposal:MealRotationPlan={...plan,targets:{calories:1875,protein:93.25,fibre:0,source:'Fictional QA plan'}};
    const saved=await writeLocalMealRotation(storage,locks,'rowan',{raw:null,plan:null},proposal);
    expect(saved.plan).toStrictEqual(proposal);
    expect(readLocalMealRotation(storage,'rowan').plan).toStrictEqual(proposal);
    expect(putRotationRecipe(proposal,{id:'new',name:'Recipe',method:'Stir.'}).targets).toEqual(proposal.targets);
    expect(validateMealRotationPlan(plan)).not.toHaveProperty('targets');
  });
  it('rejects missing evidence, extraneous fields, coercion, nonfinite numbers, and misleading precision', () => {
    for (const targets of [
      {source:'Fixture'}, {protein:4}, {calories:'1875',source:'Fixture'}, {fibre:1000,source:'Fixture'},
      {carbs:-1,source:'Fixture'}, {fat:Infinity,source:'Fixture'}, {protein:1.231,source:'Fixture'},
      {protein:4,source:'Fixture\nentry'}, {protein:4,source:'Fixture',salt:1},
    ]) expect(()=>validateMealRotationPlan({...plan,targets})).toThrow();
  });
});

describe('optional sourced estimates for planned recipes', () => {
  it('preserves explicit zero and amounts without filling unavailable nutrition', async () => {
    const { storage, locks } = fixture();
    const first = rotation.recipes[0];
    const proposal = putRotationRecipe(plan, { ...first, portion: '1 fictional bowl',
      nutrition: { calories: 0, protein: 12.25, source: 'Fictional recipe fixture' } });
    const saved = await writeLocalMealRotation(storage, locks, 'rowan', { raw: null, plan: null }, proposal);
    expect(readLocalMealRotation(storage, 'rowan').plan).toEqual(saved.plan);
    expect(saved.plan?.rotation.recipes[0].nutrition).toEqual({ calories: 0, protein: 12.25, source: 'Fictional recipe fixture' });
    expect(saved.plan?.rotation.recipes[1]).not.toHaveProperty('nutrition');
    expect(validateMealRotationPlan(plan)).toEqual(plan);
  });
  it('rejects an unsupported, unbounded or unsourced value', () => {
    const first = rotation.recipes[0];
    for (const nutrition of [{ protein: 3 }, { calories: -1, source: 'Fixture' }, { fat: NaN, source: 'Fixture' },
      { source: 'Fixture' }, { fibre: '2', source: 'Fixture' }, { calories: 2, sodium: 0, source: 'Fixture' }]) {
      expect(() => validateMealRotationPlan({ ...plan, rotation: { ...rotation, recipes: [{ ...first, nutrition }, rotation.recipes[1]] } })).toThrow();
    }
  });
});
