import { defineConfig } from '@playwright/test'
const port = 5173
const preview = process.env.ELUNIVA_QA_URL
const baseURL = preview || `http://127.0.0.1:${port}`
export default defineConfig({
  testDir: '.',
  testMatch: process.env.ELUNIVA_QA_BACKEND ? 'supabase.pw.ts' : ['app.pw.ts','home-context.pw.ts','workout-recovery.pw.ts','nutrition.pw.ts','programme-import.pw.ts','fitness-landing.pw.ts','first-use.pw.ts'],
  timeout: 90_000,
  fullyParallel: false,
  use: {
    baseURL,
    browserName: 'chromium',
    actionTimeout: 8_000,
    launchOptions: process.env.ELUNIVA_QA_CHROMIUM ? { executablePath: process.env.ELUNIVA_QA_CHROMIUM } : undefined,
    viewport: { width: 390, height: 844 },
    reducedMotion: 'reduce',
  },
  webServer: preview ? undefined : {
    command: `npm run dev -- --mode eluniva-test --host 127.0.0.1 --port ${port} --strictPort`,
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    cwd: process.cwd(),
    env: { VITE_ELUNIVA_TEST_PROGRAMMES:'true', VITE_SUPABASE_URL: process.env.ELUNIVA_QA_BACKEND ? (process.env.VITE_SUPABASE_URL ?? '') : '', VITE_SUPABASE_PUBLISHABLE_KEY: process.env.ELUNIVA_QA_BACKEND ? (process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '') : '' },
  },
})
