# Verify private plan retrieval on Mac

This is a local security check with **fictional plans only**, not the personal release. Keep your current Google project, client and ignored `.env.local`. Do not use the hosted review, add a new OAuth origin, enter personal records, or share screenshots containing workbook or account details.

1. In the same Mac checkout used for the first Google test, run `git status --short --branch`. If the checkout is clean, update the existing `eluniva/app-foundation` branch and enter `eluniva`. Start the verified plan-test build with the following overrides, leaving `.env.local` unchanged:

   ```sh
   git switch eluniva/app-foundation
   git pull --ff-only
   cd eluniva
   npm ci
   VITE_ELUNIVA_BACKEND=google-sheets VITE_ELUNIVA_LIVE_SYNTHETIC_PLAN_QA=true VITE_ELUNIVA_SYNTHETIC_WRITES=false VITE_ELUNIVA_PLAN_REHEARSAL=false npm run dev -- --host localhost --port 5173 --strictPort
   ```

2. In Chrome open **http://localhost:5173**. Choose **Connect Google** using the same authorized account. If asked, choose **Create fictional plan workbook** once. Google Drive should show a separate **Eluniva Live Synthetic Plan QA** workbook, with **General access: Restricted**. Do not use the earlier test spreadsheet or change permissions.
3. On the app’s fixed test date (7 December 2026), confirm Home and Fitness show **Lantern circuit**. In Nutrition, open **Planned meals** and look for **Orchard QA menu** and **Fictional grain bowl**. Open **Fictional plan targets** to check the fictional 2020 kcal target. No entry should appear in the food journal from viewing the plan.
4. Open a new Chrome profile (or a fresh Incognito window), open the same address, and connect the same Google account. Both plans should reappear without offering setup again. Close this test window when done.
5. If there is another account already authorized for this test, connect it in a separate profile. It must not show the first account’s plans. Do not create a workbook for the second account in this check. If no second account is available, leave the isolation result pending.

Report only whether setup, Restricted sharing, reconnection, and second-account isolation passed. If the app cannot verify the workbook, stop rather than creating it again, editing it, or changing Drive permissions. Send the visible error without account identifiers, file identifiers, data, or credentials.

This Mac check does not establish on-device iPhone retrieval, live recovery/retention, or real-data readiness. A full refresh is expected to require **Connect Google** again, but it should not require plan setup again.
