import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { addDays, monday, validDay } from './fitness-domain'
import './month-picker.css'

const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const monthStart = (date: string) => date.slice(0, 7) + '-01'
const iso = (date: Date) => date.toISOString().slice(0, 10)
const asDate = (date: string) => new Date(date + 'T12:00:00Z')
const monthName = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const dayName = new Intl.DateTimeFormat('en-GB', {
  weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
})

export const trainingDayMark = (status: string) =>
  ({ Planned: '•', Rest: '○', Recovery: '○', Recreation: '◇', Completed: '✓', Modified: '~', Stopped: '!', 'Recovery chosen': '○',
    Skipped: '–', 'Ended early': '–', 'No plan': '–' } as Record<string, string>)[status] ?? '–'

function moveMonth(day: string, amount: number) {
  const next = asDate(monthStart(day))
  next.setUTCMonth(next.getUTCMonth() + amount)
  const lastDay = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate()
  next.setUTCDate(Math.min(Number(day.slice(-2)), lastDay))
  return iso(next)
}

function focusDay(panel: HTMLDivElement | null, day: string) {
  panel?.querySelector<HTMLButtonElement>(`button[data-date="${day}"]`)?.focus()
}

type Props = {
  triggerLabel?: string
  week: string
  selected: string
  today: string
  disabled: boolean
  status: (date: string) => string
  onSelect: (date: string) => void
  onCurrentWeek: () => void
}

export function MonthPicker({ triggerLabel = 'Open calendar picker', week, selected, today, disabled, status, onSelect, onCurrentWeek }: Props) {
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const moveFocus = useRef(false)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(selected)
  const month = monthStart(active)
  const lead = (asDate(month).getUTCDay() + 6) % 7
  const length = Math.round((+asDate(moveMonth(month, 1)) - +asDate(month)) / 86_400_000)
  const previous = moveMonth(active, -1)
  const next = moveMonth(active, 1)

  useEffect(() => {
    if (open && moveFocus.current) {
      moveFocus.current = false
      focusDay(panel.current, active)
    }
  }, [active, open])

  function close() {
    setOpen(false)
    trigger.current?.focus()
  }

  function handleKey(event: KeyboardEvent<HTMLButtonElement>, day: string) {
    const shifts: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }
    const target = event.key in shifts ? addDays(day, shifts[event.key])
      : event.key === 'Home' ? monday(day)
      : event.key === 'End' ? addDays(monday(day), 6)
      : event.key === 'PageUp' ? moveMonth(day, -1)
      : event.key === 'PageDown' ? moveMonth(day, 1) : null
    if (!target) return
    event.preventDefault()
    if (!validDay(target)) return
    moveFocus.current = true
    setActive(target)
    if (target === active) {
      moveFocus.current = false
      focusDay(panel.current, target)
    }
  }

  return <>
    <button ref={trigger} type="button" className="fit-small fit-month-trigger" aria-label={triggerLabel}
      aria-expanded={open} aria-controls={open ? id : undefined} disabled={disabled}
      onClick={() => {
        if (open) { close(); return }
        const middle = addDays(week, 3)
        setActive(selected >= week && selected <= addDays(week, 6) ? selected : validDay(middle) ? middle : selected)
        moveFocus.current = true
        setOpen(true)
      }}>
      <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
        <rect x="3.5" y="5.5" width="17" height="15" rx="2"/><path d="M7.5 3.5v4m9-4v4m-13 3.5h17"/>
      </svg>
    </button>
    {open && <div ref={panel} id={id} className="fit-month-panel" role="group" aria-label="Choose a calendar date"
      onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); close() } }}>
      <div className="fit-month-nav">
        <button className="fit-small" type="button" aria-label="Previous month" disabled={!validDay(previous)} onClick={() => setActive(previous)}>‹</button>
        <h2 aria-live="polite">{monthName.format(asDate(month))}</h2>
        <button className="fit-small" type="button" aria-label="Next month" disabled={!validDay(next)} onClick={() => setActive(next)}>›</button>
      </div>
      <div className="fit-month-dates">
        {weekdays.map(label => <span key={label} aria-hidden="true">{label.slice(0, 2)}</span>)}
        {Array.from({ length: lead }, (_, index) => <span key={`blank-${index}`} aria-hidden="true"/>)}
        {Array.from({ length }, (_, index) => {
          const day = addDays(month, index)
          const state = status(day)
          return <button type="button" key={day} data-date={day} tabIndex={day === active ? 0 : -1}
            aria-current={day === today ? 'date' : undefined} aria-pressed={day === selected}
            aria-label={`${dayName.format(asDate(day))}, ${state}${day === today ? ', today' : ''}`}
            disabled={disabled} onKeyDown={event => handleKey(event, day)} onClick={() => { setOpen(false); onSelect(day) }}>
            <b>{index + 1}</b><span aria-hidden="true">{trainingDayMark(state)}</span>
          </button>
        })}
      </div>
      <div className="fit-month-actions">
        <button type="button" className="fit-small" onClick={() => { onCurrentWeek(); close() }}>Current week</button>
        <button type="button" className="fit-small" onClick={close}>Close</button>
      </div>
    </div>}
  </>
}
