import { describe, expect, it } from 'vitest'
import type { WorkoutLog } from '../../domain/models'
import { addDays, guideFor, logStatus, monday, parseLoad, sessionOutcome, stopBlocks, validDay } from './fitness-domain'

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
    expect(parseLoad('301')).toBeUndefined()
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
