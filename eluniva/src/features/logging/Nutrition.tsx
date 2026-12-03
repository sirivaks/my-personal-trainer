import { useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { nutrientFields, numericCoverage, parseNutrient } from './validation';
import type { NutrientField, NutritionInput, SuppliedNutrients } from './validation';
import type { MealLog } from '../../domain/models';
import './logging.css';

export interface MealOption {
  id: string;
  name: string;
}
export interface NutritionProps {
  readOnly?: boolean;
  date: string;
  dates?: readonly string[];
  onDateChange?: (date: string) => void;
  options?: readonly MealOption[];
  plannedMeal: string | null;
  onSelectMeal?: (date: string, meal: MealOption) => unknown | Promise<unknown>;
  meals: readonly MealLog[];
  saveMeal: (log: MealLog) => Promise<void>;
  removeMeal: (id: string) => Promise<void>;
}

const fallbackOptions = [
  { id: 'dal', name: 'Dal and jeera rice' },
  { id: 'rice', name: 'Chana, rice and cucumber' },
  { id: 'wrap', name: 'Chickpea and cucumber wrap' },
  { id: 'tofu', name: 'Tofu bhurji, roti and greens' },
  { id: 'bowl', name: 'Curd and fruit bowl' },
];
const nutrientValue = (meal: MealLog, key: NutrientField) => meal[key === 'cal' ? 'calories' : key];
const dateLabel = (value: string) => new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short',
}).format(new Date(value + 'T12:00:00Z'));

type Draft = { id: string | null; mode: 'new' | 'edit' | 'repeat'; date: string; name: string; portion: string; metrics: NutritionInput };
function makeDraft(date: string, name = '', mode: Draft['mode'] = 'new', from?: MealLog): Draft {
  return {
    id: mode === 'edit' ? from?.id ?? null : null, mode, date,
    name: from?.name ?? name, portion: from?.portion ?? '',
    metrics: Object.fromEntries(nutrientFields.map(([key]) => [key, from ? nutrientValue(from, key)?.toString() ?? '' : ''])) as NutritionInput,
  };
}

