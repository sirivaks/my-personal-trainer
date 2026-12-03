# Eluniva

Actual React/TypeScript application, continuing the ELU-11 validated design and logic. This branch adds a separate app; it does not replace the live legacy tracker. No deployment workflow is present.

## Start the synthetic development app

Use Node.js 22 or newer. Run `npm ci` and `npm run dev`, then open the local URL. Choose Rowan or Jules. All records in this mode are fictional and stored in this browser, scoped by synthetic identity; this is not authentication for real users. Try Home → View today's workout, Quick log → steps, Nutrition → new meal, then reload, edit, check Progress and sign out via More. The initial plan is a fixed synthetic week (7–13 December 2026), not the device's current plan.

Use `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` and `npm run e2e`. Browser tests use Playwright Chromium; install locally with `npx playwright install chromium`. Backend migrations, synthetic fixtures, isolated verification and limitations are described in [Backend](docs/backend.md).

## Application layout

- `src/domain/`: shared records, local dates, fixtures and aggregation.
- `src/data/`: per-account repository boundary, browser-local review adapter, loopback-only Supabase adapter and database types.
- `src/features/`: Fitness Atelier, calendar, preparation, training and templates; Nutrition and steps journal forms.
- `src/styles/`, `public/visuals/`: upright Bodoni Moda and DM Sans, editorial design tokens and licensed reusable image variants.
- `supabase/`: SQL migrations and local-only synthetic fixtures.
- `e2e/`: browser and data-adapter regression tests.

## Gates and next increment

Supabase is the candidate for the private pilot. Real backend use is blocked until isolated live Auth/PostgREST/Storage and device checks, recovery rehearsal, region and privacy approval. Do not configure a remote project or migrate Sheets data. No frontend secret keys, broad registration, analytics export or live integrations. This application currently permits only loopback Supabase targets. Arbitrary-week editing and validated ChatGPT plan import, content-reviewed muscle illustrations, and approved Nutrition/Progress designs are separate increments. Apple Health and native Siri/App Intents require an iOS-native boundary; manual logging stays available. Calendar and Reminders connections need distinct feasibility/permission checks.

Do not use shared-origin GitHub Pages for sign-in or sensitive pilot records. Treat Pages only as a potential public synthetic/marketing shell, subject to separate approval. GitHub's [Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) caution against sensitive transactions. See [Supabase pricing](https://supabase.com/pricing), [region choices](https://supabase.com/docs/guides/platform/regions) and [production checklist](https://supabase.com/docs/guides/deployment/going-into-prod) before hosted setup.

## Current backend: Google Sheets first

The latest ENG-002 decision supersedes the previous Supabase plan. See [private Sheets setup and data contract](docs/google-sheets.md). The development build supports synthetic browser-local mode or an explicitly configured, same-account, private Google Sheets **read** pilot. No existing workbook, health records or production site are connected. Supabase source, migrations and checks remain in the branch for later; their dedicated service CI job is paused.
