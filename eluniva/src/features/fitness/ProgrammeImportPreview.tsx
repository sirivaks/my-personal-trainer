import { useId, useRef, useState } from 'react'
import type { ImportedProgrammeActivation } from '../../data/importedProgrammeLocal'
import type { ImportedWorkoutTemplate } from '../../domain/programmeImport'
import { parseProgrammeImport, projectProgrammeImport } from '../../domain/programmeImport'
import { readSyntheticProgrammePackage } from '../../data/programmePackage'
import './programme-import-preview.css'

// This fixture is deliberately unrelated to any founder programme. File choice
// is separately available only in development against the simulated workbook.
const drill={kind:'session',templateId:'circuit'}
const recovery={kind:'recovery',templateId:'easy-movement'}
const rest={kind:'rest'}
const recreation={kind:'recreation'}
const programmeJson=JSON.stringify({
  schemaVersion:1,id:'harbour-practice-fixture',revision:1,name:'Harbour practice',sessionDurationCapMinutes:30,
  templates:[
    {id:'circuit',name:'Foundations circuit',steps:[
      {id:'warmup',name:'Easy walking',phase:'warmup',durationMinutes:5},
      {id:'supported-sit',name:'Chair sit-to-stand',phase:'training',durationMinutes:8,sets:2,reps:6,restSeconds:45,primaryMuscles:['Quadriceps']},
      {id:'cooldown',name:'Slow walking',phase:'cooldown',durationMinutes:4},
      {id:'stretch',name:'Gentle calf stretch',phase:'stretching',durationMinutes:2},
    ]},
    {id:'easy-movement',name:'Gentle movement',steps:[
      {id:'prepare',name:'Easy walking',phase:'warmup',durationMinutes:4},
      {id:'easy-walk',name:'Level walk',phase:'cardio',durationMinutes:12},
      {id:'slow-down',name:'Slow walking',phase:'cooldown',durationMinutes:4},
    ]},
  ],
  weeks:Array.from({length:5},(_,week)=>({days:[
    week>=2?{...drill,overrides:[{stepId:'supported-sit',reps:8}]}:drill,
    rest,recovery,rest,drill,recreation,rest,
  ]})),
})

const phaseLabels={warmup:'Warm-up',activation:'Activation',training:'Training',cardio:'Cardio',cooldown:'Cooldown',stretching:'Stretching'}
const dayLabels={session:'Training',recovery:'Recovery',rest:'Rest',recreation:'Recreation'}
const dateText=(date:string)=>new Intl.DateTimeFormat('en-GB',{
  day:'numeric',month:'short',year:'numeric',timeZone:'UTC',
}).format(new Date(date+'T12:00:00Z'))

