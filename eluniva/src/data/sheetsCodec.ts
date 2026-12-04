import { projectProgrammeImport } from '../domain/programmeImport';
import { isPlanKind, planEnvelope, withinSheetsPayload, type PlanRows, type PlanScope } from './sheetsPlanRehearsal';
import { WORKOUT_ACTUAL_MAX } from '../domain/workoutActuals';
import { normalizeNutrientDetails, NUTRIENT_LIMITS } from '../domain/nutrition';
import { MEAL_SLOTS, type MealSlot, type Snapshot } from '../domain/models';

import { datedProgramme, readProgrammeActivation, withProgrammeDays, type ProgrammeActivation } from '../domain/programmes';

export const SHEETS_PROGRAMME_ID = 'active-programme';
type ProgrammeRow = ProgrammeActivation & { id: typeof SHEETS_PROGRAMME_ID };
export type SheetsSnapshot = Snapshot & { programme?: ProgrammeActivation; rehearsalPlans?: Partial<PlanRows> };
type RowsByKind = { [K in keyof Snapshot]: Snapshot[K][number] } & { programme: ProgrammeRow } & PlanRows;

export const SHEETS_TAB = 'Eluniva_v1';
export const SHEETS_HEADER = ['schema_version', 'operation_id', 'subject', 'kind', 'entity_id', 'base_version', 'action', 'timestamp', 'payload'] as const;
export const SHEETS_MAX_EVENTS = 5000;
export const SHEETS_VERSION = 1;
export type SheetsKind = keyof RowsByKind;
export type SheetsMutationKind = Exclude<SheetsKind, 'days' | 'programme' | keyof PlanRows>;
export type SheetsRow = RowsByKind[SheetsKind];
type Event = { op: string; kind: SheetsKind; id: string; base: number; action: 'save' | 'delete'; payload: SheetsRow | null };
type Entry = { revision: number; row: SheetsRow | null; op: string };

