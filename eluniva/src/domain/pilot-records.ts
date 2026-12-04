// Test-only schemas for future pilot measurement/preferences storage.
// No UI, repository, export or Google operation currently calls these parsers.
export type SyntheticMeasurement = {
  environment: 'synthetic';
  id: string;
  date: string;
  metric: 'body-mass' | 'waist';
  value: number;
  unit: 'kg' | 'cm';
};

export type SyntheticPreferences = {
  environment: 'synthetic';
  id: string;
  timezone: string;
  massUnit: 'kg' | 'lb';
  lengthUnit: 'cm' | 'in';
};

const exactRecord = (value: unknown, keys: string[]): Record<string, unknown> | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const own = Object.keys(value);
  if (own.length !== keys.length || keys.some(key => !Object.hasOwn(value, key))) return null;
  return value as Record<string, unknown>;
};
const stableId = (id: unknown): id is string =>
  typeof id === 'string' && /^fixture-[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(id);

function validDate(date: unknown): date is string {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const instant = new Date(date + 'T00:00:00.000Z');
  return Number.isFinite(+instant) && instant.toISOString().slice(0, 10) === date;
}

export function parseSyntheticMeasurement(raw: unknown): SyntheticMeasurement | null {
  const row = exactRecord(raw, ['environment', 'id', 'date', 'metric', 'value', 'unit']);
  if (!row || row.environment !== 'synthetic' || !stableId(row.id) || !validDate(row.date) ||
      typeof row.value !== 'number' || !Number.isFinite(row.value) || row.value <= 0) return null;
  if (!(row.metric === 'body-mass' && row.unit === 'kg' && row.value <= 500) &&
      !(row.metric === 'waist' && row.unit === 'cm' && row.value <= 400)) return null;
  return { environment: row.environment, id: row.id, date: row.date, metric: row.metric, value: row.value, unit: row.unit };
}

export function parseSyntheticPreferences(raw: unknown): SyntheticPreferences | null {
  const row = exactRecord(raw, ['environment', 'id', 'timezone', 'massUnit', 'lengthUnit']);
  if (!row || row.environment !== 'synthetic' || !stableId(row.id) ||
      typeof row.timezone !== 'string' || row.timezone.length > 64 ||
      !/^(UTC|[A-Za-z_]+(?:\/[A-Za-z_0-9+-]+)+)$/.test(row.timezone) ||
      (row.massUnit !== 'kg' && row.massUnit !== 'lb') || (row.lengthUnit !== 'cm' && row.lengthUnit !== 'in')) return null;
  try { new Intl.DateTimeFormat('en', { timeZone: row.timezone }); }
  catch { return null; }
  return { environment: row.environment, id: row.id, timezone: row.timezone, massUnit: row.massUnit, lengthUnit: row.lengthUnit };
}
