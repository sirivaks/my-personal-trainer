# Founder QA: Google consent on Mac and private preview on iPhone

**Current status:** On 4 December the founder reported passing live Mac Google sign-in, Restricted test workbook creation, fictional meal save, reconnect readback and Restricted sharing. The exact tested commit was not supplied. Do not repeat Cloud setup or first consent. Those checks do not establish live restoration of both plans, recovery or physical iPhone sign-in. Use fictional records only.

## Update the existing checkout

From the repository root with Node.js 22 or newer:

```sh
git status --short --branch
# Continue only if your working tree is clean.
git switch eluniva/app-foundation
git pull --ff-only
git rev-parse --short HEAD
cd eluniva
npm ci
npm run dev -- --host localhost --port 5173 --strictPort
```

Open [localhost:5173](http://localhost:5173) in Chrome. Keep the existing ignored `.env.local` unchanged. The file controls whether startup opens the Google synthetic QA connection. To try the same fictional journal as the private preview instead, stop Vite and replace only the last command with:

```sh
VITE_ELUNIVA_BACKEND=local VITE_GOOGLE_CLIENT_ID='' VITE_ELUNIVA_SYNTHETIC_WRITES=false VITE_ELUNIVA_PLAN_REHEARSAL=false npm run dev -- --host localhost --port 5173 --strictPort
```

Choose **Rowan** and try the calendar and a fictional workout, then log, open, edit and delete a fictional meal. The plan recovery tests use a [separate mocked configuration](synthetic-plan-rehearsal.md); the visual preview and the live Mac synthetic workbook do not automatically load personal plans.

## Existing Mac synthetic QA setup (reference only)

1. **Update the app.** Use Chrome, Git, and Node.js 22 or newer. For a fresh checkout, run these commands in Terminal:

   ```sh
   git clone --single-branch --branch eluniva/app-foundation https://github.com/sirivaks/my-personal-trainer.git
   cd my-personal-trainer/eluniva
   npm ci
   ```

   If you already have the checkout, open its `eluniva` directory, go to the existing `eluniva/app-foundation` branch, run `git pull --ff-only`, then `npm ci`. If Git reports changes or divergence, stop rather than resetting your work.

2. **Reuse your existing configuration.** In the app directory, keep the existing ignored file `.env.local`. Keep your existing Web OAuth client ID there. For the synthetic write test, make sure these settings are present:

   ```dotenv
   VITE_ELUNIVA_BACKEND=google-sheets
   VITE_GOOGLE_CLIENT_ID=<your existing Web OAuth client ID>
   VITE_ELUNIVA_SYNTHETIC_WRITES=true
   ```

   Replace the placeholder locally if necessary. Do not put client secrets, passwords or tokens into this file, Git, screenshots, or chat. Leave out the last line if you only want the read-only test. You do not need to reconfigure Google Cloud unless the browser reports a specific problem.

3. **Start the local build.** In the same Terminal window, run:

   ```sh
   npm run dev -- --host localhost --port 5173 --strictPort
   ```

   In Chrome, open **http://localhost:5173**. Use this exact address rather than `127.0.0.1`, a LAN address, or the private review URL. Keep Terminal running. Restart Vite after editing `.env.local`.

4. **Consent and verify the workbook.** Select **Connect Google** and choose the existing authorized test account. The app requests identity and per-file Drive access (`openid` and `drive.file`), not blanket access to your Google Drive. If the account or permissions look wrong, cancel. If **Create private test sheet** appears, select it once. Write mode should open **Eluniva Synthetic Write QA**; read-only mode uses a different workbook. Check that Google Drive shows **General access: Restricted**. Do not link, import or reuse an existing personal workbook.

5. **Check the actual connection.** The initial fictional meal save and reconnect already passed. For a new check in write mode, edit a fictional meal, then disconnect and reconnect to confirm the edit persisted. Delete it, reconnect, and verify it stays hidden. You can also activate the existing **Studio Foundations** test routine and verify it reappears in a fresh Chrome profile after reconnecting with the same authorized Google identity, without creating another workbook. In read-only mode, verify the fictional data loads and stays read-only. Use one browser/device for writes; if a save is unconfirmed, reconnect and check before trying again.

6. **Record only the result.** Note whether consent, workbook creation or rediscovery, Restricted sharing, and the fictional persistence test passed. If something fails, share the error name or a redacted screenshot only. Do not share workbook contents, identifiers, credentials or tokens. Disconnect via **More → Disconnect Google Sheets** when done.

### Additional synthetic release checks

These are separate from first consent: verify that an expired grant clears displayed records and reconnecting restores them; use a second *authorized* test identity in a separate browser profile to check account isolation; and test **More → Export synthetic records** without uploading the snapshot. The export is a backup/verification snapshot, not a live restore or proof of deletion. Deleted entries may remain in the Sheets ledger. No destructive restore, simultaneous editing, personal account creation, or personal health data in this pilot.

## On iPhone: UI and accessibility only for now

Open [Eluniva Private Review](https://eluniva-private-review.heatedsquirrel2.chatgpt.site) in Safari with the ChatGPT account that owns the preview. Choose **Rowan**. Try the fictional Fitness and Nutrition flows and, if you use VoiceOver, check that the labels and navigation read sensibly. Google is **off** on this site; the demo history is local to that browser. Do not enter personal data or add this preview’s origin to Google Cloud. The [separate hosted OAuth pilot checklist](hosted-oauth-pilot.md) is for a later, explicitly approved synthetic deployment.

## Only if an error blocks you

- For an origin mismatch, check the URL and port first. Google’s local authorization origins are `http://localhost` and `http://localhost:5173`; do not add the hosted review or an arbitrary hostname.
- If Google reports the test user or APIs are blocked, confirm the existing Web application client, Testing audience/test-user entry, and enabled Drive and Sheets APIs in the same project. No new project, OAuth client, billing setup, Picker, client secret, or redirect URI is requested for this localhost token flow.
- If the app cannot verify a workbook, stop and check the expected synthetic workbook in Drive. Do not create duplicates, edit cells externally, change app metadata, or make it public.
- If the popup does not open, retry from a direct click in Chrome and check whether this site’s popup is blocked. Do not change global browser protections.

See [Google’s OAuth web setup](https://developers.google.com/identity/oauth2/web/guides/get-google-api-clientid) and the [private Sheets safety contract](google-sheets.md).
