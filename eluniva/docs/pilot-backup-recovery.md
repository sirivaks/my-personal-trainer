# PILOT-09: Synthetic backup and recovery
     
## What an export contains

The current private Sheets pilot exports version 1 JSON: an export time and the active dated journal, workout history, food logs, steps, workout templates, scheduled workouts and active programme when present. It excludes Google credentials, workbook identifiers and ledger revisions. This is an active-record snapshot, not an audit history, encrypted backup or proof that another copy does not exist. Deleted entries are omitted from exports but the original Sheets ledger still retains tombstones and prior payloads. A logical delete is not physical erasure.

## Verify an isolated synthetic backup

1. Use a restricted synthetic write workbook only. Create clearly fictional examples before using **More → Export synthetic records**. Do not import or copy an actual health workbook.
2. Keep the original synthetic workbook unchanged. The `rehearseSyntheticSnapshot` helper in `src/data/syntheticRecovery.ts` accepts the export JSON as text and verifies a round trip through the app's Sheets event codec in a new in-memory journal. It cannot connect to an account, write data or change the original export. Recovery output is a typed in-memory snapshot plus record counts and programme status. Do not log recovered record contents.
3. Run the rehearsals with `npx vitest run src/data/syntheticRecovery.test.ts`. These exercise a blank export, programme dates, stable IDs, stop outcome, explicit zero, null and nutrient detail, plus rejection of malformed or conflicting exports. A range retains both ends and its source. A synthetic export created by Google's live APIs remains a separate acceptance case.

The export does not identify its originating account or prove that input is synthetic. Supply only a known fictional export. Duplicate IDs, incompatible versions and invalid dates fail closed. Recovery uses a fresh fixture journal rather than merging or replaying into the live ledger, so it does not revive records omitted from the export. Dates derived deterministically from programme activation are checked and regenerated from that activation, rather than copied back as manually scheduled records.

## Release boundaries

Live interruption recovery is reconnect/readback, not unconfirmed retries or overwriting the Google Sheet. A production restore workflow must separately verify the account and target, review a proposed change, define handling of revisions and untombstoning, keep the original unchanged, and prove the resulting write and readback on a restricted synthetic destination. A same-account backup is not independent protection against account loss. Decide retention and backup storage before any real-data work; no personal account, live restore, new sharing, retention change or physical-erasure operation is enabled here.
