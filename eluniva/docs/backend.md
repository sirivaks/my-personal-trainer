# Eluniva local backend

No hosted project, deployment, provider account, login secrets, or real health records are required. The `supabase/seed.sql` accounts are **local-only fixtures**; no passwords are tracked. Never run that seed against a linked or hosted project.

## Start the complete local stack

Install the [Supabase CLI and a supported container runtime](https://supabase.com/docs/guides/local-development/cli/getting-started), then run the following from the project root without linking it to a hosted project:

```sh
supabase start
supabase db reset --local
supabase status
supabase gen types typescript --local > src/data/database.types.ts
```

Only set your local API URL and browser publishable key in the frontend's untracked environment file. Never copy a service-role or database key into the Vite environment. Local signup is disabled; start with the fixture emails below:

| Synthetic account | Email | User ID |
| --- | --- | --- |
| Alex | `alex@example.invalid` | `11111111-1111-4111-8111-111111111111` |
| Sam | `sam@example.invalid` | `22222222-2222-4222-8222-222222222222` |

The seed creates separate steps rows and an active 2026-12-07 week for both accounts. It assigns unknowable random passwords by default. To enable local sign-in, configure two strong ephemeral values in an untracked shell environment (do not paste them into shared logs), then run this in a `psql` session connected to **your disposable local database only**:

```sql
\getenv fixture_a ELUNIVA_FIXTURE_A_PASSWORD
\getenv fixture_b ELUNIVA_FIXTURE_B_PASSWORD
select set_config('eluniva.fixture_password_a', :'fixture_a', false) is not null;
select set_config('eluniva.fixture_password_b', :'fixture_b', false) is not null;
\i supabase/seed.sql
```

Clear the environment values when finished. Fixtures contain no real health data. Login must be tested through the actual local HTTP Auth service; tests that set PostgreSQL claims do not prove login. If the installed Auth schema no longer accepts the direct local seed, create the two synthetic users using the **local** Admin API or Studio and adjust the fixture IDs consistently. Do not turn on public signup to work around a fixture issue.

## Data and access

- Weekly plan revisions use a Monday `week_start`, IANA-style `time_zone` and seven unique date entries. The activation RPC locks per user, verifies ownership and dates, rejects stale revisions, and replaces only the active plan in that exact week. Other weeks and actual logs are unchanged. The deferred app validates domain-specific plan contents; database checks do not independently approve exercise prescriptions.
- Workout, meal and step logs are separate date-specific facts. Unknown nutrients/loads are NULL, distinct from zero. Day-level steps are unique per owner and local date. Client code should read the current row by local date and update only `steps` by its stable ID if it exists.
- Generate an idempotency UUID once per intended create and reuse it on a transport retry. Use conflict-ignore on primary ID, then reread it under the caller's account to reconcile the actual stored record; on a different UUID for the same steps date, surface the unique conflict and explicitly reconcile. Edits are separate scoped updates by ID. Keep owner, date and primary ID immutable; correct a wrong date with a deliberate delete and recreate workflow if needed.
- Personal schemas are inaccessible to anonymous clients. Each personal table enforces authenticated owner RLS and column-level insert/update grants. Draft records are editable; plan activation status is RPC-only. `created_at` is server-assigned. New tables must obtain RLS before being exposed.
- Optional JSON backups use private Storage bucket `private-exports` and owner-prefix paths `<uid>/<file>.json`. No anonymous, cross-owner or overwrite policy is enabled. Export generation, restore, deletion retention and real-data transfer are separate implementation/review gates. Browser-only demo data is not uploaded.
- Workout templates have a separate owner-scoped table for named exercise sequences. Workout observations keep optional exercise actuals separately; editing a template does not rewrite logs. Scheduled versions are immutable and unique per owner/date; deleting a template leaves its existing snapshots intact. A recorded safety stop cannot be edited; subsequent non-stop exercise logs for that day are refused while that stop exists. Explicit deletion for data correction remains separate. Do not send real health fields to external services during local verification.

## Tests and limits

On a seeded local Supabase database run `psql -v ON_ERROR_STOP=1 -f supabase/tests/isolation.sql` using local connection parameters from `supabase status` (not hosted credentials). This performs role claims and CRUD/activation assertions in a rollback transaction; it still does not exercise HTTP sign-in or session change.

When the stack runtime is unavailable, the same migration and assertions can run against an embedded PostgreSQL engine:

```sh
TEST_DEPS="$(mktemp -d)"
npm install --prefix "$TEST_DEPS" @electric-sql/pglite@0.6.1
NODE_PATH="$TEST_DEPS/node_modules" node supabase/tests/run-pglite.cjs
```

The embedded checks passed using real PostgreSQL with minimal Auth/Storage compatibility schemas, including applying the actual seed twice. The experimental native CLI was also attempted but its PostgreSQL 17 service artifact did not download on the development computer. Supabase service wiring, JWT issuance, password sign-in, browser session isolation, actual object uploads, concurrent requests and matching the configured PostgreSQL major version are not proven by this run. Validate these on a disposable local stack before deciding on a hosted project, origin, region, export/restore policy or real-data pilot.
