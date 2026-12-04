# Live-synthetic private plan restore preflight

This is a detached, read-only verifier with a bounded Google GET request adapter. The adapter accepts an injected request implementation; all executed tests used a mock, not Google. It runs no OAuth, makes no Google requests, does not change the founder’s Mac loopback experiment, and is not imported by the browser app. It does not authorize personal data, prove live privacy, or implement a writable journal.

## Binding and format

Use a distinct owner-only app-authorized workbook named `Eluniva Live Synthetic Plan QA`. A future approved bootstrap would create it with fictional data only and bind four Drive app properties: `elunivaEnvironment=live-synthetic-plans`, `elunivaSchema=1`, and the SHA-256 fingerprints of the verified Google subject and exact workbook ID in `elunivaSubject` and `elunivaPlanWorkbook`. A title, matching email, old rehearsal marker, cache entry, copied marker or fixture identifier is not proof. The app cannot qualify an existing workbook just by selecting or renaming it.

The fixed scope is `Eluniva_Plan_Check_v1!A1:G4`: exact header, at most one imported programme row and one nutrition row, one additional row checked for unexpected adjacent records. Unrelated tabs and out-of-range records are never read; this scope is not a forensic assessment of the whole workbook. Every row repeats the environment, subject and workbook with its kind, stable record ID and bounded compact JSON payload. The existing programme/date and nutrition/portion/target validators normalize the result. Missing plan rows remain missing, never replaced by demo plans. Credentials and file identifiers do not appear in the returned plan snapshot.

The detached adapter constructs the exact requests for current app authorization, ownership/sharing flags, permissions and app properties from [Drive file metadata](https://developers.google.com/workspace/drive/api/reference/rest/v3/files) and uses exactly one [Sheets values GET](https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets.values/get) with `FORMULA` and `ROWS`, a bounded response size, no redirects or credentials in URLs, and cancellation on session change. The foundation checks exact active session identity, expiry, and privacy metadata before and after reading; a changed account, workbook, permissions or schema withholds the snapshot. This does not make metadata and Sheets reads atomic.

## Remaining gates

1. Implement a separate opt-in live-synthetic launch gate and an approved owner-only OAuth origin; preserve strict fixture scope and the existing ordinary sandbox. Wire the GET-only adapter to the verified online session and qualify a fresh fictional workbook, independently reviewing exact app visibility and owner-only sharing before any rollout.
2. Test the same fictional plan on actual Mac and physical iPhone (fresh session, reconnect, expiry, permission changes, sign-out and second identity), and confirm stable rendering of workout, rotation, recipes, portions and approved goals without a demo fallback. Compare real API response shapes, restricted sharing and no persistence of bearer tokens.
3. Separately implement and verify safe writes or approved single-writer bootstrap, journal conflict semantics across devices (Web Locks are local only), backup/recovery and retention. This preflight has no write or migration route. Review the real programme/meal files only in the authorized private path and obtain explicit personal-data activation approval after synthetic verification.

## Local, read-only fictional pilot

The loopback development route now injects the bounded reader after exact existing-scope Google authorization. It is off unless `VITE_ELUNIVA_LIVE_SYNTHETIC_PLAN_QA=true` is explicitly set with the Google backend on `http://localhost:5173` in development. The regular synthetic writer and rehearsal flags must both be off. It uses the existing client and `openid drive.file` only; no existing workbook, scope, origin, billing or owner permissions need to change for this test.

First connection discovers an existing exact owner-bound plan workbook or offers one explicit setup. Setup can only create a fresh, separately named workbook and write the two immutable app-bundled fictional plans to that newly returned private ID. Subsequent connections do not write. A concurrent or uncertain create fails closed rather than picking either file or trying a second create. Do not automatically recover or modify an unbound workbook; review it separately. This is not a cross-device editing or backup mechanism.

Use the [Mac plan-verification runbook](live-synthetic-plan-mac.md) only after the local gate is cleared.

Browser tests intercept all Google endpoints and exercise this exact route without live Google, including ambiguous/foreign/unmarked/shared records, reconnect and expiry. On unsupported browser capabilities it fails closed; iPhone Safari and any owner-only hosted OAuth origin are separate, unverified gates. The “Connect Google” step grants a memory-only token again after a new browser or full reload; this test does not persist OAuth tokens or claim durable authentication.
