import { describe, expect, it, vi } from 'vitest';
import {
  LIVE_SYNTHETIC_PLAN_ENV, LIVE_SYNTHETIC_PLAN_HEADER, LIVE_SYNTHETIC_PLAN_RANGE, LIVE_SYNTHETIC_PLAN_TITLE,
  liveSyntheticPlanBinding,
} from './liveSyntheticPlanPreflight';
import { makeGoogleLiveSyntheticPlanReader } from './liveSyntheticPlanTransport';

const scope = { subject: 'test-synthetic-owner-1234', sheetId: 'test-synthetic-book-5678' };
async function setup() {
  const abort = new AbortController();
  const grant = { session: { ...scope, expiresAt: Date.now() + 60000, signal: abort.signal }, accessToken: 'test-synthetic-token' };
  let active: typeof grant | null = grant;
  const metadata = {
    id: scope.sheetId, name: LIVE_SYNTHETIC_PLAN_TITLE, mimeType: 'application/vnd.google-apps.spreadsheet',
    trashed: false, ownedByMe: true, isAppAuthorized: true, shared: false,
    permissions: [{ type: 'user', role: 'owner' }], appProperties: await liveSyntheticPlanBinding(scope),
  };
  const meal = {
    rotation: {
      recipes: [{ id: 'orchard', name: 'Orchard salad', portion: '1 bowl', method: 'Mix ingredients.' }],
      menus: [{ id: 'test-menu', name: 'Test menu', meals: { lunch: 'orchard' } }],
      week: Object.fromEntries(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
        .map((d, i) => [d, i ? { kind: 'flexible' } : { kind: 'menu', menuId: 'test-menu' }])),
    },
    swaps: [],
  };
  const values = {
    range: LIVE_SYNTHETIC_PLAN_RANGE, majorDimension: 'ROWS',
    values: [LIVE_SYNTHETIC_PLAN_HEADER,
      [1, LIVE_SYNTHETIC_PLAN_ENV, scope.subject, scope.sheetId, 'nutritionPlan', 'nutrition-plan', JSON.stringify(meal)]],
  };
  const fetchGet = vi.fn<typeof fetch>().mockImplementation(async url =>
    Response.json(String(url).includes('sheets.googleapis.com') ? values : metadata));
  return { abort, grant, rotate: () => { active = { ...grant, accessToken: 'test-synthetic-rotated-token' }; },
    signOut: () => { active = null; }, metadata, values, meal, fetchGet,
    read: makeGoogleLiveSyntheticPlanReader(() => active, fetchGet),
  };
}

describe('Google request adapter for the detached synthetic plan verifier', () => {
  it('makes exactly two restricted Drive metadata reads and one scoped Sheets GET, then restores the meal plan', async () => {
    const h = await setup();
    await expect(h.read(scope)).resolves.toEqual({ nutritionPlan: h.meal });
    const urls = h.fetchGet.mock.calls.map(([u]) => new URL(String(u)));
    expect(urls).toHaveLength(3);
    expect(urls[0].origin).toBe('https://www.googleapis.com');
    expect(urls[0].pathname).toBe('/drive/v3/files/' + scope.sheetId);
    expect(urls[0].searchParams.get('fields')).toContain('appProperties');
    expect(urls[0].href).toBe(urls[2].href);
    expect(urls[1].origin).toBe('https://sheets.googleapis.com');
    expect(decodeURIComponent(urls[1].pathname)).toBe('/v4/spreadsheets/' + scope.sheetId + '/values/' + LIVE_SYNTHETIC_PLAN_RANGE);
    expect(Object.fromEntries(urls[1].searchParams)).toEqual({ majorDimension: 'ROWS', valueRenderOption: 'FORMULA' });
    for (const [url, init] of h.fetchGet.mock.calls) {
      expect(String(url)).not.toContain(h.grant.accessToken);
      expect(init).toMatchObject({ method: 'GET', credentials: 'omit', cache: 'no-store', redirect: 'error',
        headers: { Authorization: 'Bearer ' + h.grant.accessToken } });
      expect(init?.body).toBeUndefined();
    }
  });

  it('denies foreign scope and refuses Sheets reads when workbook ownership or sharing is unsafe', async () => {
    const h = await setup();
    await expect(h.read({ ...scope, subject: 'different-owner-1234' })).rejects.toMatchObject({ code: 'session' });
    expect(h.fetchGet).not.toHaveBeenCalled();
    h.fetchGet.mockResolvedValueOnce(Response.json({ ...h.metadata, shared: true }));
    await expect(h.read(scope)).rejects.toMatchObject({ code: 'access' });
    expect(h.fetchGet).toHaveBeenCalledTimes(1);
  });

  it('withholds data when access is revoked, the bearer changes, sign-out occurs, or payload exceeds bounds', async () => {
    const a = await setup();
    a.fetchGet.mockResolvedValueOnce(Response.json(a.metadata)).mockResolvedValueOnce(new Response('denied', { status: 403 }));
    await expect(a.read(scope)).rejects.toMatchObject({ code: 'unavailable' });
    for (const change of [(h: Awaited<ReturnType<typeof setup>>) => h.signOut(), (h: Awaited<ReturnType<typeof setup>>) => h.rotate()]) {
      const h = await setup();
      h.fetchGet.mockResolvedValueOnce(Response.json(h.metadata)).mockImplementationOnce(async () => {
        change(h);
        return Response.json(h.values);
      });
      await expect(h.read(scope)).rejects.toMatchObject({ code: 'session' });
    }
    const oversized = await setup();
    oversized.fetchGet.mockResolvedValueOnce(Response.json(oversized.metadata)).mockResolvedValueOnce(new Response('x'.repeat(128001)));
    await expect(oversized.read(scope)).rejects.toMatchObject({ code: 'unavailable' });
    expect(oversized.fetchGet).toHaveBeenCalledTimes(2);
  });
});
