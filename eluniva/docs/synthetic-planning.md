# Synthetic Fitness and Nutrition planning

The local fictional app can activate a bundled programme and save meal-planning changes for the signed-in demo account in the same browser. It does not enable personal data, accept a personal file, connect these features to Google, or rewrite the diary or workout history.

## Fitness: versioned programme JSON

The validator and calendar projection in `src/domain/programmeImport.ts` accept a user-authored v1 programme document. The hosted preview exposes only a bundled fictional sample, no general file picker. Select a civil start date to see the authored sequence shifted to that date; the first authored slot is day one, not necessarily a Monday. An explicit confirmation can activate the fictional programme once in the account’s browser-local schedule. The app rejects conflicts with existing dates, history, or safety records rather than replacing them. Approved existing basic routines remain separate. An activated template’s authored details are readable; imported workouts do not yet use the guided execution workflow.

The document provides `schemaVersion`, stable `id`, integer `revision`, `name`, `sessionDurationCapMinutes`, reusable `templates`, and `weeks`. Each authored week has seven ordered day slots. A slot is a session, rest, recovery, or recreation. A workout template is an ordered series of warm-up, activation, training, cardio, cooldown, and/or stretching steps. A slot may specify explicit overrides of a step's sets, reps, load or rest; it does not calculate or increase loads automatically. Structure, references and duration are checked, not clinical suitability.

Before enabling private Sheets or a personal import:

- Recheck fresh account identity, existing scheduled days and actuals, including stopped and historical records that cannot be replaced. Persist one immutable versioned activation, then verify readback before showing success. Exact retries must not add a second activation.
- Validate the normalized envelope against the existing Sheets event-cell and workbook bounds. Keep preview limits and storage limits distinct; stop rather than truncate a large valid programme. Sheets is not a transactional cross-device writer.
- Use the authored occurrence IDs and actual step prescriptions for guided execution. Keep programme prescription, editable working weight, and completed actuals separate. Preserve the existing pause/resume/stop and recovery boundaries.
- Check the sealed account, target workbook, redelivery, offline or failed writes, session expiry, and two-device live synthetic trial separately. No personal file before the separate privacy release.

## Nutrition: routine-based planning

A weekly configuration assigns a named menu or a flexible day per weekday. Menu recipes come from the configured small collection. The local demo supports recipe creation, editing, and deletion once menu references and swaps have been removed. Its account-bound browser-local rotation settings and swaps survive reload. A swap is scoped to one date and one meal slot. Planned meals, swaps, and consumed records are separate; no plan or swap adds to intake totals, changes history, or invents nutrition values. There is no universal weekly pattern, external meal-plan import, daily generation, or discovery feed.
