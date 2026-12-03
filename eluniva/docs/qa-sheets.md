# Private Google Sheets quality gates

These checks apply only to a synthetic development build. They do not authorize Google consent, a deployment, opening a real spreadsheet, or using real health data.

| Gate | Expected result |
| --- | --- |
| OAuth and file choice | Explicit user action requests the intended limited scope. Denial does not load data. Only the verified app-created synthetic test file can be read. |
| Access lifecycle | Missing, expired, revoked and denied authorization have clear states. On disconnect or account change, previous data clears immediately and a late response cannot restore it. |
| Token handling | Synthetic tokens never appear in localStorage, sessionStorage, IndexedDB, cookies, URLs, or the page. A reload demands a fresh authorization. |
| Non-production | Route interception allows only the local test server and synthetic mocked Google responses. No real Google request, account or health data. |

## Evidence levels

Browser tests using mocked Google transport verify real UI logic, local browser state and request construction. They cannot verify actual Google consent, provider enforcement of OAuth scope, ownership or access in a user's account, rate limits or origin registration. Those require a separately approved disposable integration environment before any pilot or release.

## Commands and executed results

- `node e2e/sheets-store.mjs` passed against the actual Vite-loaded Sheets adapter with synthetic responses: only the bound workbook is requested, the short-lived bearer travels in the Authorization header rather than a URL, a mismatched subject or expired context fails before HTTP, a 401 invalidates the grant without another request, a 403 is rejected, an in-flight response from a displaced selection cannot return a snapshot even when the transport ignores abort, and read-only mode issues no save or delete request.
- `npx playwright test --config e2e/sheets-playwright.config.ts` runs the isolated browser setup suite. Set `ELUNIVA_QA_CHROMIUM` only if using a non-default installed Chromium. The harness intercepts expected Google hosts before navigation and aborts any other non-loopback request.
- Chromium 143 with synthetic Google Identity Services, OpenID, Drive and Sheets responses: six setup tests passed. Only `openid` and `drive.file` were requested, with previous scopes excluded in the OAuth request. No Sheets request preceded the explicit Create action. Verified private ownership before reading the bound `Eluniva_v1` range and did not follow a different workbook. Quick Log and meal-writing controls were absent in the read-only app. The token was absent from URLs, DOM, cookies, web storage and IndexedDB records. After reload, sign-in was required before reading records. Failed consent and API 401/403 did not produce a successful initial connection; sharing was refused before any cell read. Disconnect removed the first synthetic account's visible data, and the second account then loaded only its own workbook and meal fixture.
- The only Sheets write in scope for the setup suite is the user's explicit creation of a new synthetic workbook with seed cells. It is simulated here. Editing existing files, live provisioning, validating Google account policy and migration of any data remain outside this evidence.
