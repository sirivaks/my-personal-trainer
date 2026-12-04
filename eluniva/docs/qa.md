# Eluniva vertical slice QA

Scope: synthetic data only. Local demo isolation, a rendered browser smoke, and live Supabase RLS are three separate checks. Passing one does not verify either of the others.

| Gate | Acceptance |
| --- | --- |
| Session isolation | Synthetic A can create and reload steps, meal and workout records. Synthetic B cannot see A's data. Changing sessions or signing out removes A's content immediately. Returning to A preserves A's records. |
| Workout safety | After a safety stop, Start/Resume/Complete are not offered; the stopped state survives reload and appears on Home and Progress where appropriate. |
| Nutrition and steps | Zero and unknown remain distinguishable. Edit an existing record without creating another; reload and confirm new value and summary. Missing steps are not assumed zero. |
| Mobile and type | At 320px and 390px no viewport-wide horizontal overflow, with usable controls and 44px primary hit areas. Repeat core routes at 200% text. Inspect computed typography across views, modes and interactive states: upright only, no italic or oblique. Physical iOS and screen-reader testing are separate. |
| Supabase RLS | On an approved disposable environment, two distinct synthetic authenticated identities each read/write their own rows, cannot read or mutate the other's rows, and cannot insert rows attributed to the other; anonymous users cannot access personal rows. Retain sanitized evidence and never log keys or tokens. Use the backend's SQL policy suite separately from UI checks. |

Founder references: [DES-003 upright typography rule](https://chatgpt.com/space/page_85faaa23157c8191b59db5d1d04aa43b), [Product baseline](https://chatgpt.com/space/page_0dba96231ee481919a6b2de3304c3507), [Command Centre](https://chatgpt.com/space/page_c54373ae083881918556c561dcae75c0).

No real accounts, data or release approvals are covered here.

## How to run

1. Start the Vite app in synthetic demo mode on port 5173 with no live project credentials in the environment.
2. With Playwright and Chromium installed, run `npm run e2e` from the app root. To use an already approved private preview URL, set `ELUNIVA_QA_URL`; never target a production or real-account environment with this test.
3. Run the backend suite documented under `supabase/` separately using synthetic identities. An in-process PostgreSQL policy result, if used, should be reported as SQL policy evidence only, not as a live Supabase Auth test.

Implementation mandate: [Actual development and Supabase evaluation](https://chatgpt.com/space/page_4166d09365308191a828d1e1470f8004). The current local seed's date is fixed to 7 December 2026 for reproducible tests; it does not test real calendar rollover.

## Executed evidence

- `node e2e/local-repository.mjs`: passed against the actual app repository through Vite with an in-memory Storage adapter. Verified two synthetic identities, stable edit/delete/readback, preserved zero versus unknown, session boundaries and sign-out. This is not a security boundary for browser-local data and is not evidence of Supabase RLS.
- Chromium 143 real browser, app served by Vite on loopback: synthetic Rowan and Jules vertical slice passed. Verified seven seeded training days, optional workout load, safety stop after reload with no restart, steps, meal zero/unknown and portion edit, Progress, sign-out and per-identity UI separation. No page errors or outbound HTTP requests during the tested flows. Initial Home bottom-action obstruction at 390px was reproduced and passed after shell padding change.
- Weekly plan creation/import/activation is not covered by the seeded-week smoke. SQL RLS results are distinct from the local browser results. Full accessibility audit, physical iPhone and a live Supabase Auth lifecycle remain separate gates.
