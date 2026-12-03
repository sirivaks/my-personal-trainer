# Founder QA: Mac and iPhone

## Open the private review build on either device

Open [Eluniva Private Review](https://eluniva-private-review.heatedsquirrel2.chatgpt.site) in Safari on iPhone or a browser on Mac, using the ChatGPT account that owns the preview. Choose **Rowan**. Try today's workout, including pausing and resuming, then check Nutrition and Progress. The existing manual steps option is under More if you need it for the fictional demo. All examples are fictional. No new workouts are generated each day. This is the compiled React review app, not the legacy site. Google is off in this preview; each browser's demo history is separate and does not sync across devices. Do not enter real health data.

## Mac only: exercise the actual Google APIs

Use a Mac with Git and Node.js 22 or newer. For a fresh checkout:

```sh
git clone --single-branch --branch eluniva/app-foundation https://github.com/sirivaks/my-personal-trainer.git
cd my-personal-trainer/eluniva
npm ci
```

In `eluniva/.env.local` (ignored by Git), set:

```dotenv
VITE_ELUNIVA_BACKEND=google-sheets
VITE_GOOGLE_CLIENT_ID=your-web-client-id.apps.googleusercontent.com
VITE_ELUNIVA_SYNTHETIC_WRITES=true
```

Use the Web client ID from your Google Auth Platform; do not paste a client secret, access token or refresh token. Omit the last line for the read-only pilot. Start with `npm run dev -- --host localhost --port 5173 --strictPort` and open **http://localhost:5173** in Chrome on that Mac. Quit the server before changing modes and restart it after changing settings. To use the no-auth local demo instead, remove these Google settings or use a separate checkout with no `.env.local` and run `npm run dev`.

1. Choose **Connect Google** with the Google account listed under Audience → Test users. Consenting does not give Eluniva blanket Drive access; the request is `openid` and per-file `drive.file`.
2. Choose the app's **Create private test sheet** button once. In write QA the title is **Eluniva Synthetic Write QA**; read-only mode has a separate workbook. Keep General access **Restricted**. Do not select, link, upload or import any existing workbook.
3. In **Nutrition**, add a clearly fictional meal, edit it, reload and reconnect to confirm persistence, then confirm deletion. Reload once more: it should not reappear in the app. Deleting a test entry does not erase the historical row in Sheets.
4. Use **More** to export a synthetic snapshot and disconnect. Use one browser/device for writes and do not edit its cells externally. If a write is unconfirmed, reconnect and check before repeating it.

## If Google returns an error

- In the **Eluniva** Cloud project, verify **Google Drive API** and **Google Sheets API** are enabled. In Google Auth Platform → **Audience** verify **Testing** and your account under **Test users**. In **Clients**, verify the **Web application** client and Authorized JavaScript origins exactly `http://localhost` and `http://localhost:5173` for local testing. The Mac browser should use the latter URL, not `127.0.0.1`, a LAN IP or the private preview URL.
- No Google Picker, API key, redirect URI, billing or additional scopes are needed for this app-created workbook path. An iPhone live Google build would need a separately authorized HTTPS origin; don't add the preview URL now.
- If blocked, share only the error name or a screenshot with account details hidden. Don't send tokens, passwords, client secrets or spreadsheet contents.

See [Google’s OAuth web setup](https://developers.google.com/identity/oauth2/web/guides/get-google-api-clientid) and the [private Sheets safety contract](google-sheets.md).
