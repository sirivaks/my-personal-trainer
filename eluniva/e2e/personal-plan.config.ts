import {defineConfig} from '@playwright/test';
const origin='http://localhost:5173';
export default defineConfig({
 testDir:'.',testMatch:'personal-plan.pw.ts',timeout:45000,
 use:{baseURL:origin,browserName:'chromium',viewport:{width:390,height:844},
  launchOptions:process.env.ELUNIVA_QA_CHROMIUM?{executablePath:process.env.ELUNIVA_QA_CHROMIUM}:undefined},
 webServer:{command:'npm run dev -- --host localhost --port 5173 --strictPort',url:origin,reuseExistingServer:false,env:{
  VITE_GOOGLE_CLIENT_ID:'111111111111-automationonlyclient.apps.googleusercontent.com',
  VITE_ELUNIVA_PICKER_BROWSER_KEY:'AIzaAutomationOnlyBrowserKey1234',
  VITE_ELUNIVA_OWNER_EMAIL:'owner@example.test',
  VITE_ELUNIVA_PERSONAL_APPROVAL:process.env.ELUNIVA_AUTOMATED_LEVEL==='preview'?'preview':'cleared',
 }}
});
