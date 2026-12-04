import {createRoot} from 'react-dom/client';
import {App} from './App';
import {openPersonalPlanRepository} from './data/personalPlanRepository';
import './styles/index.css';
import './components/shell.css';
const target=document.getElementById('root')!;
const root=createRoot(target);
async function start(){
 try{
  // Test infrastructure is a separate Vite mode used only by automated suites.
  if(import.meta.env.DEV&&import.meta.env.MODE==='eluniva-test'){
   const {openRepository}=await import('./data/repository');
   root.render(<App repo={openRepository()}/>);return;
  }
  const clientId=import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim();
  const pickerKey=import.meta.env.VITE_ELUNIVA_PICKER_BROWSER_KEY?.trim();
  const ownerEmail=import.meta.env.VITE_ELUNIVA_OWNER_EMAIL?.trim();
  if(!clientId||!pickerKey||!ownerEmail)throw new Error('Connection setup incomplete.');
  const level=import.meta.env.VITE_ELUNIVA_PERSONAL_APPROVAL;
  root.render(<App repo={openPersonalPlanRepository(clientId,pickerKey,ownerEmail,level==='cleared',level==='preview')}/>);
 }catch{
  root.render(<main className="el-journal-shell"><section className="el-section"><h1>Eluniva</h1><p role="alert">Connect Eluniva to Google in your Mac configuration, then reopen it. No records have been opened.</p></section></main>);
 }
}
void start();
