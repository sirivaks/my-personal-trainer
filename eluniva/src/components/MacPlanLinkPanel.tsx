import {useState} from 'react';
import type {LinkPreview,MacPlanLink} from '../data/macPlanLinkRepository';
import type {RepositorySnapshot} from '../data/repository';
import type {SourceKind} from '../data/macPlanLinkSources';

export function MacPlanLinkPanel({link,subject,onLinked}:{link:MacPlanLink;subject:string;onLinked:(snapshot:RepositorySnapshot)=>void}){
 const [open,setOpen]=useState(false);
 const [fitness,setFitness]=useState(false),[nutrition,setNutrition]=useState(false);
 const [preview,setPreview]=useState<LinkPreview|null>(null);
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const [creation,setCreation]=useState<'idle'|'attempted'|'ready'>('idle');
 const state=link.status(subject).kind;
 async function action(run:()=>Promise<void>,fallback:string){
  if(busy)return;
  setBusy(true);setMessage('');
  try{await run();}catch{setMessage(fallback);}
  finally{setBusy(false);}
 }
 async function choose(kind:SourceKind){
  setPreview(null);
  if(await link.pick(subject,kind))(kind==='fitness'?setFitness:setNutrition)(true);
 }
 return <section className="el-section" aria-labelledby="mac-plan-link-title">
  <h2 id="mac-plan-link-title">{state==='linked'?'Test plans linked':state==='unavailable'?'Linked plans aren’t available':'Link my plans'}</h2>
  {state==='unavailable'&&<p role="status">Nothing was loaded. Check the files or choose them again.</p>}
  {!open?<button className="secondary" type="button" onClick={()=>setOpen(true)}>{state==='linked'?'Review file links':'Link my plans'}</button>:
   <div>
    <p>Mac test only. Choose the two private test files; don’t use personal plans yet.</p>
    {state==='empty'&&!fitness&&!nutrition&&creation==='idle'&&<button type="button" className="secondary" disabled={busy}
     onClick={()=>void action(async()=>{setCreation('attempted');await link.createSynthetic(subject);setCreation('ready');},
      'The test files could not be verified. Check Drive for any test file already created before retrying.')}>Create two private test files</button>}
    {creation==='ready'&&<p role="status">Test files are ready. Use the buttons below to choose Eluniva QA Fitness Source and Eluniva QA Nutrition Source.</p>}
    <div className="row">
     <button type="button" className="secondary" disabled={busy} onClick={()=>void action(()=>choose('fitness'),'Could not select the Fitness document. Try again.')}>{fitness?'Change Fitness test document':'Choose Fitness test document'}</button>
     <button type="button" className="secondary" disabled={busy} onClick={()=>void action(()=>choose('nutrition'),'Could not select the Nutrition spreadsheet. Try again.')}>{nutrition?'Change Nutrition test spreadsheet':'Choose Nutrition test spreadsheet'}</button>
    </div>
    {!preview?<button type="button" disabled={busy||!fitness||!nutrition} onClick={()=>void action(async()=>setPreview(await link.preview(subject)),
      'Both files must be the expected private test files. No links were saved.')}>Review both test plans</button>:
     <section aria-label="Plan preview">
      <p><strong>Fitness:</strong> {preview.fitness} · starts <time dateTime={preview.startDate}>{preview.startDate}</time></p>
      <p><strong>Nutrition:</strong> {preview.nutrition}</p>
      <button type="button" disabled={busy} onClick={()=>void action(async()=>{
       const snapshot=await link.confirm(subject);setOpen(false);setPreview(null);setFitness(false);setNutrition(false);onLinked(snapshot);
      },'The links were not saved. Check the source files and review them again.')}>Confirm test links</button>
     </section>}
    <button type="button" className="secondary" disabled={busy} onClick={()=>{setOpen(false);setMessage('');}}>Cancel</button>
    {message&&<p role="alert">{message}</p>}
   </div>}
 </section>;
}
