import { defineConfig } from '@playwright/test'

const origin='http://127.0.0.1:5175'
export default defineConfig({
  testDir:'.',testMatch:'sheets-plan-pilot.pw.ts',timeout:60000,
  use:{baseURL:origin,browserName:'chromium',viewport:{width:390,height:844},actionTimeout:8000,
    launchOptions:process.env.ELUNIVA_QA_CHROMIUM?{executablePath:process.env.ELUNIVA_QA_CHROMIUM}:undefined},
  webServer:process.env.ELUNIVA_PLAN_QA_USE_EXISTING==='1'?undefined:{
    command:'npm run dev -- --mode eluniva-test --host 127.0.0.1 --port 5175 --strictPort',
    url:origin,reuseExistingServer:false,cwd:process.cwd(),env:{
      VITE_ELUNIVA_BACKEND:'google-sheets',VITE_GOOGLE_CLIENT_ID:'synthetic.apps.googleusercontent.com',
      VITE_ELUNIVA_SYNTHETIC_WRITES:'true',VITE_ELUNIVA_PLAN_REHEARSAL:'true'
    }
  }
})
