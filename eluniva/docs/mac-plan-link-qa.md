# Mac plan linking: synthetic QA only
Keep the personal Fitness document and Nutrition spreadsheet closed. This is a separate, read-only test on the existing `http://localhost:5173` origin. No Cloudflare, iPhone host, new OAuth client, wider Drive scope, or billing is needed for the implementation. The authorized scopes are still `openid` and `drive.file`. The production build cannot enter this mode.

## Google configuration for a live run
The owner previously verified Google OAuth, Drive and Sheets with an app-created workbook. A live two-file run additionally needs Google Picker API enabled in the same project, and a browser API key restricted to Google Picker API and the website restrictions documented in [Google’s Picker guide](https://developers.google.com/workspace/drive/picker/guides/web-picker#api-key): the Mac test origin and the Google Picker iframe referrer where required. Configure the key only in the local environment. It is not the OAuth client ID or client secret. Do not send it in chat, put it in Git, request broad scopes, or enable billing. The application derives the Picker app ID from the Cloud project number in the existing OAuth client ID. Fitness uses the existing Drive API’s plain-text export, so no separate Docs API is needed.

## Run
```sh
cd eluniva
npm ci
VITE_ELUNIVA_BACKEND=google-sheets \
VITE_GOOGLE_CLIENT_ID='<existing Eluniva client ID>' \
VITE_ELUNIVA_PICKER_BROWSER_KEY='<restricted browser key>' \
VITE_ELUNIVA_MAC_PLAN_LINK_QA=true \
VITE_ELUNIVA_PLAN_REHEARSAL=false \
VITE_ELUNIVA_LIVE_SYNTHETIC_PLAN_QA=false \
VITE_ELUNIVA_SYNTHETIC_WRITES=false \
npm run dev -- --host localhost --port 5173 --strictPort
```

Set up only native test files in the Google account that signs in. Both files must be Restricted, owned by that account, and have this Drive file description: `Eluniva synthetic plan linking fixture v1. No personal data.`

- Google Doc named `Eluniva QA Fitness Source`: its plain-text body is only the JSON shown in `fixtures/mac-link-fitness.json`.
- Google Sheet named `Eluniva QA Nutrition Source`: tab `Eluniva_Link_QA`, cell A1 `ELUNIVA_SYNTHETIC_LINK_V1`, cell A2 contains the JSON from `fixtures/mac-link-nutrition.json` as literal text, not a formula.

In Chrome on Mac: connect Google, open **Link my plans**, select the two test files, review both and confirm. Choose 7 December 2026 in the journal to see the synthetic training session; the food rotation applies each weekday. Disconnect, reload and reconnect in the same browser: both should load without the Picker. A different account should get first-time setup and no linked data. Test rejected access using only the fictional files. Do not change sharing on a personal file.

The build saves only the two synthetic file references under this Google identity in that browser; it does not store grants or file contents locally and never edits the selected sources. A fresh browser must link again. This mode does not validate the real document layouts or provide cross-device persistence, and it must not be used with personal files. Recovery, compatibility with the exact approved assets, and a separate personal-data approval remain outstanding.

## Native-layout development coverage

The same Mac test flow has a second, synthetic-only layout that exercises a native Google Doc's
human-readable training sections and a Google Sheet with structured programme, rotation, recipe,
ingredient, daily total, and coffee tabs. The browser test supplies fabricated examples for both
formats, edits a source between connections, and checks account isolation and revoked access. The
native test uses the same test filenames with an independent exact description marker. Unmarked
source files never enter this test flow. No test requires changing or duplicating a personal file.

This read-only layout preserves authored exercise instructions, portions, nutrient values and target
ranges, without turning unspecified duration into a timer or a nutrient range into a single number.
Source contents are not saved to browser storage. Real file linking and activation are still disabled.
