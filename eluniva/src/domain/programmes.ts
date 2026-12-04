import { addDays, DEMO_DATE, type Day } from './models';

type SessionName = 'Lower body strength' | 'Fresh-air walk' | 'Mobility session';
type ProgrammeDay = Readonly<{ kind: 'session'; name: SessionName } | { kind: 'rest' }>;
type ProgrammeVersion = Readonly<{
  id: string;
  version: number;
  name: string;
  days: readonly ProgrammeDay[];
}>;
const strength = { kind: 'session', name: 'Lower body strength' } as const;
const walk = { kind: 'session', name: 'Fresh-air walk' } as const;
const mobility = { kind: 'session', name: 'Mobility session' } as const;
const rest = { kind: 'rest' } as const;

/** A fixed fictional template. Add a new version rather than editing activated versions. */
export const syntheticProgramme: ProgrammeVersion = {
  id: 'studio-foundations',
  version: 1,
  name: 'Studio Foundations',
  days: [strength, rest, walk, rest, mobility, rest, rest, strength, rest, mobility, rest, walk, rest, rest],
};
const versions: readonly ProgrammeVersion[] = [syntheticProgramme];
export type ProgrammeActivation = Readonly<{ programmeId: string; version: number; startDate: string }>;
export type DatedProgrammeDay = ProgrammeDay & Readonly<{
  date: string;
  programmeId: string;
  programmeVersion: number;
  sessionId: string | null;
}>;

function validMonday(date: string) {
  if (!/^20\d\d-\d\d-\d\d$/.test(date)) return false;
  const parsed = new Date(date + 'T12:00:00Z');
  return Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === date && parsed.getUTCDay() === 1;
}
export function readProgrammeActivation(raw: unknown): ProgrammeActivation {
  if (!raw || typeof raw !== 'object') throw new Error('Invalid programme activation');
  const { programmeId, version, startDate } = raw as Record<string, unknown>;
  if (typeof programmeId !== 'string' || typeof version !== 'number' ||
      typeof startDate !== 'string' || !validMonday(startDate) ||
      !versions.some(item => item.id === programmeId && item.version === version)) {
    throw new Error('Invalid programme activation');
  }
  return { programmeId, version, startDate };
}
/** The demo starts after, and therefore never replaces, the original journal week. */
export const syntheticActivation: ProgrammeActivation = {
  programmeId: syntheticProgramme.id,
  version: syntheticProgramme.version,
  startDate: addDays(DEMO_DATE, 7),
};
export function datedProgramme(activation: ProgrammeActivation): DatedProgrammeDay[] {
  const { programmeId, version, startDate } = readProgrammeActivation(activation);
  const template = versions.find(item => item.id === programmeId && item.version === version)!;
  return template.days.map((day, offset) => {
    const date = addDays(startDate, offset);
    const sessionId = day.kind === 'session' ? [programmeId, 'v' + version, startDate, date].join(':') : null;
    return { ...day, date, programmeId, programmeVersion: version, sessionId };
  });
}
/** Workouts with an existing journal day always win; this projection never alters actuals. */
export function withProgrammeDays(base: Day[], activation?: ProgrammeActivation): Day[] {
  if (!activation) return base;
  const existing = new Set(base.map(day => day.date));
  const added = datedProgramme(activation)
    .filter(day => !existing.has(day.date))
    .map(day => ({ date: day.date, workout: day.kind === 'session' ? day.name : null, meal: null }));
  return [...base, ...added].sort((a, b) => a.date.localeCompare(b.date));
}
