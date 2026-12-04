# ELU-27 plan persistence rehearsal

This is a browser-level simulation, not a real Google rollout. It must use a development build, the existing simulated client, exact loopback origin `http://127.0.0.1:5175`, and both rehearsal/write test flags. Rehearsal sends neither bearer tokens nor requests to real Google endpoints. Playwright intercepts the fake identity, Drive and Sheets requests at a reserved `.invalid` host. The fixture workbook has its own title and environment tag, and is header-only before deliberate setup; normal localhost Google mode behaves as before. The owner-only review stays browser-local and accepts no personal files.

Run from the `eluniva` directory with the project’s Playwright Chromium installed:
```sh
npx playwright test --config e2e/sheets-plan-pilot.config.ts
```

The simulated journey covers connection, one-time dated programme and rotation setup, schedule/menu/targets, disconnect, a fresh browser restoring the same workbook, a second identity receiving an empty workspace, denied consent and mismatched ownership. Workbook journal records use the existing stable IDs, scheme version, bounded payload, per-user/workbook envelope and revision checks. Meal plans and actual records remain separate. The app currently does not offer a hosted personal-data upload path, nor does it guarantee cross-device concurrent writes or native/iPhone coverage.

## Next real synthetic gate

The founder’s successful localhost Mac synthetic smoke test is a separate result and does not establish hosted OAuth, rehearsal rows on actual Sheets, or iPhone behavior. Before expanding the rollout, verify one isolated owner-only HTTPS QA origin can support Google’s OAuth popup requirements and register that exact authorized origin only if it is independently approved. Keep the existing local origin and live app unchanged. Run fresh synthetic verification with two isolated identities and actual device browsers, covering no fallback on auth failure, distinct app-authorized private files, reconnection, setup safety, restricted sharing, retention and recovery. Do not use personal input until that audit passes and the founder approves activation. See [Google Identity Services web setup](https://developers.google.com/identity/oauth2/web/guides/get-google-api-clientid).

## User-selected file contract rehearsal

The Fitness setup in simulated mode can choose a fictional UTF-8 `.json` file with a `fixture-` programme ID. It must follow the same strict version-1 schema as the built-in sample, including explicit week and day structure, phase duration and prescription limits, and stay within the smaller reserved Sheets payload budget. The app reads only the chosen file, validates and previews dates without saving, and requires separate review and confirmation. A cancelled or invalid file does not create a record. Successful setup stores only canonical programme data, not the filename; reconnecting uses the verified workbook without requiring another import.

No file chooser is enabled in the owner-only review, regular local mode, the normal Mac Google smoke path, or a production build. Real programme use still requires a private approved structured package that passes the generic validator, a real account/workbook implementation with approved authorization and restore/retention controls, two-device verification with fictional records, and explicit personal-data activation approval. This change does not add an external Nutrition import feature.
