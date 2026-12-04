import {useState} from 'react';
import type {PersonalPlanLink,PersonalPlanPreview} from '../data/personalPlanRepository';
import type {RepositorySnapshot} from '../data/repository';
import type {SourceKind} from '../data/macPlanLinkSources';

const weekStart=(today:string)=>{
 const d=new Date(today+'T12:00Z');
 d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7));
 return d.toISOString().slice(0,10);
};
export function PersonalPlanLinkPanel({link,subject,today,onLinked}:{link:PersonalPlanLink;subject:string;today:string;onLinked:(s:RepositorySnapshot)=>void}){
 const [open,setOpen]=useState(false),[fitness,setFitness]=useState(false),[nutrition,setNutrition]=useState(false);
 const [preview,setPreview]=useState<PersonalPlanPreview|null>(null),[start,setStart]=useState(()=>weekStart(today));
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const state=link.status(subject);
 async function act(action:()=>Promise<void>){
  if(busy)return;
  setBusy(true);setMessage('');
  try{await action();}catch(error){setMessage(error instanceof Error?error.message:'Could not open these plans. Try again.');}
  finally{setBusy(false);}
 }
 const choose=(kind:SourceKind)=>act(async()=>{
  setPreview(null);
  if(await link.pick(subject,kind))(kind==='fitness'?setFitness:setNutrition)(true);
 });
 const dateValid=/^20\d\d-\d\d-\d\d$/.test(start)&&new Date(start+'T12:00Z').getUTCDay()===1;
 const linked=state.kind==='linked', unavailable=state.kind==='unavailable';
 return <section id="personal-plan-link" className="el-section el-personal-link" aria-labelledby="personal-link-title">
  <h2 id="personal-link-title">{linked?'Your plans are connected':unavailable&&link.previewAllowed?'Your plans couldn’t be opened':'Link your plans'}</h2>
  {!link.previewAllowed?<p>Plan linking is waiting for access verification. Your files have not been opened.</p>:
  !open?<><p>{unavailable?(state.message??'Check the file permissions in Drive or choose your original files again.'):linked?'Eluniva reopens your connected plans when you sign in.':'Choose your existing Fitness document and Nutrition spreadsheet. The originals stay unchanged.'}</p><button type="button" className={linked?'secondary':'el-primary'} onClick={()=>setOpen(true)}>{linked?'Manage plan connections':unavailable?'Choose files again':'Choose your files'}</button></>:
  <>
   {!link.activationApproved&&<p>Read-only verification. Reviewing your files won’t activate them or save their links.</p>}
   <div className="el-personal-link-files">
    <div><strong>Fitness document</strong><button type="button" className="secondary" disabled={busy} onClick={()=>void choose('fitness')}>{fitness?'Change Fitness document':'Choose Fitness document'}</button></div>
    <div><strong>Nutrition spreadsheet</strong><button type="button" className="secondary" disabled={busy} onClick={()=>void choose('nutrition')}>{nutrition?'Change Nutrition spreadsheet':'Choose Nutrition spreadsheet'}</button></div>
   </div>
   <label className="el-personal-link-date">Training week starts
    <input type="date" value={start} disabled={busy} onChange={e=>{setStart(e.currentTarget.value);setPreview(null);}}/>
   </label>
   {!dateValid&&<p>Choose a Monday.</p>}
   {preview&&<section aria-label="Private plan preview" className="el-personal-link-review">
    <p><strong>{preview.fitness}</strong><br/>Starts <time dateTime={preview.startDate}>{preview.startDate}</time>{preview.workout&&<> · {preview.workout}</>}</p>
    <p><strong>{preview.nutrition}</strong></p>
    {preview.meals&&preview.meals.length>0&&<ul>{preview.meals.map((meal,i)=><li key={i}>{meal.name}{meal.portion?' · '+meal.portion:''}</li>)}</ul>}
   </section>}
   <div className="el-personal-link-actions">
    {preview?(link.activationApproved?<button type="button" className="el-primary" disabled={busy} onClick={()=>void act(async()=>{
     const snapshot=await link.confirm(subject);setOpen(false);setPreview(null);setFitness(false);setNutrition(false);onLinked(snapshot);
    })}>Activate plans</button>:<p role="status">Read-only review complete. No plan was activated.</p>):
    <button type="button" className="el-primary" disabled={busy||!fitness||!nutrition||!dateValid} onClick={()=>void act(async()=>setPreview(await link.preview(subject,start)))}>Review both plans</button>}
    <button type="button" className="secondary" disabled={busy} onClick={()=>{link.cancel(subject);setFitness(false);setNutrition(false);setPreview(null);setOpen(false);setMessage('');}}>Cancel</button>
   </div>
   {message&&<p role="alert">{message}</p>}
  </>}
 </section>;
}
