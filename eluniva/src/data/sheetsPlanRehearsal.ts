import { parseProgrammeImport, projectProgrammeImport, type ProgrammeImport } from '../domain/programmeImport';
import { validateMealRotationPlan, type MealRotationPlan } from './localMealRotation';

export const SHEETS_PAYLOAD_MAX = 20_000;
export const REHEARSAL_TOKEN = 'fictional-plan-token';
const fixture = (value: unknown): value is string => typeof value === 'string' && /^fixture-[a-z0-9-]{1,64}$/.test(value);
export type PlanScope = Readonly<{ subject: string; sheetId: string }>;
export const isPlanScope = (scope: PlanScope) => fixture(scope.subject) && fixture(scope.sheetId);

export const PLAN_ID = { importedProgramme: 'imported-programme', nutritionPlan: 'nutrition-plan' } as const;
export type PlanKind = keyof typeof PLAN_ID;
type Envelope<K extends PlanKind,P> = Readonly<{
  id: typeof PLAN_ID[K]; version: 1; environment: 'synthetic-sheets-rehearsal';
  owner: string; workbook: string; plan: P;
}>;
export type ImportedPlan = Envelope<'importedProgramme', Readonly<{ startDate: string; programme: ProgrammeImport }>>;
export type RotationPlan = Envelope<'nutritionPlan', MealRotationPlan>;
export type PlanRows = { importedProgramme: ImportedPlan; nutritionPlan: RotationPlan };
export const isPlanKind = (k: unknown): k is PlanKind => k === 'importedProgramme' || k === 'nutritionPlan';

const bad = (): never => { throw new Error('Synthetic plan could not be verified for this workbook.'); };
function exact(raw: unknown, keys: readonly string[]): Record<string,unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) ||
      Object.keys(raw).length !== keys.length || keys.some(key => !Object.hasOwn(raw,key))) return bad();
  return raw as Record<string,unknown>;
}
export const withinSheetsPayload = (value: string): boolean => (
  value.length <= SHEETS_PAYLOAD_MAX && new TextEncoder().encode(value).length <= SHEETS_PAYLOAD_MAX
);
export function planEnvelope<K extends PlanKind>(kind: K, scope: PlanScope, raw: unknown): PlanRows[K] {
  if (!isPlanScope(scope)) return bad();
  const value = exact(raw,['id','version','environment','owner','workbook','plan']);
  if (value.id !== PLAN_ID[kind] || value.version !== 1 || value.environment !== 'synthetic-sheets-rehearsal' ||
      value.owner !== scope.subject || value.workbook !== scope.sheetId) return bad();
  const metadata = { version: 1, environment: 'synthetic-sheets-rehearsal', owner: scope.subject, workbook: scope.sheetId } as const;
  let canonical: ImportedPlan | RotationPlan;
  if (kind === 'importedProgramme') {
    const details = exact(value.plan,['startDate','programme']);
    if (typeof details.startDate !== 'string') return bad();
    const programme = parseProgrammeImport(JSON.stringify(details.programme));
    projectProgrammeImport(programme,details.startDate);
    canonical = { id: PLAN_ID.importedProgramme, ...metadata, plan: { startDate: details.startDate, programme } };
  } else canonical = { id: PLAN_ID.nutritionPlan, ...metadata, plan: validateMealRotationPlan(value.plan) };
  if (!withinSheetsPayload(JSON.stringify(canonical))) return bad();
  return canonical as PlanRows[K];
}
