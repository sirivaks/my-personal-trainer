import { ownerOnly, safeId, syntheticWorkbookBinding, workbookBindingState, REHEARSAL_WORKBOOK_TITLE } from './googleAuth';
import { SheetsError, validSheetsSubject } from './sheetsCodec';
import { PLAN_ID, withinSheetsPayload, type PlanKind, type PlanRows } from './sheetsPlanRehearsal';
import { parseProgrammeImport, projectProgrammeImport } from '../domain/programmeImport';
import { validateMealRotationPlan, type MealRotationPlan } from './localMealRotation';

// Detached preflight: not imported by either browser repository, no default
// transport, OAuth configuration, file creation, grant persistence or writes.
export const LIVE_SYNTHETIC_PLAN_ENV = 'live-synthetic-plans';
export const LIVE_SYNTHETIC_PLAN_TITLE = 'Eluniva Live Synthetic Plan QA';
export const LIVE_SYNTHETIC_PLAN_TAB = 'Eluniva_Plan_Check_v1';
// Header + at most one row per plan kind; request one extra row to detect excess.
export const LIVE_SYNTHETIC_PLAN_RANGE = LIVE_SYNTHETIC_PLAN_TAB + '!A1:G4';
export const LIVE_SYNTHETIC_PLAN_HEADER = ['schema_version', 'environment', 'subject', 'workbook', 'kind', 'entity_id', 'payload'] as const;

export type LiveSyntheticPlanScope = Readonly<{ subject: string; sheetId: string }>;
export type LiveSyntheticPlanSession = LiveSyntheticPlanScope & Readonly<{ expiresAt: number; signal: AbortSignal }>;
export type LiveSyntheticPlanSnapshot = Readonly<{
  importedProgramme?: PlanRows['importedProgramme']['plan'];
  nutritionPlan?: MealRotationPlan;
}>;
type PlanTransport = Readonly<{
  /** Authenticated Drive file metadata for this exact ID, including current permissions and appProperties. */
  verifyMetadata: (session: LiveSyntheticPlanSession) => Promise<unknown>;
  /** Authenticated Sheets GET of this exact fixed range, requesting FORMULA and ROWS. Never POST. */
  readRange: (session: LiveSyntheticPlanSession, range: typeof LIVE_SYNTHETIC_PLAN_RANGE) => Promise<unknown>;
}>;

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const schema = (): never => { throw new SheetsError('schema'); };
const access = (): never => { throw new SheetsError('access'); };
const liveId = (value: unknown): value is string => safeId(value) && !value.startsWith('fixture-');
const validScope = ({ subject, sheetId }: LiveSyntheticPlanScope) => liveId(subject) && validSheetsSubject(subject) && liveId(sheetId);

export async function liveSyntheticPlanBinding(scope: LiveSyntheticPlanScope) {
  if (!validScope(scope)) return access();
  // The existing helper supplies canonical subject hashing only. The separately
  // reserved environment marker below is mandatory before any Sheets request.
  const [{ elunivaSubject }, workbookDigest] = await Promise.all([
    syntheticWorkbookBinding(scope.subject, REHEARSAL_WORKBOOK_TITLE),
    crypto.subtle.digest('SHA-256',new TextEncoder().encode(scope.sheetId)),
  ]);
  const elunivaPlanWorkbook=Array.from(new Uint8Array(workbookDigest),byte=>byte.toString(16).padStart(2,'0')).join('');
  return { elunivaEnvironment: LIVE_SYNTHETIC_PLAN_ENV, elunivaSchema: '1', elunivaSubject, elunivaPlanWorkbook } as const;
}

function exact(obj: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!isObject(obj) || Object.keys(obj).length !== keys.length || !keys.every(key => Object.hasOwn(obj,key))) return schema();
  return obj;
}

function validatePayload(kind: PlanKind, raw: string) {
  if (!withinSheetsPayload(raw) || !raw.startsWith('{')) return schema();
  try {
    // Only canonical compact JSON is accepted for this new format. The raw
    // round-trip check rejects duplicate keys/names instead of last-wins reads.
    const value: unknown = JSON.parse(raw);
    if (JSON.stringify(value) !== raw) return schema();
    if (kind==='nutritionPlan') return validateMealRotationPlan(value);
    const { startDate, programme } = exact(value,['startDate','programme']);
    if (typeof startDate !== 'string') return schema();
    const parsed = parseProgrammeImport(JSON.stringify(programme));
    projectProgrammeImport(parsed,startDate);
    return { startDate,programme:parsed };
  } catch { return schema(); }
}

