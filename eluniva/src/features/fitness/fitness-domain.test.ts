import { describe, expect, it } from 'vitest'
import type { WorkoutLog } from '../../domain/models'
import { addDays, guideFor, logStatus, monday, parseLoad, previousExerciseActual, sessionOutcome, stopBlocks, validDay } from './fitness-domain'

describe('Fitness selection, log semantics and guards', () => {
  it('anchors weeks to Monday and does not mix selected date with today', () => {
    expect(monday('2026-12-13')).toBe('2026-12-07')
    expect(addDays('2026-12-28',7)).toBe('2027-01-04')
    expect(validDay('2026-02-29')).toBe(false)
    expect(validDay('2028-02-29')).toBe(true)
  })
  it('keeps omitted loads separate from explicit zero', () => {
    expect(parseLoad('')).toBeNull()
    expect(parseLoad('0')).toBe(0)
    expect(parseLoad('12.5')).toBe(12.5)
    expect(parseLoad('500')).toBe(500)
    expect(parseLoad('500.1')).toBeUndefined()
    expect(parseLoad('-1')).toBeUndefined()
  })
  it('degrades gracefully when an exercise is not in the vetted guide catalogue', () => {
    expect(guideFor('A custom routine')).toBeNull()
    expect(guideFor('Lower body strength')?.shortLength).toBeLessThan(guideFor('Lower body strength')!.length)
    expect(guideFor('Mobility session')?.movements).toHaveLength(1)
  })
  it('distinguishes a stopped workout, a pending stop, intentional rest and missing plan', () => {
    const log:WorkoutLog={id:'demo',date:'2026-12-07',name:'Lower body strength',outcome:'stopped',loadKg:null}
    expect(stopBlocks(log,false)).toBe(true)
    expect(stopBlocks(undefined,true)).toBe(true)
    expect(stopBlocks(undefined,false)).toBe(false)
    expect(logStatus(log,true,true)).toBe('Stopped')
    expect(logStatus(undefined,false,true)).toBe('Rest')
    expect(logStatus(undefined,false,false)).toBe('No plan')
  })
  it('does not treat a shortened workout or skipped exercise as as-planned completion', () => {
    expect(sessionOutcome(true,{})).toBe('modified')
    expect(sessionOutcome(false,{'chair-squat':'skipped'})).toBe('modified')
    expect(sessionOutcome(false,{})).toBe('completed')
  })
})

describe('Comparable previous exercise records', () => {
  const actual={name:'Chair squat',sets:2,reps:8,loadKg:0}
  const record=(date:string,patch:Partial<WorkoutLog>={}):WorkoutLog=>({
    id:date,date,name:'Lower body strength',outcome:'completed',loadKg:null,exercises:[actual],...patch,
  })
  it('selects an earlier completed exercise for the same session name and preserves zero load', () => {
    const list=[
      record('2026-12-10',{outcome:'modified'}),
      record('2026-12-09',{name:'Morning strength'}),
      record('2026-12-11'),
      record('2026-12-08'),
      record('2026-12-07'),
    ]
    expect(previousExerciseActual(list,'2026-12-11','Lower body strength',' chair SQUAT ')).toEqual({date:'2026-12-08',actual})
  })
  it('does not treat omitted or ambiguous records as comparable', () => {
    const list=[
      record('2026-12-09',{exercises:[]}),
      record('2026-12-08',{exercises:[actual,actual]}),
      record('2026-12-07',{exercises:[{...actual,sets:null,reps:null,loadKg:null}]}),
      record('2026-12-06'),record('2026-12-06',{id:'another-on-same-day'}),
    ]
    expect(previousExerciseActual(list,'2026-12-11','Lower body strength','Chair squat')).toBeUndefined()
  })
})
