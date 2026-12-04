import { expect, it } from 'vitest';
import { parseSyntheticMeasurement, parseSyntheticPreferences } from './pilot-records';

const measurement = { environment: 'synthetic', id: 'fixture-measurement-1', date: '2027-01-08', metric: 'body-mass', value: 81.2, unit: 'kg' };
const preferences = { environment: 'synthetic', id: 'fixture-preferences-1', timezone: 'Asia/Kolkata', massUnit: 'kg', lengthUnit: 'cm' };

it('validates an isolated synthetic schema without importing or inventing data', () => {
  expect(parseSyntheticMeasurement(measurement)).toEqual(measurement);
  const waist = { ...measurement, metric: 'waist', value: 70, unit: 'cm' };
  expect(parseSyntheticMeasurement(waist)).toEqual(waist);
  expect(parseSyntheticPreferences(preferences)).toEqual(preferences);
});

it('rejects environment mismatches, arbitrary IDs, and missing or unknown fields', () => {
  expect(parseSyntheticMeasurement({ ...measurement, environment: 'personal' })).toBeNull();
  expect(parseSyntheticMeasurement({ ...measurement, id: 'unscoped' })).toBeNull();
  expect(parseSyntheticMeasurement({ ...measurement, note: 'not part of the contract' })).toBeNull();
  expect(parseSyntheticPreferences({ ...preferences, id: undefined })).toBeNull();
  expect(parseSyntheticPreferences({ ...preferences, environment: 'personal' })).toBeNull();
});

it('rejects impossible local dates, invalid units, non-finite or nonsensical measurements and invalid timezone IDs', () => {
  expect(parseSyntheticMeasurement({ ...measurement, value: Infinity })).toBeNull();
  expect(parseSyntheticMeasurement({ ...measurement, value: 0 })).toBeNull();
  expect(parseSyntheticMeasurement({ ...measurement, value: null })).toBeNull();
  expect(parseSyntheticMeasurement({ ...measurement, date: '2027-02-30' })).toBeNull();
  expect(parseSyntheticMeasurement({ ...measurement, unit: 'lb' })).toBeNull();
  expect(parseSyntheticPreferences({ ...preferences, timezone: 'Asia/Not_A_Zone' })).toBeNull();
  expect(parseSyntheticPreferences({ ...preferences, timezone: '+05:30' })).toBeNull();
});
