import { safeId } from './googleAuth';
import {
  LIVE_SYNTHETIC_PLAN_RANGE,
  type LiveSyntheticPlanScope,
  makeLiveSyntheticPlanPreflight,
  type LiveSyntheticPlanSession,
} from './liveSyntheticPlanPreflight';

// Detached until the owner-only synthetic launch gate is approved. The calling
// repository must create the admitted grant and scope after OAuth and workbook
// discovery; this transport cannot create, list or select files.
type AdmittedGrant = Readonly<{ session: LiveSyntheticPlanSession; accessToken: string }>;
const metadataFields = 'id,name,mimeType,trashed,ownedByMe,isAppAuthorized,shared,permissions(type,role,deleted),appProperties';

export async function boundedText(response: Response, limit: number): Promise<string> {
  const announced = Number(response.headers.get('content-length') ?? '0');
  if (!response.ok || !response.body || !Number.isFinite(announced) || announced > limit) {
    void response.body?.cancel().catch(() => {});
    throw new Error('Private plan response unavailable.');
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const pieces: string[] = [];
  let read = 0;
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      read += chunk.value.byteLength;
      if (read > limit) throw new Error('Private plan response unavailable.');
      pieces.push(decoder.decode(chunk.value, { stream: true }));
    }
    pieces.push(decoder.decode());
    return pieces.join('');
  } catch {
    void reader.cancel().catch(() => {});
    throw new Error('Private plan response unavailable.');
  } finally {
    reader.releaseLock();
  }
}

export async function boundedJson(response:Response,limit:number):Promise<unknown> {
  try{return JSON.parse(await boundedText(response,limit));}
  catch{throw new Error('Private plan response unavailable.');}
}

export function makeGoogleLiveSyntheticPlanReader(
  getAdmittedGrant: () => AdmittedGrant | null,
  fetchGet: typeof fetch,
) {
  return async (requested: LiveSyntheticPlanScope) => {
    const admitted = getAdmittedGrant();
    const admittedToken = admitted?.accessToken;
    const currentGrant = () => {
      const current = getAdmittedGrant();
      return current === admitted && current?.accessToken === admittedToken ? current : null;
    };
    const assertGrant = (scope: LiveSyntheticPlanSession) => {
      const grant = currentGrant();
      const session = grant?.session;
      if (!grant || !session || session.subject !== scope.subject || session.sheetId !== scope.sheetId ||
        session.expiresAt !== scope.expiresAt || session.signal !== scope.signal ||
        !safeId(scope.sheetId) || !Number.isFinite(scope.expiresAt) || Date.now() >= scope.expiresAt ||
        scope.signal.aborted || !/^[A-Za-z0-9._~+/-]{8,4096}={0,2}$/.test(grant.accessToken)) {
        throw new Error('Private plan access unavailable.');
      }
      return grant;
    };
    async function get(url: URL, scope: LiveSyntheticPlanSession, limit: number): Promise<unknown> {
      const grant = assertGrant(scope);
      const token = grant.accessToken;
      const response = await fetchGet(url, {
        method: 'GET', credentials: 'omit', cache: 'no-store', redirect: 'error',
        headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
        signal: AbortSignal.any([scope.signal, AbortSignal.timeout(15000)]),
      });
      const value = await boundedJson(response, limit);
      const current = assertGrant(scope);
      if (current !== grant || current.accessToken !== token) throw new Error('Private plan access unavailable.');
      return value;
    }
    return makeLiveSyntheticPlanPreflight(
      () => currentGrant()?.session ?? null,
      {
        verifyMetadata(scope) {
          const url = new URL('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(scope.sheetId));
          url.searchParams.set('fields', metadataFields);
          return get(url, scope, 12000);
        },
        readRange(scope, range) {
          if (range !== LIVE_SYNTHETIC_PLAN_RANGE) throw new Error('Private plan access unavailable.');
          const url = new URL('https://sheets.googleapis.com/v4/spreadsheets/' + encodeURIComponent(scope.sheetId) +
            '/values/' + encodeURIComponent(range));
          url.searchParams.set('majorDimension', 'ROWS');
          url.searchParams.set('valueRenderOption', 'FORMULA');
          return get(url, scope, 128000);
        },
      },
    )(requested);
  };
}
