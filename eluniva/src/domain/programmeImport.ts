import { WORKOUT_ACTUAL_MAX } from './workoutActuals';

export const MAX_PROGRAMME_IMPORT_BYTES = 96 * 1024;
export const MAX_PROGRAMME_IMPORT_WEEKS = 12;

const phases = ['warmup', 'activation', 'training', 'cardio', 'cooldown', 'stretching'] as const;
export type ProgrammePhase = typeof phases[number];
export type ImportedDayKind = 'session' | 'rest' | 'recovery' | 'recreation';

type Prescription = Readonly<{
  sets?: number;
  reps?: number;
  loadKg?: number | null;
  restSeconds?: number;
}>;
export type ImportedProgrammeStep = Prescription & Readonly<{
  id: string;
  name: string;
  phase: ProgrammePhase;
  durationMinutes: number;
  primaryMuscles?: readonly string[];
  secondaryMuscles?: readonly string[];
  technique?: string;
  alternatives?: readonly string[];
}>;
export type ImportedWorkoutTemplate = Readonly<{
  id: string;
  name: string;
  steps: readonly ImportedProgrammeStep[];
}>;
type ImportOverride = Prescription & Readonly<{ stepId: string }>;
type ImportedProgrammeDay = Readonly<{
  kind: ImportedDayKind;
  templateId?: string;
  overrides?: readonly ImportOverride[];
}>;
export type ProgrammeImport = Readonly<{
  schemaVersion: 1;
  id: string;
  revision: number;
  name: string;
  sessionDurationCapMinutes: number;
  templates: readonly ImportedWorkoutTemplate[];
  weeks: readonly Readonly<{ days: readonly ImportedProgrammeDay[] }>[];
}>;
export type ProjectedProgrammeDay = Readonly<{
  date: string;
  week: number;
  day: number;
  kind: ImportedDayKind;
  programmeId: string;
  revision: number;
  occurrenceId: string;
  template?: ImportedWorkoutTemplate;
}>;

type ObjectData = Record<string, unknown>;
const prescriptionKeys = ['sets', 'reps', 'loadKg', 'restSeconds'] as const;

function invalid(path: string, reason: string): never {
  // Paths are constructed from fixed schema keys and bounded indexes, never
  // from filename, free text, imported identifiers, or exception details.
  throw new Error(`Invalid programme at ${path}: ${reason}.`);
}

function object(value: unknown, path: string, keys: readonly string[]): ObjectData {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return invalid(path, 'expected an object');
  if (Object.keys(value).some(key => !keys.includes(key))) return invalid(path, 'unsupported field');
  return value as ObjectData;
}

function list(value: unknown, path: string, min: number, max: number): unknown[] {
  if (!Array.isArray(value) || value.length < min || value.length > max) {
    return invalid(path, min === max ? `expected ${min} items` : `expected ${min}–${max} items`);
  }
  return value;
}

function integer(value: unknown, path: string, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    return invalid(path, `expected a whole number from ${min} to ${max}`);
  }
  return value;
}

function plain(value: unknown, path: string, max: number): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max ||
      Array.from(value).some(character => {
        const code = character.codePointAt(0)!;
        return (code < 32 && code !== 10 && code !== 13 && code !== 9) ||
          (code >= 127 && code <= 159) || (code >= 8234 && code <= 8238) || (code >= 8294 && code <= 8297);
      })) {
    return invalid(path, 'expected bounded plain text');
  }
  return value.trim();
}

function id(value: unknown, path: string): string {
  if (typeof value !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,39}$/.test(value)) {
    return invalid(path, 'expected a lowercase identifier of up to 40 characters');
  }
  return value;
}

function ensureUnique(ids: readonly string[], path: string): void {
  if (new Set(ids).size < ids.length) invalid(path, 'duplicate identifier');
}

function duration(value: unknown, path: string, cap: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < .01 || value > cap ||
      Math.abs(value * 100 - Math.round(value * 100)) > 1e-8) {
    return invalid(path, `expected a positive duration up to ${cap} minutes, with at most two decimal places`);
  }
  return value;
}

function prescription(value: ObjectData, path: string): Prescription {
  const result: { sets?: number; reps?: number; loadKg?: number | null; restSeconds?: number } = {};
  if (Object.hasOwn(value, 'sets')) result.sets = integer(value.sets, path + '.sets', 1, WORKOUT_ACTUAL_MAX.sets);
  if (Object.hasOwn(value, 'reps')) result.reps = integer(value.reps, path + '.reps', 1, WORKOUT_ACTUAL_MAX.reps);
  if (Object.hasOwn(value, 'restSeconds')) result.restSeconds = integer(value.restSeconds, path + '.restSeconds', 0, 900);
  if (Object.hasOwn(value, 'loadKg')) {
    const load = value.loadKg;
    if (load !== null && (typeof load !== 'number' || !Number.isFinite(load) || load < 0 || load > WORKOUT_ACTUAL_MAX.loadKg)) {
      return invalid(path + '.loadKg', `expected null or a mass from 0 to ${WORKOUT_ACTUAL_MAX.loadKg} kg`);
    }
    result.loadKg = load;
  }
  return result;
}

