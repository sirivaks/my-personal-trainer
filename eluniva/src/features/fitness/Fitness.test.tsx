import {renderToStaticMarkup} from 'react-dom/server'
import {describe, expect, it, vi} from 'vitest'
import {Fitness} from './Fitness'

const date='2026-12-08'
const staticView=(readOnly:boolean,initialView:'atelier'|'week'|'detail',saved=false)=>renderToStaticMarkup(
  <Fitness date={date} days={[{date,workout:'Studio strength',meal:null}]} logs={saved?[{
    id:'synthetic-id',date,name:'Studio strength',outcome:'completed',loadKg:0,
  }]:[]} readOnly={readOnly} initialView={initialView} saveWorkout={vi.fn()} removeWorkout={vi.fn()} onDateChange={vi.fn()} saveCustomWorkouts={vi.fn()}/>,
)

describe('Sheets Fitness browse mode',()=>{
  it('shows configured workout and calendar without standalone history, exercise library, or creation in read-only mode',()=>{
    const markup=staticView(true,'atelier')
    expect(markup).toContain('Training calendar')
    expect(markup).not.toContain('View history')
    expect(markup).not.toContain('Exercise library')
    expect(markup).toContain('View workout')
    expect(markup).not.toContain('Create workout')
    expect(markup).not.toContain('Adjust session')
    expect(staticView(true,'week')).toContain('Choose a training day')
  })
  it('shows planned workout details, but no start, rest or safety write actions',()=>{
    const markup=staticView(true,'detail')
    expect(markup).toContain('Studio strength')
    expect(markup).toContain('Warm-up')
    for(const action of ['Begin workout','Safety stop','Choose rest','Log low readiness'])expect(markup).not.toContain(action)
    expect(staticView(false,'detail')).toContain('Begin workout')
  })
  it('shows recorded load but not editing or deletion',()=>{
    const markup=staticView(true,'detail',true)
    expect(markup).toContain('0 kg recorded')
    expect(markup).not.toContain('Edit recorded load')
    expect(markup).not.toContain('Delete workout record')
  })
})
