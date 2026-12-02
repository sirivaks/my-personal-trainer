# My Personal Trainer

Mobile-first static health tracker. No server or paid API required. Uses Google Identity Services and the Google Sheets REST API directly; no Apps Script or client secret required.

## Setup
1. In repository Settings → Pages, select Deploy from a branch, main, / (root), Save.
2. Create a private Google spreadsheet. Create four tabs with these exact names and row 1 headers (tab-separated):
```
Plans: date workout nutrition calorieTarget proteinTarget
Workouts: date exercise sets reps load minutes completed notes
Food: date meal food calories protein carbs fat
Checkins: date weight sleep steps water soreness energy notes
```
Each word above is a separate column; omit the tab name and colon. Format date columns as plain text (YYYY-MM-DD). Do not publish or share the sheet publicly.
3. In https://console.cloud.google.com/ create a project, enable Google Sheets API, configure Google Auth Platform consent screen (External/testing for personal Gmail; add your own Google account as test user), and create a Web application OAuth client. Authorized JavaScript origin: https://sirivaks.github.io (no path). No client secret is needed.
4. Open https://sirivaks.github.io/my-personal-trainer/ once Pages is live. In Settings enter the OAuth client ID and spreadsheet ID (between /d/ and /edit in its URL). Save and connect Google.
5. Add daily plans in the Plans tab. ChatGPT can help update the private sheet when connected and asked. Food macro estimates are manual, not automatic. Blank macros mean unknown, not zero; displayed totals sum known values only.

OAuth access tokens are held in memory; reconnect after expiry or refresh. The spreadsheet scope permits access to spreadsheets available to the signed-in user; the app only calls the configured spreadsheet. Do not commit health records, tokens or secrets. No analytics. This is an initial MVP, not medical advice; deployment and live integration require verification.
