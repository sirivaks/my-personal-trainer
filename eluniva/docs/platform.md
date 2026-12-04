# Platform direction

Eluniva ships the existing mobile-first React/TypeScript web app first. Native iOS is the intended long-term product platform; a future React Native/Expo client should reuse the shared foundation. This does not start native development or change the web pilot. Private Google Sheets stays first; Supabase remains deferred.

- Share the TypeScript domain (models, date and progress helpers, workout rules, meal and steps validation), stable IDs and date semantics. The existing typecheck also checks these files without DOM or Vite types.
- Compose storage and session access using the interfaces in `src/domain/ports.ts`. Google sign-in, Sheets consent, workbook selection/creation and browser storage stay behind the web adapter. A native client must implement its own authorization and secure credential storage; never transplant browser sessions or tokens.
- Keep visual primitives (palette, typography roles, spacing, original asset IDs, licenses and fallbacks) independent of CSS. Share source design values and licensed imagery, not React DOM markup or browser font loading. Extract portable token values alongside approved design work, without restyling the current app.
- Keep manual logging available. Later, add permission-scoped device adapters for Apple Health / HealthKit, Siri / App Intents and other native integrations as needed; no native SDKs in the shared core. Confirm entitlements, permission design, and synthetic device tests before any real data access.

A shared workspace package and the native client are deferred until they have a second consumer. Nothing here authorizes deployment, spend, or personal-data connection.
