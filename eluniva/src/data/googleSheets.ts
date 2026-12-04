import { projectProgrammeImport } from '../domain/programmeImport';
import { isPlanKind, isPlanScope, PLAN_ID, REHEARSAL_TOKEN, type PlanKind, type PlanRows } from './sheetsPlanRehearsal';
import { datedProgramme, syntheticActivation } from '../domain/programmes';
import { demoDays, type Snapshot } from '../domain/models';
import {
  cleanSheetsRow, decodeSheets, entryKey, sameSheetsRow, sheetsEntityId,
  SheetsError, SHEETS_HEADER, SHEETS_MAX_EVENTS, SHEETS_TAB, SHEETS_VERSION,
  validSheetsSubject, SHEETS_PROGRAMME_ID, type SheetsMutationKind, type SheetsRow, type SheetsSnapshot,
} from './sheetsCodec';

export { SHEETS_HEADER, SHEETS_TAB, SheetsError } from './sheetsCodec';

export interface SheetsContext {
  /** Short-lived drive.file token, held only in memory by the owner of this context. */
  readonly accessToken: string;
  readonly subject: string;
  /** ID returned by the current app-created/verified selection flow, not human input. */
  readonly sheetId: string;
  /** Milliseconds since epoch. The owner must abort this context when account or selection changes. */
  readonly expiresAt: number;
  readonly signal: AbortSignal;
}
type Options = {
  getContext: () => SheetsContext | null;
  fetch?: typeof fetch;
  /** Off by default; only for separately approved synthetic experiments. */
  writeEnabled?: boolean;
  /** Fixture-only transport lives at a reserved invalid host. Not an OAuth capability. */
  planRehearsalFetch?: typeof fetch;
};
type Decoded = ReturnType<typeof decodeSheets>;
type TrackedLedger = { context: SheetsContext; ledger: Decoded };
type ExportedSnapshot = { schemaVersion: 1; exportedAt: string; records: SheetsSnapshot };
const MAX_BYTES = 2_000_000;
const title = "'" + SHEETS_TAB + "'";

export interface GoogleSheetsStore {
  readonly writeEnabled: boolean;
  read(subject: string): Promise<SheetsSnapshot>;
  activateProgramme(subject: string): Promise<SheetsSnapshot>;
  save<K extends SheetsMutationKind>(subject: string,kind: K,row: Snapshot[K][number]): Promise<void>;
  remove(subject: string,kind: SheetsMutationKind,id: string): Promise<void>;
  saveRehearsalPlan<K extends PlanKind>(subject: string,kind: K,envelope: PlanRows[K]): Promise<void>;
  exportSnapshot(subject: string): Promise<ExportedSnapshot>;
}

/** These optional rows are entirely synthetic. No active-sheet content is read by this helper. */
export function sheetsFixtureRows(subject: string): (string | number)[][] {
  if (!validSheetsSubject(subject)) throw new SheetsError('session');
  return [
    [...SHEETS_HEADER],
    ...demoDays('rowan').map(day => [
      SHEETS_VERSION,'fixture-day-'+day.date,subject,'days',day.date,0,'save','2026-12-03T00:00:00.000Z',JSON.stringify(day),
    ]),
  ];
}

function snapshotCopy(snapshot: SheetsSnapshot): SheetsSnapshot {
  return structuredClone(snapshot);
}
async function operationId(content: string) {
  if (!globalThis.crypto?.subtle) throw new SheetsError('read-only');
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(content)));
  return 'sha256-'+Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');
}