function textList(value: unknown, path: string, count: number, length: number): string[] {
  return list(value, path, 0, count).map((item, index) => plain(item, `${path}[${index}]`, length));
}

function resolvedSteps(template: ImportedWorkoutTemplate, overrides?: readonly ImportOverride[]): ImportedProgrammeStep[] {
  const byStep = new Map(overrides?.map(({ stepId, ...replacement }) => [stepId, replacement]));
  return template.steps.map(step => ({
    ...step,
    ...(step.primaryMuscles ? { primaryMuscles: [...step.primaryMuscles] } : {}),
    ...(step.secondaryMuscles ? { secondaryMuscles: [...step.secondaryMuscles] } : {}),
    ...(step.alternatives ? { alternatives: [...step.alternatives] } : {}),
    ...byStep.get(step.id),
  }));
}

function validateDuration(steps: readonly ImportedProgrammeStep[], cap: number, path: string) {
  // Each authored phase duration includes its transitions and rest; reject
  // both an over-cap sum and a prescription that cannot fit its own block.
  const whole = steps.reduce((sum, step) => sum + Math.round(step.durationMinutes * 100), 0);
  if (whole > cap * 100) invalid(path, 'session duration exceeds the cap');
  steps.forEach((step, index) => {
    const restCount = Math.max(0, (step.sets ?? 1) - 1);
    if (restCount * (step.restSeconds ?? 0) * 100 > Math.round(step.durationMinutes * 100) * 60) {
      invalid(`${path}.steps[${index}]`, 'prescribed rest exceeds the step duration');
    }
  });
}

function template(raw: unknown, path: string, cap: number): ImportedWorkoutTemplate {
  const o = object(raw, path, ['id', 'name', 'steps']);
  const steps = list(o.steps, path + '.steps', 1, 24).map((rawStep, index): ImportedProgrammeStep => {
    const s = `${path}.steps[${index}]`;
    const step = object(rawStep, s, ['id', 'name', 'phase', 'durationMinutes', ...prescriptionKeys,
      'primaryMuscles', 'secondaryMuscles', 'technique', 'alternatives']);
    const phase = phases.find(value => value === step.phase);
    if (!phase) return invalid(s + '.phase', 'unsupported phase');
    return {
      id: id(step.id, s + '.id'),
      name: plain(step.name, s + '.name', 100),
      phase,
      durationMinutes: duration(step.durationMinutes, s + '.durationMinutes', cap),
      ...prescription(step, s),
      ...(Object.hasOwn(step, 'primaryMuscles') ? { primaryMuscles: textList(step.primaryMuscles, s + '.primaryMuscles', 8, 48) } : {}),
      ...(Object.hasOwn(step, 'secondaryMuscles') ? { secondaryMuscles: textList(step.secondaryMuscles, s + '.secondaryMuscles', 8, 48) } : {}),
      ...(Object.hasOwn(step, 'technique') ? { technique: plain(step.technique, s + '.technique', 500) } : {}),
      ...(Object.hasOwn(step, 'alternatives') ? { alternatives: textList(step.alternatives, s + '.alternatives', 6, 160) } : {}),
    };
  });
  ensureUnique(steps.map(step => step.id), path + '.steps');
  if (steps.some((step, index) => index > 0 && phases.indexOf(step.phase) < phases.indexOf(steps[index - 1].phase))) {
    invalid(path + '.steps', 'phases must appear in execution order');
  }
  validateDuration(steps, cap, path);
  return { id: id(o.id, path + '.id'), name: plain(o.name, path + '.name', 100), steps };
}

function day(raw: unknown, path: string, templates: Map<string, ImportedWorkoutTemplate>, cap: number): ImportedProgrammeDay {
  const o = object(raw, path, ['kind', 'templateId', 'overrides']);
  const { kind } = o;
  if (kind !== 'session' && kind !== 'rest' && kind !== 'recovery' && kind !== 'recreation') {
    return invalid(path + '.kind', 'unsupported day kind');
  }
  if (kind === 'rest' && ('templateId' in o || 'overrides' in o)) return invalid(path, 'rest cannot have a workout');
  if (!('templateId' in o)) {
    if (kind === 'session' || 'overrides' in o) return invalid(path, 'workout template is required');
    return { kind };
  }
  const templateId = id(o.templateId, path + '.templateId');
  const base = templates.get(templateId);
  if (!base) return invalid(path + '.templateId', 'unknown template');
  if (!('overrides' in o)) return { kind, templateId };

  const stepIds = new Set(base.steps.map(step => step.id));
  const overrides = list(o.overrides, path + '.overrides', 1, base.steps.length).map((rawChange, index): ImportOverride => {
    const p = `${path}.overrides[${index}]`;
    const change = object(rawChange, p, ['stepId', ...prescriptionKeys]);
    const stepId = id(change.stepId, p + '.stepId');
    if (!stepIds.has(stepId)) return invalid(p + '.stepId', 'unknown step in this template');
    const values = prescription(change, p);
    if (!Object.keys(values).length) return invalid(p, 'no prescription change supplied');
    return { stepId, ...values };
  });
  ensureUnique(overrides.map(item => item.stepId), path + '.overrides');
  validateDuration(resolvedSteps(base, overrides), cap, path);
  return { kind, templateId, overrides };
}

