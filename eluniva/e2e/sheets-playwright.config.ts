import { defineConfig } from '@playwright/test'

const readPort=5174, writePort=5175
const common={browserName:'chromium' as const,viewport:{width:390,height:844},actionTimeout:8_000,
  launchOptions:process.env.ELUNIVA_QA_CHROMIUM ? {executablePath:process.env.ELUNIVA_QA_CHROMIUM}:undefined}
const config=(port:number,write:boolean)=>({
  command:`npm run dev -- --mode eluniva-test --host 127.0.0.1 --port ${port} --strictPort`,
  url:`http://127.0.0.1:${port}`,reuseExistingServer:false,cwd:process.cwd(),
  env:{VITE_ELUNIVA_TEST_PROGRAMMES:'true',VITE_SUPABASE_URL:'',VITE_SUPABASE_PUBLISHABLE_KEY:'',VITE_SUPABASE_ANON_KEY:'',
    VITE_ELUNIVA_BACKEND:'google-sheets',VITE_GOOGLE_CLIENT_ID:'synthetic.apps.googleusercontent.com',
    VITE_ELUNIVA_SYNTHETIC_WRITES:String(write)}
})
export default defineConfig({
  testDir:'.',testMatch:'sheets.pw.ts',timeout:40_000,
  projects:[
    {name:'Sheets read-only',grepInvert:/@writes/,use:{...common,baseURL:`http://127.0.0.1:${readPort}`}},
    {name:'Sheets synthetic writes',grep:/@writes/,use:{...common,baseURL:`http://127.0.0.1:${writePort}`}},
  ],
  webServer:[config(readPort,false),config(writePort,true)],
})