export function makeGoogleSheetsStore(options: Options): GoogleSheetsStore {
  const transport = options.planRehearsalFetch ?? options.fetch ?? globalThis.fetch.bind(globalThis);
  const writeEnabled = options.writeEnabled === true;
  let tracked: TrackedLedger | null = null;
  let pending: Promise<unknown> = Promise.resolve();

  function assertActive(context: SheetsContext): void {
    if (options.getContext() !== context || context.signal.aborted || Date.now() >= context.expiresAt) {
      if (tracked?.context === context) tracked = null;
      throw new SheetsError('session');
    }
  }
  function current(subject: string): SheetsContext {
    const context = options.getContext();
    if (tracked && context !== tracked.context) tracked = null;
    if (!context || context.subject !== subject || !validSheetsSubject(subject) ||
        !context.accessToken || Array.from(context.accessToken).some(c=>c.charCodeAt(0)<=32) ||
        !/^[A-Za-z0-9_-]{1,128}$/.test(context.sheetId) || !Number.isFinite(context.expiresAt)) throw new SheetsError('session');
    assertActive(context);
    if (options.planRehearsalFetch && (!isPlanScope(context) || context.accessToken !== REHEARSAL_TOKEN))
      throw new SheetsError('session');
    return context;
  }

  function clearTracked(context: SheetsContext): void {
    if (tracked?.context === context) tracked = null;
  }

  async function request(context: SheetsContext,method: 'GET' | 'POST',body?: unknown): Promise<Response> {
    assertActive(context);
    const range = method === 'GET' ? title+'!A1:I'+(SHEETS_MAX_EVENTS+2) : title+'!A:I';
    const url = (options.planRehearsalFetch ? 'https://eluniva-fixtures.invalid' : 'https://sheets.googleapis.com') + '/v4/spreadsheets/'+encodeURIComponent(context.sheetId)+'/values/'+encodeURIComponent(range)
      +(method === 'GET' ? '?valueRenderOption=FORMULA' : ':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS&includeValuesInResponse=false');
    let response: Response;
    try {
      response = await transport(url, {
        method, redirect:'error', credentials:'omit', cache:'no-store', signal:AbortSignal.any([context.signal,AbortSignal.timeout(15000)]),
        headers:{ ...(options.planRehearsalFetch ? {} : {Authorization:'Bearer '+context.accessToken}), ...(method==='POST'?{'Content-Type':'application/json'}:{}) },
        ...(body === undefined ? {} : {body:JSON.stringify(body)}),
      });
    } catch {
      assertActive(context);
      throw new SheetsError(method==='POST'?'uncertain':'unavailable');
    }
    assertActive(context);
    if (response.status === 401) {
      clearTracked(context);
      // An invalid bearer token stays denied through this adapter until the owner replaces the context.
      invalidContexts.add(context);
      throw new SheetsError('session');
    }
    if (response.status === 403 || response.status === 404) { clearTracked(context); throw new SheetsError('access'); }
    if (!response.ok) throw new SheetsError(method==='POST'&&response.status>=500 ? 'uncertain' : 'unavailable');
    return response;
  }

  const invalidContexts = new WeakSet<SheetsContext>();

  async function fetchLedger(context: SheetsContext): Promise<Decoded> {
    try {
      if (invalidContexts.has(context)) throw new SheetsError('session');
      const response = await request(context,'GET');
      if (Number(response.headers.get('Content-Length')) > MAX_BYTES) throw new SheetsError('schema');
      const body = await response.text();
      assertActive(context);
      if (body.length > MAX_BYTES || new TextEncoder().encode(body).byteLength > MAX_BYTES) throw new SheetsError('schema');
      let json: { values?: unknown };
      try { json = JSON.parse(body); } catch { throw new SheetsError('schema'); }
      if (!json || typeof json !== 'object') throw new SheetsError('schema');
      return decodeSheets(json.values,context.subject,options.planRehearsalFetch ? context : undefined);
    } catch (error) {
      clearTracked(context);
      if (error instanceof SheetsError) throw error;
      assertActive(context);
      throw new SheetsError('unavailable');
    }
  }

  function ledgerUnchanged(first: Decoded,last: Decoded): boolean {
    if (first.events.size !== last.events.size) return false;
    for (const [id,event] of first.events) if (!sameSheetsRow(event,last.events.get(id))) return false;
    return true;
  }

  async function read(subject: string): Promise<SheetsSnapshot> {
    const context = current(subject);
    const ledger = await fetchLedger(context);
    assertActive(context);
    tracked = {context,ledger};
    return snapshotCopy(ledger.snapshot);
  }

  function assertChange(kind: SheetsMutationKind | 'programme' | PlanKind,row: SheetsRow | null,old: SheetsRow | null | undefined,ledger: Decoded): void {
    const {snapshot}=ledger;
    if (kind==='importedProgramme') {
      if (old || !row || snapshot.programme || snapshot.rehearsalPlans?.importedProgramme) throw new SheetsError('conflict');
      const {programme,startDate} = (row as PlanRows['importedProgramme']).plan;
      const occupied = new Set(snapshot.days.map(day=>day.date));
      for (const event of ledger.events.values()) {
        if ((event.kind==='workouts'||event.kind==='scheduled') && event.payload && 'date' in event.payload) occupied.add(event.payload.date);
      }
      if (projectProgrammeImport(programme,startDate).some(day=>occupied.has(day.date))) throw new SheetsError('conflict');
    }
    if (kind==='programme') {
      if (old || !row || snapshot.programme || snapshot.rehearsalPlans?.importedProgramme) throw new SheetsError('conflict');
      const dates = new Set(snapshot.days.map(day=>day.date));
      for (const event of ledger.events.values()) {
        if ((event.kind==='workouts'||event.kind==='scheduled') && event.payload && 'date' in event.payload) dates.add(event.payload.date);
      }
      if (datedProgramme(syntheticActivation).some(day=>dates.has(day.date))) throw new SheetsError('conflict');
    }
    if (old && row && 'date' in old && 'date' in row && old.date !== row.date) throw new SheetsError('conflict');
    if (kind==='workouts') {
      const before = old as Snapshot['workouts'][number] | null | undefined;
      const after = row as Snapshot['workouts'][number] | null;
      if (before?.outcome === 'stopped') throw new SheetsError('conflict');
      if (after && after.outcome!=='stopped' && snapshot.workouts.some(w=>w.date===after.date&&w.outcome==='stopped')) throw new SheetsError('conflict');
    }
    if (kind==='steps' && row) {
      const after = row as Snapshot['steps'][number];
      if (snapshot.steps.some(s=>s.date===after.date&&s.id!==after.id)) throw new SheetsError('conflict');
    }
    if (kind==='scheduled') {
      if (old || !row) throw new SheetsError('conflict');
      const after = row as Snapshot['scheduled'][number];
      const template = snapshot.custom.find(w=>w.id===after.templateId);
      if (!template || template.name!==after.name || !sameSheetsRow(template.exercises,after.exercises) ||
          !snapshot.days.some(d=>d.date===after.date) || snapshot.workouts.some(w=>w.date===after.date) ||
          snapshot.scheduled.some(w=>w.date===after.date)) throw new SheetsError('conflict');
    }
  }

  async function mutate(context: SheetsContext,kind: SheetsMutationKind | 'programme' | PlanKind,id: string,row: SheetsRow | null): Promise<void> {
    assertActive(context);
    if (invalidContexts.has(context)) throw new SheetsError('session');
    const baseline = tracked?.context === context ? tracked.ledger : null;
    if (!baseline) throw new SheetsError('conflict');
    const latest = await fetchLedger(context);
    const key = entryKey(kind,id);
    const prior = latest.entries.get(key);
    if (!ledgerUnchanged(baseline,latest)) { clearTracked(context); throw new SheetsError('conflict'); }
    if (sameSheetsRow(prior?.row ?? null,row)) { tracked = {context,ledger:latest}; return; }
    // A stale recovered draft must not recreate a record expressly deleted
    // under this ID. Recovery into a different workbook is a separate decision.
    if (prior?.row === null && row !== null) throw new SheetsError('conflict');
    assertChange(kind,row,prior?.row,latest);
    if (latest.events.size >= SHEETS_MAX_EVENTS) throw new SheetsError('schema');
    const base = prior?.revision ?? 0;
    const action = row === null ? 'delete' : 'save';
    const op = await operationId(JSON.stringify([context.subject,kind,id,base,action,row]));
    assertActive(context);
    const cells = [SHEETS_VERSION,op,context.subject,kind,id,base,action,new Date().toISOString(),JSON.stringify(row)];
    let writeUncertain = false;
    try {
      await request(context,'POST',{majorDimension:'ROWS',values:[cells]});
    } catch (error) {
      clearTracked(context);
      if (!(error instanceof SheetsError) || error.code !== 'uncertain') throw error;
      writeUncertain = true;
    }
    let after: Decoded;
    try {
      after = await fetchLedger(context);
    } catch (error) {
      if (error instanceof SheetsError && (error.code === 'conflict' || error.code === 'session')) throw error;
      throw new SheetsError('uncertain');
    }
    assertActive(context);
    if (!after.events.has(op) || after.entries.get(key)?.op !== op) {
      clearTracked(context);
      if (writeUncertain || !after.events.has(op)) throw new SheetsError('uncertain');
      throw new SheetsError('conflict');
    }
    tracked = {context,ledger:after};
  }

  function enqueue(subject: string,kind: SheetsMutationKind | 'programme' | PlanKind,id: string,row: SheetsRow | null): Promise<void> {
    if (!writeEnabled) return Promise.reject(new SheetsError('read-only'));
    const context = current(subject);
    const job = pending.then(()=>mutate(context,kind,id,row));
    pending = job.catch(()=>undefined);
    return job;
  }

  return {
    writeEnabled,
    read,
    activateProgramme:async subject => {
      if (!writeEnabled) throw new SheetsError('read-only');
      const row = cleanSheetsRow('programme',{ id:SHEETS_PROGRAMME_ID,...syntheticActivation });
      await enqueue(subject,'programme',row.id,row);
      const context = current(subject);
      // The mutation already validated the readback. Return that result without
      // an extra request that could turn a confirmed save into spurious failure.
      if (tracked?.context !== context) throw new SheetsError('session');
      return snapshotCopy(tracked.ledger.snapshot);
    },
    saveRehearsalPlan:async(subject,kind,envelope) => {
      if (!writeEnabled || !options.planRehearsalFetch) throw new SheetsError('read-only');
      if (!isPlanKind(kind)) throw new SheetsError('schema');
      const scope = current(subject);
      const row = cleanSheetsRow(kind,envelope,scope);
      await enqueue(subject,kind,PLAN_ID[kind],row);
    },
    exportSnapshot:async subject => ({schemaVersion:1, exportedAt:new Date().toISOString(), records:snapshotCopy((await fetchLedger(current(subject))).snapshot)}),
    save:async (subject,kind,row) => {
      if (!writeEnabled || isPlanKind(kind)) throw new SheetsError('read-only');
      const clean = cleanSheetsRow(kind,row);
      await enqueue(subject,kind,clean.id,clean);
    },
    remove:async (subject,kind,id) => {
      if (!writeEnabled || isPlanKind(kind)) throw new SheetsError('read-only');
      await enqueue(subject,kind,sheetsEntityId(id),null);
    },
  };
}
