import {defineConfig} from '@playwright/test';

const origin='http://localhost:5173';
export default defineConfig({
  testDir:'.',testMatch:'mac-plan-link.pw.ts',timeout:45_000,
  use:{baseURL:origin,browserName:'chromium',viewport:{width:390,height:844},actionTimeout:8000,
    launchOptions:process.env.ELUNIVA_QA_CHROMIUM?{executablePath:process.env.ELUNIVA_QA_CHROMIUM}:undefined},
  webServer:{
    command:'npm run dev -- --mode eluniva-test --host localhost --port 5173 --strictPort',
    url:origin,reuseExistingServer:false,cwd:process.cwd(),env:{
      VITE_ELUNIVA_BACKEND:'google-sheets',VITE_GOOGLE_CLIENT_ID:'111111111111-fictionalclientid.apps.googleusercontent.com',
      VITE_ELUNIVA_MAC_PLAN_LINK_QA:'true',VITE_ELUNIVA_PICKER_BROWSER_KEY:'AIzaSyntheticBrowserKeyNotReal1234',VITE_ELUNIVA_SYNTHETIC_WRITES:'false',VITE_ELUNIVA_PLAN_REHEARSAL:'false',
    }
  }
});
