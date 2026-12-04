import { datedProgramme } from '../domain/programmes';
import {
  cleanSheetsRow, decodeSheets, SHEETS_HEADER, SHEETS_MAX_EVENTS, SHEETS_PROGRAMME_ID,
  SHEETS_VERSION, type SheetsKind, type SheetsSnapshot,
} from './sheetsCodec';

const kinds = ['days', 'workouts', 'meals', 'steps', 'custom', 'scheduled'] as const;
const REHEARSAL_SUBJECT = 'eluniva-recovery-fixture';
const MAX_BYTES = 2_000_000;
const isObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const reject = (): never => { throw new Error('Not a compatible Eluniva synthetic snapshot. No records were changed.'); };

function parseExport(raw: string): { exportedAt: string; snapshot: SheetsSnapshot } {
  if (typeof raw !== 'string' || raw.length > MAX_BYTES || new TextEncoder().encode(raw).length > MAX_BYTES) reject();
  let data: unknown;
  try { data = JSON.parse(raw); } catch { return reject(); }
  if (!isObject(data) || data.schemaVersion !== 1 || typeof data.exportedAt !== 'string' || !isObject(data.records)) return reject();
  const { exportedAt, records } = data;
  const stamp = new Date(exportedAt);
  if (!Number.isFinite(+stamp) || stamp.toISOString() !== exportedAt) return reject();
  const allowedKeys = new Set<string>([...kinds, 'programme']);
  if (Object.keys(records).some(key => !allowedKeys.has(key))) return reject();
  let count = records.programme === undefined ? 0 : 1;
  function parseKind<K extends typeof kinds[number]>(kind: K) {
    const rows = records[kind];
    if (!Array.isArray(rows)) return reject();
    count += rows.length;
    if (count > SHEETS_MAX_EVENTS) return reject();
    const seen = new Set<string>();
    return rows.map((row: unknown) => {
      const clean = cleanSheetsRow(kind, row);
      const id = 'id' in clean ? String(clean.id) : 'date' in clean ? String(clean.date) : reject();
      if (seen.has(id)) return reject();
      seen.add(id);
      return clean;
    });
  }
  const snapshot: SheetsSnapshot = {
    days: parseKind('days'), workouts: parseKind('workouts'), meals: parseKind('meals'),
    steps: parseKind('steps'), custom: parseKind('custom'), scheduled: parseKind('scheduled'),
  };
  if (records.programme !== undefined) {
    if (!isObject(records.programme)) return reject();
    const { programmeId, version, startDate } = cleanSheetsRow('programme', { ...records.programme, id: SHEETS_PROGRAMME_ID });
    snapshot.programme = { programmeId, version, startDate };
  }
  return { exportedAt, snapshot };
}

function normalizeOrder(snapshot: SheetsSnapshot): SheetsSnapshot {
  return {
    ...snapshot,
    ...Object.fromEntries(kinds.map(kind => [kind, [...snapshot[kind]].sort((a, b) => {
      const key = (row: typeof a) => 'id' in row ? row.id : row.date;
      return key(a).localeCompare(key(b));
    })])),
  };
}

const canonicalSnapshot = (snapshot: SheetsSnapshot) => JSON.stringify(normalizeOrder(snapshot));

function replayIntoEmptyTarget({ exportedAt, snapshot }: ReturnType<typeof parseExport>) {
  const rows: (string | number)[][] = [[...SHEETS_HEADER]];
  const initial = decodeSheets(rows, REHEARSAL_SUBJECT);
  if (initial.events.size !== 0 || initial.entries.size !== 0 || initial.snapshot.programme ||
      kinds.some(kind => initial.snapshot[kind].length !== 0)) return reject();
  const emit = (kind: SheetsKind, id: string, row: unknown) => {
    const payload = JSON.stringify(row);
    if (payload.length > 20_000) return reject();
    rows.push([SHEETS_VERSION, 'recovery-fixture-' + rows.length, REHEARSAL_SUBJECT, kind, id, 0, 'save', exportedAt, payload]);
  };

  const programmeDays = new Map((snapshot.programme ? datedProgramme(snapshot.programme) : []).map(day => [day.date, day]));
  for (const day of snapshot.days) {
    const projected = programmeDays.get(day.date);
    if (projected) {
      // v1 exports include the projected days as well as the activation. Emit the activation
      // rather than materializing those dates as input, or the Sheets codec rejects overlap.
      if (day.workout !== (projected.kind === 'session' ? projected.name : null) || day.meal !== null) return reject();
    } else emit('days', day.date, day);
  }
  if (snapshot.programme) emit('programme', SHEETS_PROGRAMME_ID, { id: SHEETS_PROGRAMME_ID, ...snapshot.programme });
  // A stopped date may have valid earlier activity. Preserve the safety lock by emitting any
  // stop only after the same-date active records, irrespective of backup array order.
  const orderedWorkouts = [...snapshot.workouts].sort((a, b) => a.date.localeCompare(b.date)
    || Number(a.outcome === 'stopped') - Number(b.outcome === 'stopped'));
  for (const row of orderedWorkouts) emit('workouts', row.id, row);
  for (const kind of ['meals', 'steps', 'custom', 'scheduled'] as const) {
    for (const row of snapshot[kind]) emit(kind, row.id, row);
  }
  const restored = decodeSheets(rows, REHEARSAL_SUBJECT).snapshot;
  if (canonicalSnapshot(snapshot) !== canonicalSnapshot(restored)) return reject();
  return restored;
}

/**
 * Starts from a fresh header-only target, re-exports its readback, then restores that
 * re-export into a second independent header-only target. No destination or writer is
 * accepted; the only state is inside this call. No result is returned on failure.
 */
export function verifySyntheticArchiveRoundTrip(raw: string) {
  try {
    const source = parseExport(raw);
    const restored = replayIntoEmptyTarget(source);
    const archive = JSON.stringify({ schemaVersion: 1, exportedAt: source.exportedAt, records: normalizeOrder(restored) });
    const reloaded = parseExport(archive);
    if (reloaded.exportedAt !== source.exportedAt) return reject();
    const readback = replayIntoEmptyTarget(reloaded);
    if (canonicalSnapshot(readback) !== canonicalSnapshot(source.snapshot)) return reject();
    return { archive, exportedAt: source.exportedAt, canonicalMatch: true as const, recovered: restored };
  } catch { return reject(); }
}

/** Verify a known synthetic export without touching any worksheet or account. */
export function rehearseSyntheticSnapshot(raw: string) {
  const { recovered, exportedAt } = verifySyntheticArchiveRoundTrip(raw);
  return {
    schemaVersion: 1 as const,
    exportedAt,
    counts: Object.fromEntries(kinds.map(kind => [kind, recovered[kind].length])),
    activatedProgramme: !!recovered.programme,
    recovered,
  };
}