// JSON.parse is authoritative for grammar but accepts duplicate object keys.
// Once syntax is known valid, a bounded token walk rejects last-wins fields,
// including an escaped spelling of a key already used in the same object.
function rejectDuplicateKeys(text: string): void {
  const levels: (Set<string> | null)[] = [];
  const tokens = /("(?:[^"\\]|\\.)*")(\s*:)?|([{}[\]])/gs;
  for (const match of text.matchAll(tokens)) {
    switch (match[3]) {
      case '{': levels.push(new Set()); break;
      case '[': levels.push(null); break;
      case '}': case ']': levels.pop(); break;
      default: {
        if (!match[2]) break;
        const keys = levels.at(-1);
        const key = JSON.parse(match[1]) as string;
        if (keys?.has(key)) invalid('file', 'duplicate JSON field');
        keys?.add(key);
      }
    }
  }
}

/** Parses only data. Never fetches remote content, stores a file, or interprets training advice. */
export function parseProgrammeImport(text: string): ProgrammeImport {
  if (typeof text !== 'string' || text.length > MAX_PROGRAMME_IMPORT_BYTES ||
      new TextEncoder().encode(text).byteLength > MAX_PROGRAMME_IMPORT_BYTES) {
    return invalid('file', 'programme JSON exceeds the size limit');
  }
  let value: unknown;
  try { value = JSON.parse(text); } catch { return invalid('file', 'expected valid JSON'); }
  rejectDuplicateKeys(text);
  const root = object(value, 'programme', ['schemaVersion', 'id', 'revision', 'name', 'sessionDurationCapMinutes', 'templates', 'weeks']);
  if (root.schemaVersion !== 1) return invalid('programme.schemaVersion', 'unsupported version');
  const cap = integer(root.sessionDurationCapMinutes, 'programme.sessionDurationCapMinutes', 1, 240);
  const templates = list(root.templates, 'programme.templates', 1, 32).map((item, index) => template(item, `templates[${index}]`, cap));
  ensureUnique(templates.map(item => item.id), 'programme.templates');
  const byId = new Map(templates.map(item => [item.id, item]));
  const weeks = list(root.weeks, 'programme.weeks', 1, MAX_PROGRAMME_IMPORT_WEEKS).map((raw, index) => {
    const p = `weeks[${index}]`;
    const week = object(raw, p, ['days']);
    return { days: list(week.days, p + '.days', 7, 7).map((item, j) => day(item, `${p}.days[${j}]`, byId, cap)) };
  });
  if (!weeks.some(item => item.days.some(item => item.kind === 'session'))) return invalid('programme.weeks', 'one workout session is required');
  return {
    schemaVersion: 1,
    id: id(root.id, 'programme.id'),
    revision: integer(root.revision, 'programme.revision', 1, 1_000_000),
    name: plain(root.name, 'programme.name', 120),
    sessionDurationCapMinutes: cap,
    templates,
    weeks,
  };
}

const calendarPattern = /^20\d\d-\d\d-\d\d$/;
const dayMs = 86_400_000;
function civilStart(date: string): number {
  if (typeof date !== 'string' || !calendarPattern.test(date)) return invalid('startDate', 'expected a date from 2000 to 2099');
  const mark = Date.parse(date + 'T12:00:00Z');
  if (!Number.isFinite(mark) || new Date(mark).toISOString().slice(0, 10) !== date) return invalid('startDate', 'invalid calendar date');
  return mark;
}

/** Read-only projection. Mapped author slots are offsets from the chosen civil start date, not UTC shifts. */
export function projectProgrammeImport(programme: ProgrammeImport, startDate: string): ProjectedProgrammeDay[] {
  const anchor = civilStart(startDate);
  const byId = new Map(programme.templates.map(item => [item.id, item]));
  return programme.weeks.flatMap((week, i) => week.days.map((slot, j) => {
    const date = new Date(anchor + (i * 7 + j) * dayMs).toISOString().slice(0, 10);
    if (!calendarPattern.test(date)) return invalid('startDate', 'projected dates exceed supported calendar');
    const base = slot.templateId ? byId.get(slot.templateId) : undefined;
    if (slot.templateId && !base) return invalid(`weeks[${i}].days[${j}].templateId`, 'unknown template');
    return {
      date,
      week: i + 1,
      day: j + 1,
      kind: slot.kind,
      programmeId: programme.id,
      revision: programme.revision,
      occurrenceId: [programme.id, 'r' + programme.revision, startDate, date].join(':'),
      ...(base ? { template: { id: base.id, name: base.name, steps: resolvedSteps(base, slot.overrides) } } : {}),
    };
  }));
}
