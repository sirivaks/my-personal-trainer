import {useState} from 'react';
import type {PersonalJournalLink} from '../data/personalPlanRepository';
import type {RepositorySnapshot} from '../data/repository';

export function PersonalJournalPanel({link,subject,connection,onConnected}:{link:PersonalJournalLink;subject:string;connection:NonNullable<RepositorySnapshot['personalJournal']>;onConnected:(s:RepositorySnapshot)=>void}){
 const [confirm,setConfirm]=useState(false),[manage,setManage]=useState(false);
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
 async function act(run:()=>Promise<RepositorySnapshot|null>){
  if(busy)return;
  setBusy(true);setMessage('');
  try{const s=await run();if(s){setConfirm(false);setManage(false);onConnected(s);}}
  catch(e){setMessage(e instanceof Error&&/^(Google |A journal |Your |Could not |Choose |The |This )/.test(e.message)?e.message:'Could not verify the workbook. Check its access in Drive. No records were changed.');}
  finally{setBusy(false);}
 }
 return <section className="el-section el-personal-link" aria-labelledby="personal-journal-title">
  <h2 id="personal-journal-title">Private journal</h2>
  {connection.issue&&<p role="status">{connection.issue}</p>}
  {!link.enabled?<p>Journal access is off during read-only plan verification.</p>:<>
   <p>{connection.writable?'New entries save to your private Eluniva journal.':'Connect your private journal to save new entries.'}</p>
   {connection.archive&&<p>Earlier entries are visible. Their original workbook stays unchanged.</p>}
   {connection.writable&&!manage?<button type="button" className="secondary" onClick={()=>setManage(true)}>Manage journal connections</button>:
   <div className="el-personal-link-actions">
    <button className="secondary" type="button" disabled={busy} onClick={()=>void act(()=>link.choose(subject,'current'))}>Choose existing Eluniva journal</button>
    <button className="secondary" type="button" disabled={busy} onClick={()=>void act(()=>link.choose(subject,'archive'))}>{connection.archive?'Change earlier journal':'Connect earlier My Personal Trainer journal'}</button>
    {!connection.writable&&!confirm&&<button type="button" className="secondary" disabled={busy} onClick={()=>setConfirm(true)}>I don’t have an Eluniva journal</button>}
   </div>}
   {confirm&&<div className="el-personal-link-review"><p>Create one private Google Sheet for new Eluniva entries? It starts empty and won’t replace an earlier journal.</p><div className="el-personal-link-actions">
    <button className="el-primary" type="button" disabled={busy} onClick={()=>void act(()=>link.create(subject))}>Create my private journal</button>
    <button className="secondary" type="button" disabled={busy} onClick={()=>setConfirm(false)}>Cancel</button>
   </div></div>}
  </>}
  {message&&<p role="alert">{message}</p>}
 </section>;
}
