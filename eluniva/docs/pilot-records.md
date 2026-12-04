# ELU-27 synthetic record persistence

These checks exercise the existing append-only Sheets adapter with a simulated
transport. They do not authorize an existing Google account, connect real data,
create a normal personal workbook, or prove live Google behavior.

| Record | Tested operations and constraints |
| --- | --- |
| Programme | Activate the fixed, versioned pilot fixture; reconnect and verify the same version and existing dated plan. Arbitrary personal programme authoring is outside this fixture. |
| Workout history | Save partial actuals, reconnect, edit with the same ID and original date, and reject duplicate submissions. Deletion hides eligible records in the snapshot. Stopped records and their partial actuals are immutable; no completion can bypass a same-day stop. |
| Food | Existing tests exercise create, update, delete and replay handling; optional nutrition source and range details have independent codec coverage. |
| Steps | Create explicit zero, edit under the original ID, and reject a duplicate dated entry. |
| Templates and scheduled workouts | Create, edit and remove a reusable template. A scheduled copy retains its original exercise snapshot when the template subsequently changes or is removed. This slice does not edit or delete scheduled copies. |
| Measurements and preferences | Isolated validators accept only well-formed, explicitly synthetic fixture records. There is no workbook persistence, capture UI or personal-mode integration for these schemas. Preferences are separate from dated measurements; their production field inventory and units require review before integration. |

Once a stable record ID is tombstoned, a later stale draft cannot recreate it
in the same Sheets ledger. An intentional new record uses a new ID. This does
not change physical retention: the workbook still contains historic revisions,
while the current snapshot filters the deleted record. Choosing a retention or
restore policy requires separate approval. Older ledgers continue to decode
under the existing compatibility rules.

Open validation: live two-account/two-device Google consent and persistence;
pilot workbook and advanced workout authoring; a fresh-workbook recovery
exercise; and review of input caps before real use (the current Fitness UI
permits 0–999 actual sets, but the Sheets codec accepts up to 50).