export class SheetsError extends Error {
  constructor(readonly code: 'session' | 'access' | 'unavailable' | 'schema' | 'conflict' | 'read-only' | 'uncertain') {
    super({
      session: 'Google Sheets session changed or expired. Reconnect before continuing.',
      access: 'Google Sheets access was not granted for the selected file.',
      unavailable: 'Google Sheets is unavailable. Try again later.',
      schema: 'The selected file is not a compatible Eluniva journal.',
      conflict: 'The journal changed or contains conflicting revisions. No changes were confirmed.',
      'read-only': 'Google Sheets writes are not enabled.',
      uncertain: 'The save could not be confirmed. Refresh the journal before retrying.',
    }[code]);
    this.name = 'SheetsError';
  }
}
const invalid = (): never => { throw new SheetsError('schema'); };
const conflict = (): never => { throw new SheetsError('conflict'); };
const allKinds: SheetsKind[] = ['days', 'workouts', 'meals', 'steps', 'custom', 'scheduled', 'programme', 'importedProgramme', 'nutritionPlan'];
const isKind = (v: unknown): v is SheetsKind => typeof v === 'string' && allKinds.some(k => k === v);
const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown, max = 120): string => typeof v === 'string' && v.length <= max && !!v.trim() && !Array.from(v).some(c=>c.charCodeAt(0)<32) ? v : invalid();
const maybeText = (v: unknown): string | null => v === null ? null : text(v);
const stableId = (v: unknown): string => typeof v === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(v) ? v : invalid();
export const validSheetsSubject = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(v);
export function sheetsDate(v: unknown): string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return invalid();
  const d = new Date(v + 'T00:00:00.000Z');
  return Number.isFinite(+d) && d.toISOString().slice(0,10) === v ? v : invalid();
}
const stamp = (v: unknown): string => {
  if (typeof v !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v)) return invalid();
  const d = new Date(v);
  return Number.isFinite(+d) && d.toISOString() === v ? v : invalid();
};
const bounded = (v: unknown, max: number, integral = false): number =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max && (!integral || Number.isInteger(v)) ? v : invalid();
const maybeAmount = (v: unknown, max: number, integral = false): number | null => v === null ? null : bounded(v, max, integral);
const list = <T>(v: unknown, parse: (x: unknown) => T, min = 0): T[] => Array.isArray(v) && v.length >= min && v.length <= 50 ? v.map(parse) : invalid();
const outcome = (v: unknown): Snapshot['workouts'][number]['outcome'] => {
  if (v === 'completed' || v === 'modified' || v === 'skipped' || v === 'stopped' || v === 'recovery_chosen') return v;
  return invalid();
};
const mealSlot = (v: unknown): MealSlot => MEAL_SLOTS.find(slot => slot === v) ?? invalid();
const exercise = (v: unknown) => {
  if (!isRecord(v)) return invalid();
  return { name: text(v.name), sets: maybeAmount(v.sets,WORKOUT_ACTUAL_MAX.sets,true), reps: maybeAmount(v.reps,WORKOUT_ACTUAL_MAX.reps,true), loadKg: maybeAmount(v.loadKg,WORKOUT_ACTUAL_MAX.loadKg) };
};
export function cleanSheetsRow<K extends SheetsKind>(kind: K, raw: unknown,scope?:PlanScope): RowsByKind[K] {
  if (!isRecord(raw)) return invalid();
  const id = kind === 'days' ? '' : stableId(raw.id);
  let row: SheetsRow;
  switch (kind) {
    case 'importedProgramme':
    case 'nutritionPlan': {
      if (!scope) return invalid();
      try { row = planEnvelope(kind,scope,raw); } catch { return invalid(); }
      break;
    }
    case 'programme': {
      if (id !== SHEETS_PROGRAMME_ID) return invalid();
      try { row = { id, ...readProgrammeActivation(raw) }; } catch { return invalid(); }
      break;
    }
    case 'days': row = { date:sheetsDate(raw.date), workout:maybeText(raw.workout), meal:maybeText(raw.meal) }; break;
    case 'workouts': row = { id, date:sheetsDate(raw.date), name:text(raw.name), outcome:outcome(raw.outcome), loadKg:maybeAmount(raw.loadKg,WORKOUT_ACTUAL_MAX.loadKg), exercises:list(raw.exercises ?? [], exercise) }; break;
    case 'meals': {
      const values = { calories:maybeAmount(raw.calories,NUTRIENT_LIMITS.calories), protein:maybeAmount(raw.protein,NUTRIENT_LIMITS.protein), carbs:maybeAmount(raw.carbs,NUTRIENT_LIMITS.carbs), fat:maybeAmount(raw.fat,NUTRIENT_LIMITS.fat), fibre:maybeAmount(raw.fibre,NUTRIENT_LIMITS.fibre) };
      const nutrients = normalizeNutrientDetails(raw.nutrientDetails, values);
      if (!nutrients.ok) return invalid();
      row = { id, date:sheetsDate(raw.date), name:text(raw.name), portion:maybeText(raw.portion), ...values,
        ...(raw.mealSlot === undefined ? {} : {mealSlot:mealSlot(raw.mealSlot)}),
        ...(nutrients.details ? {nutrientDetails:nutrients.details} : {}) };
      break;
    }
    case 'steps': row = { id, date:sheetsDate(raw.date), steps:bounded(raw.steps,100000,true) }; break;
    case 'custom': row = { id, name:text(raw.name), exercises:list(raw.exercises,v => text(v),1) }; break;
    case 'scheduled': row = { id, date:sheetsDate(raw.date), templateId:stableId(raw.templateId), name:text(raw.name), exercises:list(raw.exercises,v => text(v),1) }; break;
  }
  return row as RowsByKind[K];
}
export const entryKey = (kind: SheetsKind, id: string): string => kind + ':' + id;
export const sameSheetsRow = (a: unknown,b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
export const sheetsEntityId = (id: unknown): string => stableId(id);

function parseEvent(values: unknown, subject: string, scope?:PlanScope): Event {
  if (!Array.isArray(values) || values.length < 8 || values.length > SHEETS_HEADER.length) return invalid();
  const [version, op, owner, kind, key, rawBase, action, time, payload] = values;
  if (version !== SHEETS_VERSION && version !== String(SHEETS_VERSION)) return invalid();
  if (owner !== subject || !isKind(kind) || (action !== 'save' && action !== 'delete')) return invalid();
  const base = typeof rawBase === 'string' && /^(0|[1-9]\d{0,4})$/.test(rawBase) ? Number(rawBase) : rawBase;
  if (typeof base !== 'number' || !Number.isSafeInteger(base) || base < 0 || base >= SHEETS_MAX_EVENTS) return invalid();
  stamp(time);
  const id = kind === 'days' ? sheetsDate(key) : stableId(key);
  if (isPlanKind(kind) && (!scope || scope.subject !== subject || action !== 'save')) return invalid();
  if (action === 'delete') {
    if (payload !== undefined && payload !== '' && payload !== 'null') return invalid();
    return { op:stableId(op),kind,id,base,action,payload:null };
  }
  if (typeof payload !== 'string' || (isPlanKind(kind) ? !withinSheetsPayload(payload) : payload.length > 20000) || !payload.startsWith('{')) return invalid();
  let json: unknown;
  try { json = JSON.parse(payload); } catch { return invalid(); }
  const row = cleanSheetsRow(kind,json,scope);
  if (('id' in row ? row.id : row.date) !== id) return invalid();
  return { op:stableId(op),kind,id,base,action,payload:row };
}

const initial = (): Snapshot => ({ days:[], workouts:[], meals:[], steps:[], custom:[], scheduled:[] });
function collect(entries: Map<string, Entry>): SheetsSnapshot {
  const snapshot: SheetsSnapshot = initial();
  for (const [key, {row}] of entries) {
    const kind = key.slice(0,key.indexOf(':'));
    if (!row) continue;
    if (kind === 'programme') snapshot.programme = readProgrammeActivation(row);
    else if (kind === 'importedProgramme') (snapshot.rehearsalPlans ??= {}).importedProgramme = row as PlanRows['importedProgramme'];
    else if (kind === 'nutritionPlan') (snapshot.rehearsalPlans ??= {}).nutritionPlan = row as PlanRows['nutritionPlan'];
    else (snapshot[kind as keyof Snapshot] as SheetsRow[]).push(row);
  }
  snapshot.days = withProgrammeDays(snapshot.days,snapshot.programme);
  for (const rows of [snapshot.days,snapshot.workouts,snapshot.meals,snapshot.steps,snapshot.scheduled]) rows.sort((a,b) => a.date.localeCompare(b.date));
  return snapshot;
}

export function decodeSheets(values: unknown, subject: string, scope?:PlanScope) {
  if (!Array.isArray(values) || !validSheetsSubject(subject) || values.length < 1 || values.length > SHEETS_MAX_EVENTS + 1) return invalid();
  if (!Array.isArray(values[0]) || values[0].length !== SHEETS_HEADER.length || SHEETS_HEADER.some((h,i)=>values[0][i] !== h)) return invalid();
  const events = new Map<string, Event>(), entries = new Map<string, Entry>();
  const stoppedDates = new Set<string>();
  const recordedWorkoutDates = new Set<string>();
  let activationDates: Set<string> | undefined;
  for (const physical of values.slice(1)) {
    const event = parseEvent(physical, subject, scope);
    const duplicate = events.get(event.op);
    if (duplicate) {
      if (!sameSheetsRow(event,duplicate)) return conflict();
      continue;
    }
    const key = entryKey(event.kind,event.id);
    const prior = entries.get(key);
    if (event.base !== (prior?.revision ?? 0) || (event.action === 'delete' && !prior?.row)) return conflict();
    if (prior?.row && event.payload && 'date' in prior.row && 'date' in event.payload && prior.row.date !== event.payload.date) return conflict();
    if (event.kind==='importedProgramme') {
      if (activationDates || !event.payload || prior) return conflict();
      const {programme,startDate} = (event.payload as PlanRows['importedProgramme']).plan;
      activationDates = new Set(projectProgrammeImport(programme,startDate).map(day=>day.date));
      if ([...activationDates].some(date=>recordedWorkoutDates.has(date) || entries.get(entryKey('days',date))?.row)) return conflict();
    }
    if (event.kind==='programme') {
      if (!event.payload || prior || activationDates) return conflict();
      activationDates = new Set(datedProgramme(event.payload as ProgrammeRow).map(day=>day.date));
      if ([...activationDates].some(date=>recordedWorkoutDates.has(date))) return conflict();
      for (const [existing,entry] of entries) if (existing.startsWith('days:') && entry.row &&
          activationDates.has((entry.row as Snapshot['days'][number]).date)) return conflict();
    }
    if (event.kind==='days' && activationDates?.has(event.id)) return conflict();
    if (event.kind==='workouts') {
      const old = prior?.row as Snapshot['workouts'][number] | null | undefined;
      const next = event.payload as Snapshot['workouts'][number] | null;
      if (old?.outcome==='stopped') return conflict();
      if (next) recordedWorkoutDates.add(next.date);
      if (next?.outcome==='stopped') stoppedDates.add(next.date);
      else if (next && stoppedDates.has(next.date)) return conflict();
    }
    if (event.kind==='scheduled' && event.payload) recordedWorkoutDates.add((event.payload as Snapshot['scheduled'][number]).date);
    events.set(event.op,event);
    entries.set(key,{ revision:event.base+1,row:event.payload,op:event.op });
  }
  const snapshot = collect(entries);
  for (const rows of [snapshot.steps,snapshot.scheduled]) if (new Set(rows.map(r=>r.date)).size !== rows.length) return conflict();
  return {snapshot,entries,events};
}
