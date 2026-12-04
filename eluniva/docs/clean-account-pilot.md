# Clean account preparation

This checkpoint is an in-memory rehearsal, not account creation in Eluniva or
Google. The owner and workspace are fictional, issued by the same fixture
instance, and not connected to any account, token, workbook or browser store.
The production application does not import this rehearsal.

The first workspace contains an empty profile and a single schema header.
The existing Sheets codec verifies that decoding it yields no days, workouts,
meals, steps, custom routines or scheduled records. A profile is first
provisioned once, the same fictional owner can reopen it, and another owner,
a forged session or workspace copy, a different fixture instance, and a
disconnected session are all denied before decoding. An empty ledger cannot
prove ownership by its row contents: the fixture uses its separately bound
workspace handle, not a tenant ID asserted inside spreadsheet cells.

Before live creation can be enabled:

1. Verify and pin the existing OAuth account and environment; verify private
   app-owned workbook metadata and owner binding before reading even an empty
   journal. Keep personal and demo routes and fallback stores separate.
2. Create only a fresh app-created private workbook. Use one provisioning
   operation with retry/recovery by exact account, purpose and verified file
   metadata; refuse ambiguous discovery. Read back the environment and schema
   before using it. No personal account inherits existing demo plans or
   auto-imports a programme or meal plan.
3. Independently verify live synthetic consent, account switching, expiry or
   revocation, owner-only access, readback and reopen from both required
   devices. The in-memory rehearsal does not verify any of these Google or
   device behaviors. Do not enable personal data before explicit approval.
4. Separate editing/deletion from physical retention. A tombstone can keep a
   deleted item out of the current view while revisions or backups still
   contain it. Live recovery and the policy for physical deletion, retention,
   account closure and backup disposal remain open. Do not authorize retention
   or destructive deletion based on this rehearsal.