function decodeRange(response: unknown, scope: LiveSyntheticPlanScope): LiveSyntheticPlanSnapshot {
  if (!isObject(response) || response.majorDimension !== 'ROWS' ||
    (response.range !== LIVE_SYNTHETIC_PLAN_RANGE && response.range !== LIVE_SYNTHETIC_PLAN_RANGE.replace(LIVE_SYNTHETIC_PLAN_TAB,"'" + LIVE_SYNTHETIC_PLAN_TAB + "'")) ||
    !Array.isArray(response.values) || response.values.length<1 || response.values.length>3) return schema();
  const [header,...rows] = response.values;
  if (!Array.isArray(header) || header.length!==LIVE_SYNTHETIC_PLAN_HEADER.length ||
    LIVE_SYNTHETIC_PLAN_HEADER.some((value,i)=>header[i]!==value)) return schema();
  const selected: { importedProgramme?: PlanRows['importedProgramme']['plan']; nutritionPlan?: MealRotationPlan } = {};
  for (const row of rows) {
    if (!Array.isArray(row) || row.length!==LIVE_SYNTHETIC_PLAN_HEADER.length) return schema();
    const cells:readonly unknown[]=row;
    const [version, environment, subject, workbook, kind, id, payload] = cells;
    if (version!==1 && version!=='1') return schema();
    if (environment!==LIVE_SYNTHETIC_PLAN_ENV || subject!==scope.subject || workbook!==scope.sheetId) return schema();
    if ((kind!=='importedProgramme' && kind!=='nutritionPlan') || id!==PLAN_ID[kind] ||
        typeof payload!=='string' || Object.hasOwn(selected,kind)) return schema();
    if (kind==='importedProgramme') selected.importedProgramme=validatePayload(kind,payload) as PlanRows['importedProgramme']['plan'];
    else selected.nutritionPlan=validatePayload(kind,payload) as MealRotationPlan;
  }
  return selected;
}

export function makeLiveSyntheticPlanPreflight(getSession: () => LiveSyntheticPlanSession | null, transport: PlanTransport) {
  return async function read(scope: LiveSyntheticPlanScope): Promise<LiveSyntheticPlanSnapshot> {
    const admitted=getSession();
    if (!admitted || !validScope(scope) || admitted.subject!==scope.subject || admitted.sheetId!==scope.sheetId) {
      throw new SheetsError('session');
    }
    // Send only a detached projection into the transport. There are no token
    // parameters, and callers cannot change the approved workbook mid-read.
    const session=Object.freeze({subject:admitted.subject,sheetId:admitted.sheetId,expiresAt:admitted.expiresAt,signal:admitted.signal});
    const assertActive=()=>{
      if (getSession()!==admitted || admitted.subject!==session.subject || admitted.sheetId!==session.sheetId ||
          admitted.signal!==session.signal || admitted.expiresAt!==session.expiresAt ||
          !Number.isFinite(session.expiresAt) || Date.now()>=session.expiresAt || session.signal.aborted) {
        throw new SheetsError('session');
      }
    };
    const request=async<T>(fn:()=>Promise<T>):Promise<T>=>{
      assertActive();
      try {
        const result=await fn();
        assertActive();
        return result;
      } catch {
        assertActive();
        // Do not expose raw transport errors or untrusted payloads.
        throw new SheetsError('unavailable');
      }
    };
    assertActive();
    const expected=await liveSyntheticPlanBinding(session);
    const verify=async()=>{
      const file=await request(()=>transport.verifyMetadata(session));
      if (!isObject(file) || file.shared!==false || !ownerOnly(file,session.sheetId,LIVE_SYNTHETIC_PLAN_TITLE) ||
          !isObject(file.appProperties) || workbookBindingState(file.appProperties,expected)!=='bound' ||
          file.appProperties.elunivaPlanWorkbook!==expected.elunivaPlanWorkbook) return access();
    };
    await verify();
    const rows=await request(()=>transport.readRange(session,LIVE_SYNTHETIC_PLAN_RANGE));
    const snapshot=decodeRange(rows,session);
    // Never release fetched data after an in-flight sharing/account change.
    // Google metadata and Sheets reads are not transactional.
    await verify();
    assertActive();
    return snapshot;
  };
}
