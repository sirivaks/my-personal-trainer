import { describe, expect, it } from 'vitest';
import { numericCoverage, parseManualSteps, parseNutrient } from './validation';

describe('manual nutrition', () => {
  it('keeps blank separate from explicit zero', () => {
    expect(parseNutrient(' ')).toEqual({ ok: true, value: null });
    expect(parseNutrient('0')).toEqual({ ok: true, value: 0 });
    expect(parseNutrient('12.25')).toEqual({ ok: true, value: 12.25 });
  });
  it.each(['-1', '11.111', '1e3', 'Infinity', '100000.01'])('rejects %s instead of coercing it', (value) => {
    expect(parseNutrient(value).ok).toBe(false);
  });
  it('sums supplied values only and reports coverage independently', () => {
    expect(numericCoverage([0, null, 4.1, 0.2])).toEqual({ subtotal: 4.3, eligible: 4, supplied: 3 });
    expect(numericCoverage([null])).toEqual({ subtotal: null, eligible: 1, supplied: 0 });
    expect(numericCoverage([0, null])).toEqual({ subtotal: 0, eligible: 2, supplied: 1 });
  });
});

describe('manual steps', () => {
  it('accepts zero and whole numbers up to the bound, but preserves blank', () => {
    expect(parseManualSteps('')).toEqual({ ok: true, value: null });
    expect(parseManualSteps('0')).toEqual({ ok: true, value: 0 });
    expect(parseManualSteps(' 100000 ')).toEqual({ ok: true, value: 100000 });
  });
  it.each(['-1', '1.1', '1.0', '1e3', '100001', '1000000'])('rejects %s', (value) => {
    expect(parseManualSteps(value).ok).toBe(false);
  });
});