export function ImportedProgrammeSteps({template}:{template:ImportedWorkoutTemplate}) {
  return <ol aria-label={template.name+' steps'}>{template.steps.map(step=><li key={step.id}>
    {phaseLabels[step.phase]}: {step.name} · {step.durationMinutes} min
    {step.sets!==undefined&&' · '+step.sets+' sets'}{step.reps!==undefined&&' × '+step.reps+' reps'}
    {step.loadKg!==undefined&&step.loadKg!==null&&' · '+step.loadKg+' kg planned'}{step.restSeconds!==undefined&&' · '+step.restSeconds+' s rest'}
    {step.technique&&<p>{step.technique}</p>}
  </li>)}</ol>
}
export function ProgrammeImportPreview({defaultStartDate,existingDates,active,activate,onOpenWeek,sheetsRehearsal=false}:{
  defaultStartDate:string
  existingDates:ReadonlySet<string>
  active?:ImportedProgrammeActivation
  activate?:(source:string,startDate:string)=>Promise<void>
  onOpenWeek?:(date:string)=>void
  sheetsRehearsal?:boolean
}) {
  const startId=useId()
  const [startDate,setStartDate]=useState(defaultStartDate)
  const [source,setSource]=useState<string|null>(null)
  const [reading,setReading]=useState(false)
  const [fileError,setFileError]=useState('')
  const allowFixtureFile=import.meta.env.DEV&&sheetsRehearsal&&!active&&!!activate
  const loaded=source!==null
  const sampleLoaded=source===programmeJson
  const [confirm,setConfirm]=useState(false)
  const [pending,setPending]=useState(false)
  const [failure,setFailure]=useState(false)
  const write=useRef(false)
  let problem=''
  let preview:ReturnType<typeof projectProgrammeImport>|undefined
  let programme:ReturnType<typeof parseProgrammeImport>|undefined
  if(source!==null){
    try {
      programme=parseProgrammeImport(source)
    } catch {
      problem='The fictional programme could not be validated. Nothing was saved.'
    }
    if(programme){
      try{
        preview=projectProgrammeImport(programme,startDate)
      } catch {
        problem='Choose a valid start date that leaves room for the full schedule. Nothing was saved.'
      }
    }
  }
  const collisions=preview?.filter(day=>existingDates.has(day.date))??[]
  async function confirmActivation(){
    if(!activate||active||source===null||reading||write.current||!confirm||!preview?.length||collisions.length)return
    write.current=true;setPending(true);setFailure(false)
    try{await activate(source,startDate);setConfirm(false)}
    catch{setFailure(true)}
    finally{write.current=false;setPending(false)}
  }
  return <details className="fit-programme-import">
    <summary>Try a fictional programme</summary>
    <p>Fictional sample only. {sheetsRehearsal?'This local rehearsal saves to a simulated private workbook.':'Activation saves a schedule for this demo account in this browser. Google Sheets is not connected.'} No personal files are accepted.</p>
    {active&&<section aria-label="Active fictional programme"><h3>{active.programme.name} · v{active.programme.revision}</h3>
      <p role="status">Fictional programme active from <time dateTime={active.startDate}>{dateText(active.startDate)}</time>.</p>
      {onOpenWeek&&<button type="button" className="fit-link" onClick={()=>onOpenWeek(active.startDate)}>Open imported training week</button>}
    </section>}
    <button type="button" className="fit-link" aria-expanded={sampleLoaded} aria-controls={startId+"-content"} disabled={pending||reading} onClick={()=>{setSource(sampleLoaded?null:programmeJson);setFileError('');setConfirm(false);setFailure(false)}}>{sampleLoaded?'Clear sample programme':'Load sample programme'}</button>
    {allowFixtureFile&&<div className="fit-programme-file">
      <label htmlFor={startId+'-file'}>Choose a fictional programme JSON file</label>
      <input id={startId+'-file'} type="file" accept=".json,application/json" disabled={pending||reading}
        aria-invalid={!!fileError} aria-describedby={fileError?startId+'-file-error':undefined}
        onChange={event=>{
          const file=event.currentTarget.files?.[0]
          event.currentTarget.value=''
          if(!file||write.current||reading)return
          setReading(true);setSource(null);setConfirm(false);setFailure(false);setFileError('')
          void readSyntheticProgrammePackage(file).then(result=>setSource(result.canonicalSource))
            .catch(error=>setFileError(error instanceof Error?error.message:'The fictional programme could not be read.'))
            .finally(()=>setReading(false))
        }}/>
      {reading&&<p role="status">Checking the fictional programme…</p>}
      {fileError&&<p id={startId+'-file-error'} role="alert" className="fit-error">{fileError} Nothing was saved.</p>}
      {loaded&&!sampleLoaded&&<button type="button" className="fit-link" disabled={pending||reading}
        onClick={()=>{setSource(null);setConfirm(false);setFileError('')}}>Clear chosen programme</button>}
    </div>}
    <div id={startId+"-content"} hidden={!loaded}>
    {programme&&<>
      <label htmlFor={startId}>Preview start date</label>
      <input id={startId} type="date" min="2000-01-01" max="2099-12-31" value={startDate} disabled={pending} onChange={event=>{setStartDate(event.currentTarget.value);setConfirm(false);setFailure(false)}}
        aria-invalid={!!problem} aria-describedby={problem?startId+'-error':undefined}/>
    </>}
    {problem&&<p id={startId+'-error'} role="alert" className="fit-error">{problem}</p>}
    {programme&&preview&&preview.length>0&&<section aria-label="Fictional programme preview">
      <h3>{programme.name} · v{programme.revision}</h3>
      <p aria-live="polite"><time dateTime={preview[0].date}>{dateText(preview[0].date)}</time> to <time dateTime={preview[preview.length-1].date}>{dateText(preview[preview.length-1].date)}</time></p>
      <p>Session cap: {programme.sessionDurationCapMinutes} minutes.</p>
      {!!collisions.length&&<p className="fit-note">{collisions.length} {collisions.length===1?'day overlaps':'days overlap'} with existing plans or records. Nothing will be replaced.</p>}
      {programme.weeks.map((_,index)=>{
        const week=preview.filter(day=>day.week===index+1)
        const count=(kind:keyof typeof dayLabels)=>week.filter(day=>day.kind===kind).length
        return <details key={index} className="fit-programme-week">
          <summary>Week {index+1} <span>{count('session')} training · {count('recovery')} recovery · {count('rest')} rest · {count('recreation')} recreation</span></summary>
          <ol aria-label={'Week '+(index+1)+' days'}>{week.map(day=><li key={day.occurrenceId}>
            <time dateTime={day.date}>{dateText(day.date)}</time> · {dayLabels[day.kind]}{day.template&&<details>
              <summary>{day.template.name}</summary>
              <ImportedProgrammeSteps template={day.template}/>
            </details>}
          </li>)}</ol>
        </details>
      })}
    </section>}
    {activate&&!active&&preview?.length!==undefined&&preview.length>0&&(
      confirm?<section aria-label="Confirm fictional programme">
        <p>Save this fictional schedule to this demo account? Existing plans and workout history will not be replaced.</p>
        <button type="button" className="fit-primary" disabled={pending||collisions.length>0} onClick={()=>void confirmActivation()}>Confirm fictional programme</button>
        <button type="button" className="fit-link" disabled={pending} onClick={()=>{setConfirm(false);setFailure(false)}}>Cancel fictional activation</button>
        {failure&&<p role="alert" className="fit-error">Activation could not be verified. Reload and check the active programme before trying again.</p>}
      </section>:<button type="button" className="fit-link" disabled={collisions.length>0} onClick={()=>setConfirm(true)}>Review activation</button>
    )}
    </div>
  </details>
}