export function Nutrition({
  date, dates, onDateChange, options, plannedMeal, onSelectMeal, meals, saveMeal, removeMeal, readOnly = false,
}: NutritionProps) {
  const id = useId();
  const editor = useRef<HTMLInputElement>(null);
  const inFlight = useRef(false);
  // Keep the ID across storage failures, including failures after a write was accepted.
  const retry = useRef<{ fingerprint: string; id: string } | null>(null);
  const mealOptions = options?.length ? options : fallbackOptions;
  const [selectedByDay, setSelectedByDay] = useState<Record<string, string>>({});
  const selected = selectedByDay[date] ?? plannedMeal;
  const [draft, setDraft] = useState<Draft | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [invalid, setInvalid] = useState<'meal' | NutrientField | null>(null);
  const [status, setStatus] = useState('');
  const form = draft?.date === date || draft?.mode === 'edit' ? draft : null;
  const visible = form ?? makeDraft(date);
  const loggedHere = meals.filter((meal) => meal.date === date);
  const history = meals.filter((meal) => meal.date !== date).sort((a, b) => b.date.localeCompare(a.date));
  const [forceOptional, setForceOptional] = useState(false);

  function resetFeedback() {
    setError('');
    setInvalid(null);
    setStatus('');
  }

  function start(next: Draft | null) {
    setDraft(next);
    setDeleteId(null);
    setForceOptional(next?.mode === 'edit' || next?.mode === 'repeat');
    retry.current = null;
    resetFeedback();
    if (next?.mode !== 'new') editor.current?.focus();
  }

  async function perform(work: () => unknown | Promise<unknown>, ok: () => void, failed: string) {
    if (readOnly || inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    resetFeedback();
    try {
      if (await work() === false) throw new Error();
      ok();
    } catch {
      setError(failed);
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  async function submitMeal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (readOnly || inFlight.current) return;
    const name = visible.name.trim();
    if (!name || name.length > 80) {
      setInvalid('meal');
      setError('Enter a meal name, up to 80 characters.');
      editor.current?.focus();
      return;
    }
    const metrics: SuppliedNutrients = { cal: null, carbs: null, protein: null, fat: null, fibre: null };
    for (const [key, title] of nutrientFields) {
      const parsed = parseNutrient(visible.metrics[key]);
      if (!parsed.ok) {
        setForceOptional(true);
        setInvalid(key);
        setError(title + ': ' + parsed.error);
        requestAnimationFrame(() => document.getElementById(id + key)?.focus());
        return;
      }
      metrics[key] = parsed.value;
    }
    const fields = { date: visible.date, name, portion: visible.portion.trim() || null,
      calories: metrics.cal, protein: metrics.protein, carbs: metrics.carbs, fat: metrics.fat, fibre: metrics.fibre };
    const fingerprint = JSON.stringify(fields);
    const recordId = visible.id ?? (retry.current?.fingerprint === fingerprint ? retry.current.id : crypto.randomUUID());
    retry.current = { fingerprint, id: recordId };
    await perform(() => saveMeal({ id: recordId, ...fields }), () => {
      start(null);
      setStatus(visible.mode === 'edit' ? 'Meal updated.' : 'Meal logged.');
    }, 'Meal was not saved. Your draft is still here. Try saving again.');
  }

  function chooseMeal(option: MealOption) {
    void perform(() => onSelectMeal?.(date, option), () => {
      setSelectedByDay((old) => ({ ...old, [date]: option.name }));
      start(makeDraft(date, option.name));
      editor.current?.focus();
      setStatus('Meal selected. Nothing logged yet.');
    }, 'Meal preference was not saved. Try selecting it again.');
  }


  function renderEntries(entries: readonly MealLog[]) {
    return entries.map((meal) => <article key={meal.id}>
        <h3>{meal.name}</h3>
        {(meal.date !== date || meal.portion) && <p>{meal.date !== date && <time dateTime={meal.date}>{dateLabel(meal.date)}</time>}{meal.date !== date && meal.portion && ' · '}{meal.portion}</p>}
        <p className="small">{nutrientFields.map(([key, title, unit]) => title + ': ' + (nutrientValue(meal, key) === null ? 'not recorded' : nutrientValue(meal, key) + ' ' + unit)).join(' · ')}</p>
        {!readOnly && <div className="row">{deleteId === meal.id ? <>
          <button type="button" disabled={pending} onClick={() => void perform(() => removeMeal(meal.id), () => {
            setDeleteId(null);
            if (draft?.id === meal.id) start(null);
            setStatus('Meal deleted.');
          }, 'Meal was not deleted. Try confirming again.')}>Confirm delete</button>
          <button className="secondary" type="button" disabled={pending} onClick={() => { setDeleteId(null); resetFeedback(); }}>Keep entry</button>
          {error && <p className="el-error">{error}</p>}
        </> : <>
          <button className="secondary" type="button" disabled={pending} onClick={() => start(makeDraft(meal.date, '', 'edit', meal))}>Edit</button>
          <button className="secondary" type="button" disabled={pending} onClick={() => start(makeDraft(date, '', 'repeat', meal))}>Repeat as draft</button>
          <button className="secondary" type="button" disabled={pending} onClick={() => { setDeleteId(meal.id); resetFeedback(); }}>Delete</button>
        </>}</div>}
        <hr />
    </article>);
  }

  return <div className="nutrition-logging">
    <section className="hero"><span className="eyebrow">Nourishment</span><h1>A place at the table.</h1>{readOnly && <p>Read-only meal diary.</p>}</section>
    {dates && onDateChange && <><label htmlFor={id + 'day'}>Demo day</label>
    <select id={id + 'day'} value={date} disabled={pending} onChange={(event) => {
      start(null); onDateChange(event.currentTarget.value);
    }}>{dates.map((day) => <option key={day} value={day}>{dateLabel(day)}</option>)}</select></>}
    <section className="card">
      <h2>Nutrition totals</h2>
      {!loggedHere.length ? <p>No meals logged for this day.</p> : <ul>{nutrientFields.map(([key, title, unit]) => {
        const coverage = numericCoverage(loggedHere.map((meal) => nutrientValue(meal, key)));
        return <li key={key}>{title}: {coverage.subtotal === null ? 'Not recorded' : coverage.subtotal + ' ' + unit}
          <span className="small"> ({coverage.supplied === 0 ? 'Unavailable' : coverage.supplied < coverage.eligible ? 'Partial' : 'Logged meals only'} · {coverage.supplied} of {coverage.eligible} entries)</span>
        </li>;
      })}</ul>}
    </section>
    <section className="card" aria-label="Meal journal for the selected day">
      <h2>Meal journal</h2>
      {!loggedHere.length && <p>No meals logged for this day.</p>}
      {renderEntries(loggedHere)}
      {!readOnly && <button className="secondary" type="button" disabled={pending} onClick={() => { start(makeDraft(date)); editor.current?.focus(); }}>Add food</button>}
    </section>
    {!readOnly && <section className="card">
      <h2>{visible.mode === 'edit' ? 'Edit meal' : visible.mode === 'repeat' ? 'Repeat meal' : 'Log food'}</h2>
      <form onSubmit={submitMeal} noValidate className="controls">
        {visible.date !== date && <p className="small">Editing the meal from <time dateTime={visible.date}>{dateLabel(visible.date)}</time>.</p>}
        <label htmlFor={id + 'meal'}>Meal name</label>
        <input id={id + 'meal'} ref={editor} value={visible.name} maxLength={80} disabled={pending}
          aria-invalid={invalid === 'meal' || undefined} aria-describedby={id + 'error'}
          onChange={(event) => setDraft({ ...visible, name: event.currentTarget.value })} />
        <label htmlFor={id + 'portion'}>Portion (optional)</label>
        <input id={id + 'portion'} value={visible.portion} maxLength={60} placeholder="e.g. 1 katori" disabled={pending}
          onChange={(event) => setDraft({ ...visible, portion: event.currentTarget.value })} />
        <details open={forceOptional} onToggle={(event) => setForceOptional(event.currentTarget.open)}>
          <summary>Optional nutrition values</summary>
          <p id={id + 'help'} className="small">Leave any values you don’t know blank.</p>
          <div className="grid">{nutrientFields.map(([key, title, unit]) => <div key={key}>
            <label htmlFor={id + key}>{title} ({unit})</label>
            <input id={id + key} type="text" inputMode="decimal" autoComplete="off" disabled={pending}
              aria-invalid={invalid === key || undefined} aria-describedby={id + 'help ' + id + 'error'}
              value={visible.metrics[key]} onChange={(event) => setDraft({
                ...visible, metrics: { ...visible.metrics, [key]: event.currentTarget.value },
              })} />
          </div>)}</div>
        </details>
        <p id={id + 'error'} className="el-error" role={error ? 'alert' : undefined}>{error}</p>
        <p role="status">{status}</p>
        <div className="row">
          <button type="submit" disabled={pending}>{visible.mode === 'edit' ? 'Save edit' : visible.mode === 'repeat' ? 'Save repeat' : 'Log meal'}</button>
          {form && <button type="button" className="secondary" disabled={pending} onClick={() => start(null)}>Cancel draft</button>}
        </div>
      </form>
    </section>}
    {history.length > 0 && <section className="card" aria-label="Meals from other dates">
      <h2>Other dates</h2>
      {renderEntries(history)}
    </section>}
    {!readOnly && <section className="card">
      <details>
        <summary>Planned meals</summary>
        {selected && <p>Selected: {selected}</p>}
        <p>Pick an option for this day. It won’t appear in your diary unless you log it.</p>
        <div className="row">{mealOptions.map((option) => <button key={option.id} type="button" className="secondary"
          aria-pressed={selected === option.name} disabled={pending || !!form}
          onClick={() => chooseMeal(option)}>{option.name}</button>)}</div>
      </details>
    </section>}

  </div>;
}
