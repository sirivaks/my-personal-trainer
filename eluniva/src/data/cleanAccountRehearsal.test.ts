import { describe, expect, it } from 'vitest';
import { createCleanAccountRehearsal } from './cleanAccountRehearsal';
import { SHEETS_HEADER } from './sheetsCodec';

describe('detached clean account rehearsal', () => {
  it('creates only a header and never inherits example plans or records', () => {
    const fixture = createCleanAccountRehearsal();
    const session = fixture.connectFictionalOwner('fixture_alpha');
    const workspace = fixture.createEmptyOnce(session);
    expect(workspace.workbook.rows).toEqual([SHEETS_HEADER]);
    expect(fixture.readEmpty(session, workspace)).toEqual({
      days: [], workouts: [], meals: [], steps: [], custom: [], scheduled: [],
    });
    expect(Object.isFrozen(workspace.profile)).toBe(true);
    expect(Object.isFrozen(workspace.workbook.rows)).toBe(true);
    expect(Object.isFrozen(workspace.workbook.rows[0])).toBe(true);
    expect(fixture.createEmptyOnce(session)).toBe(workspace);
  });

  it('requires the issuing session, owner and exact workspace even when there are no owned rows', () => {
    const fixture = createCleanAccountRehearsal();
    const alpha = fixture.connectFictionalOwner('fixture_alpha');
    const beta = fixture.connectFictionalOwner('fixture_beta');
    const a = fixture.createEmptyOnce(alpha);
    expect(fixture.createEmptyOnce(beta)).not.toBe(a);
    expect(() => fixture.readEmpty(beta, a)).toThrow('fictional workspace');
    expect(() => fixture.readEmpty({ ...alpha }, a)).toThrow('fictional workspace');
    expect(() => fixture.readEmpty(alpha, { ...a })).toThrow('fictional workspace');
    fixture.disconnect(alpha);
    expect(() => fixture.readEmpty(alpha, a)).toThrow('fictional workspace');
    const reopened = fixture.connectFictionalOwner('fixture_alpha');
    expect(fixture.createEmptyOnce(reopened)).toBe(a);
  });

  it('rejects a different environment instance or non-fixture identity', () => {
    const left = createCleanAccountRehearsal();
    const right = createCleanAccountRehearsal();
    const owner = left.connectFictionalOwner('fixture_same');
    const other = right.connectFictionalOwner('fixture_same');
    const workspace = left.createEmptyOnce(owner);
    expect(() => right.readEmpty(other, workspace)).toThrow('fictional workspace');
    expect(() => right.createEmptyOnce(owner)).toThrow('fictional workspace');
    expect(() => left.connectFictionalOwner('sample@example.invalid')).toThrow('fictional workspace');
  });
});
