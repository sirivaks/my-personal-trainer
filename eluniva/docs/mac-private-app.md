# Eluniva on Mac

This is the normal Google-only Mac app. It does not fall back to a sample account,
plan, or journal. Older test-mode instructions are not instructions for personal use.

## Update the Mac checkout

From the root of the existing repository, stop the old dev server, then run:

```sh
git fetch origin
git switch eluniva/app-foundation
git pull --ff-only origin eluniva/app-foundation
cd eluniva
npm ci
```

Keep your existing ignored `.env.local`. In that file retain the current
`VITE_GOOGLE_CLIENT_ID` and `VITE_ELUNIVA_PICKER_BROWSER_KEY`, and set
`VITE_ELUNIVA_OWNER_EMAIL` to the existing Google account that owns the plans.
Do not put this file in Git or post its content. No new OAuth client, Drive scope,
billing, or public origin is required by this implementation. The existing approved
email scope verifies the configured owner; Drive access is per selected file.

Leave `VITE_ELUNIVA_PERSONAL_APPROVAL` unset until the separate security clearance
and owner approval are recorded. Do not use a test or rehearsal mode.

```sh
npm run dev -- --host localhost --port 5173 --strictPort
```

Open **http://localhost:5173** on the same Mac. Do not open a hosted preview
or use a network bind such as `0.0.0.0`.

## Linking after clearance

Once cleared and approved, the local configuration sets
`VITE_ELUNIVA_PERSONAL_APPROVAL=cleared`. Restart Vite. Choose **Sign in with Google**,
then **Choose your files**. In Google Picker select the existing approved native
Fitness Doc and Nutrition Sheet. Choose the intended training week’s Monday, review
the resolved first day, then select **Activate plans**. Eluniva does not modify the
sources. Subsequent sign-ins in the same browser can restore the links without Picker.
Expired authorization, revoked permissions or changed sources require reconnecting
or re-reviewing; they never display fallback data.

Do not use this branch as proof of live clearance. The automated suite intercepts
Google requests. The present link path is read-only for plans; a verified personal
journal workbook for historical logging and writes is not yet connected. The old
fictional workbook is not reused or migrated. The hosted application is unchanged.
