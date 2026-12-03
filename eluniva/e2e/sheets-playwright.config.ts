import { defineConfig } from '@playwright/test'

const port=5174
const baseURL=`http://127.0.0.1:${port}`
export default defineConfig({
  testDir:'.',
  testMatch:'sheets.pw.ts',
  timeout:40_000,
  use:{
    baseURL,
    browserName:'chromium',
    viewport:{width:390,height:844},
    actionTimeout:8_000,
    launchOptions:process.env.ELUNIVA_QA_CHROMIUM ? {executablePath:process.env.ELUNIVA_QA_CHROMIUM}:undefined,
  },
  webServer:{
    command:`npm run dev -- --host 127.0.0.1 --port ${port} --strictPort`,
    url:baseURL,
    reuseExistingServer:false,
    cwd:process.cwd(),
    env:{VITE_SUPABASE_URL:'',VITE_SUPABASE_PUBLISHABLE_KEY:'',VITE_SUPABASE_ANON_KEY:'',VITE_ELUNIVA_BACKEND:'google-sheets',VITE_GOOGLE_CLIENT_ID:'synthetic.apps.googleusercontent.com',VITE_GOOGLE_PICKER_API_KEY:'synthetic-browser-key',VITE_GOOGLE_PROJECT_NUMBER:'123456789012'},
  },
})
