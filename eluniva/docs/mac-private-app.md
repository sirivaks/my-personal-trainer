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

For the owner's read-only access verification, set
`VITE_ELUNIVA_PERSONAL_APPROVAL=preview`. This does not permit activation, journal
access or writes. Leave it unset to verify sign-in without opening any files.
Do not use a test or rehearsal mode.

```sh
npm run dev -- --host localhost --port 5173 --strictPort
```

Open **http://localhost:5173** on the same Mac. Do not open a hosted preview
or use a network bind such as `0.0.0.0`.

## Verify the two existing plans without activating them

With the local setting at `preview`, sign in as the Google account that owns the
files. Choose **Choose your files**, then select the existing Fitness Doc and
Nutrition Sheet in Google Picker. Accept today as the start date or choose another date, then press
**Review both plans**. Confirm privately that the workout and the menu are yours.
There must be no **Activate plans** button. The app saves neither file connection
nor plan contents in this mode. Sign out once the check is done. Report only
whether the preview worked, or the exact app error; don't send plan details.

## Linking after clearance

Once cleared and approved, the local configuration sets
`VITE_ELUNIVA_PERSONAL_APPROVAL=cleared`. Restart Vite. Choose **Sign in with Google**,
then **Choose your files**. In Google Picker select the existing approved native
Fitness Doc and Nutrition Sheet. Today is selected by default. Choose another start date only if you want the
first workout on that date. In the review, **See the first training week** shows the
actual shifted dates. Select **Activate plans** to save the date and links. Eluniva does not modify the
sources. Subsequent sign-ins in the same browser can restore the links without Picker.
Expired authorization, revoked permissions or changed sources require reconnecting
or re-reviewing; they never display fallback data.

## Journal after clearance

Open **More → Private journal**. Choose an existing Eluniva journal if one is
already connected to this app. If your earlier entries are in the original
**My Personal Trainer** spreadsheet, choose **Connect earlier My Personal Trainer journal**.
Supported older food, step, and exercise entries are read without modifying the
original tabs. Older individual exercises are shown separately from newly completed
sessions. If you do not already have an Eluniva journal, the explicit confirmation
can create one empty, owner-only Google Sheet for new records. This does not
duplicate either plan or replace older entries. If creation becomes uncertain,
check Drive before attempting to create a journal again.

Add food directly under Breakfast, Lunch, Dinner or Snack in the Nutrition diary.
If your journal is not yet connected, the same meal action provides the connection
steps. In Fitness, open a day and follow the workout through to Finish. Reopening the same Mac browser should reload confirmed
records. Review Progress for past entries and summaries. Do not use the old
development workbook. The app refuses shared or unverified journal files.

Do not use automated tests as proof of live clearance. They intercept Google
requests. No hosted deployment or new infrastructure is required.
