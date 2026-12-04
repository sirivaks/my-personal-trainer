import {useRef,useState} from 'react';
import type {PersonalPlanLink,PersonalPlanPreview} from '../data/personalPlanRepository';
import type {RepositorySnapshot} from '../data/repository';
import type {SourceKind} from '../data/macPlanLinkSources';

import {isNativePlanDate} from '../data/nativeFitnessSchedule';
const shortDate=(date:string)=>new Intl.DateTimeFormat(undefined,{weekday:'short',month:'short',day:'numeric',timeZone:'UTC'}).format(new Date(date+'T12:00Z'));
type PlanAction='fitness'|'nutrition'|'review'|'activate';
const pendingCopy:Record<PlanAction,string>={
 fitness:'Waiting for your Fitness document in Google Picker.',
 nutrition:'Waiting for your Nutrition spreadsheet in Google Picker.',
 review:'Opening both plans. Eluniva is checking Google Drive access and reading your files.',
 activate:'Rechecking both files before saving your connections.',
};
function explainError(error:unknown,action:PlanAction){
 const message=error instanceof Error?error.message:'';
 if(/expired|sign in again|access changed|approved Google account again|session ended/i.test(message))
  return 'Google access expired or changed. Sign in again, then choose both original files.';
 if(/owner.only|permission|sharing|not a verified owner/i.test(message))
  return 'Google could not confirm owner-only access. Check sharing on the original files in Drive, then choose both files again.';
 if(/Fitness document format/i.test(message))
  return 'Eluniva could not read the Fitness document’s layout. Choose your original approved Google Doc and retry.';
 if(/Nutrition spreadsheet.*(?:format|layout)|Nutrition workbook.*(?:format|layout|tabs|size)|Nutrition (?:format|layout)/i.test(message))
  return 'Eluniva could not read the Nutrition spreadsheet’s layout. Choose your original approved Google Sheet and retry.';
 if(/changed during reading|linked files changed|source changed|review both plans before/i.test(message))
  return 'A file changed while Eluniva was checking it. Review both plans again before activating.';
 if(/could not (?:be reached|open the selected file)|network|timed? out|timeout/i.test(message))
  return 'Google did not finish opening your files. Check your connection and select Review both plans again.';
 if(/local storage|could not save your file/i.test(message))
  return 'This browser could not remember the connections. Allow local storage for this app, then review both plans again.';
 if(action==='fitness'||action==='nutrition')
  return 'Google Picker did not return a usable file. Open the chooser again and select the original.';
 return action==='activate'
  ? 'Eluniva could not activate the plans. Review both files again before retrying.'
  : 'Eluniva could not open both plans. Try Review both plans again, or choose the original files again if it keeps failing.';
}
export function PersonalPlanLinkPanel({link,subject,today,onLinked}:{link:PersonalPlanLink;subject:string;today:string;onLinked:(s:RepositorySnapshot)=>void}){
 const [open,setOpen]=useState(false),[fitness,setFitness]=useState(false),[nutrition,setNutrition]=useState(false);
 const [preview,setPreview]=useState<PersonalPlanPreview|null>(null),[start,setStart]=useState(today);
 const [operation,setOperation]=useState<PlanAction|null>(null),[message,setMessage]=useState('');
 const pending=useRef(false);
 const busy=operation!==null;
 const state=link.status(subject);
 async function act(kind:PlanAction,run:()=>Promise<void>){
  if(pending.current)return;
  pending.current=true;setOperation(kind);setMessage('');
  try{await run();}
  catch(error){if(kind==='activate')setPreview(null);setMessage(explainError(error,kind));}
  finally{pending.current=false;setOperation(null);}
 }
 const choose=(kind:SourceKind)=>act(kind,async()=>{
  setPreview(null);
  if(await link.pick(subject,kind))(kind==='fitness'?setFitness:setNutrition)(true);
 });
 const dateValid=isNativePlanDate(start);
 const linked=state.kind==='linked', unavailable=state.kind==='unavailable';
 return <section id="personal-plan-link" className="el-section el-personal-link" aria-labelledby="personal-link-title">
  <h2 id="personal-link-title">{linked?'Your plans are connected':unavailable&&link.previewAllowed?'Your plans couldn’t be opened':'Link your plans'}</h2>
  {!link.previewAllowed?<p>Plan linking is waiting for access verification. Your files have not been opened.</p>:
  !open?<><p>{unavailable?(state.message??'Check the file permissions in Drive or choose your original files again.'):linked?'Eluniva reopens your connected plans when you sign in.':'Choose your existing Fitness document and Nutrition spreadsheet. The originals stay unchanged.'}</p><button type="button" className={linked?'secondary':'el-primary'} onClick={()=>{setStart(state.startDate??today);setOpen(true);}}>{linked?'Manage plan connections':unavailable?'Choose files again':'Choose your files'}</button></>:
  <>
   {!link.activationApproved&&<p>Read-only verification. Reviewing your files won’t activate them or save their links.</p>}
   <div className="el-personal-link-files">
    <div><strong>Fitness document</strong><button type="button" className="secondary" disabled={busy} onClick={()=>void choose('fitness')}>{fitness?'Change Fitness document':'Choose Fitness document'}</button></div>
    <div><strong>Nutrition spreadsheet</strong><button type="button" className="secondary" disabled={busy} onClick={()=>void choose('nutrition')}>{nutrition?'Change Nutrition spreadsheet':'Choose Nutrition spreadsheet'}</button></div>
   </div>
   <label className="el-personal-link-date">Programme start date
    <input type="date" value={start} disabled={busy} onChange={e=>{setStart(e.currentTarget.value);setPreview(null);setMessage('');}}/>
   </label>
   {!dateValid&&<p>Choose a valid date.</p>}
   <div role="status" aria-atomic="true"><p hidden={!operation&&!preview}>{operation?pendingCopy[operation]:preview?(link.activationApproved?'Both plans opened. Review the details before activating.':'Read-only review complete. No plan was activated.'):''}</p></div>
   {message&&<p role="alert">{message}</p>}
   {preview&&<section aria-label="Private plan preview" className="el-personal-link-review">
    <p><strong>{preview.fitness}</strong><br/>Starts <time dateTime={preview.startDate}>{preview.startDate}</time>{preview.workout&&<> · {preview.workout}</>}</p>
    {preview.week&&<details><summary>See the first training week</summary><ul>{preview.week.map(day=><li key={day.date}><time dateTime={day.date}>{shortDate(day.date)}</time> · {day.label}</li>)}</ul></details>}
    <p><strong>{preview.nutrition}</strong></p>
    {preview.meals&&preview.meals.length>0&&<ul>{preview.meals.map((meal,i)=><li key={i}>{meal.name}{meal.portion?' · '+meal.portion:''}</li>)}</ul>}
   </section>}
   <div className="el-personal-link-actions">
    {preview?(link.activationApproved?<button type="button" className="el-primary" disabled={busy} onClick={()=>void act('activate',async()=>{
     const snapshot=await link.confirm(subject);setOpen(false);setPreview(null);setFitness(false);setNutrition(false);onLinked(snapshot);
    })}>Activate plans</button>:null):
    <button type="button" className="el-primary" disabled={busy||!fitness||!nutrition||!dateValid} onClick={()=>void act('review',async()=>setPreview(await link.preview(subject,start)))}>Review both plans</button>}
    <button type="button" className="secondary" disabled={busy} onClick={()=>{try{link.cancel(subject);}catch{/* An expired session has already dropped its temporary selection. */}setFitness(false);setNutrition(false);setPreview(null);setOpen(false);setMessage('');}}>Cancel</button>
   </div>
  </>}
 </section>;
}
