import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { nutrientFields, numericCoverage, parseNutrient } from './validation';
import type { NutrientField, NutritionInput, SuppliedNutrients } from './validation';
import type { MealLog, MealSlot } from '../../domain/models';
import './logging.css';

export interface MealOption {
  id: string;
  name: string;
}
export interface NutritionProps {
  readOnly?: boolean;
  date: string;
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

const slots: readonly [MealSlot, string][] = [
  ['breakfast', 'Breakfast'], ['lunch', 'Lunch'], ['dinner', 'Dinner'], ['snack', 'Snacks'],
];
const slotName = (slot?: MealSlot) => slots.find(([value]) => value === slot)?.[1] ?? 'Unassigned';

type Draft = {
  id: string | null; mode: 'new' | 'edit' | 'repeat'; date: string; mealSlot?: MealSlot;
  name: string; portion: string; originalPortion: string; metrics: NutritionInput;
};
function makeDraft(date: string, mealSlot?: MealSlot, name = '', mode: Draft['mode'] = 'new', from?: MealLog): Draft {
  return {
    id: mode === 'edit' ? from?.id ?? null : null, mode, date, mealSlot,
    name: from?.name ?? name, portion: from?.portion ?? '', originalPortion: from?.portion ?? '',
    metrics: Object.fromEntries(nutrientFields.map(([key]) => [key, from ? nutrientValue(from, key)?.toString() ?? '' : ''])) as NutritionInput,
  };
}

export function Nutrition({
  date, options, plannedMeal, onSelectMeal, meals, saveMeal, removeMeal, readOnly = false,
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
  const [entryContext, setEntrySlot] = useState<{ slot: MealSlot; date: string } | null>(null);
  const entrySlot = entryContext?.date === date ? entryContext.slot : null;
  const [photoFailed, setPhotoFailed] = useState(false);
  const [portionConfirmed, setPortionConfirmed] = useState(false);
  const origin = useRef<HTMLElement | null>(null);
  const sourcePanel = useRef<HTMLHeadingElement>(null);
  const needsPortionConfirmation = !!form && form.mode !== 'new' && form.portion.trim() !== form.originalPortion
    && nutrientFields.some(([key]) => form.metrics[key].trim());
  const formKey = form ? [form.mode, form.date, form.mealSlot, form.id].join(':') : '';
  useEffect(() => {
    if (formKey) editor.current?.focus();
    else if (entrySlot) sourcePanel.current?.focus();
  }, [formKey, entrySlot]);
  const loggedHere = meals.filter((meal) => meal.date === date);
  const history = meals.filter((meal) => meal.date !== date).sort((a, b) => b.date.localeCompare(a.date));
  const recent = meals.filter((meal) => meal.date <= date).reverse().sort((a, b) => b.date.localeCompare(a.date))
    .filter((meal, index, all) => all.findIndex((entry) => entry.name.toLowerCase() === meal.name.toLowerCase()) === index)
    .slice(0, 5);
  const [forceOptional, setForceOptional] = useState(false);

  function rememberOrigin(element: HTMLElement) { origin.current = element; }

  function closeEntry() {
    start(null); setEntrySlot(null);
    requestAnimationFrame(() => { origin.current?.focus(); origin.current = null; });
  }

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
    setPortionConfirmed(false);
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
    if (readOnly || inFlight.current || !form) return;
    const visible = form;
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
    if (needsPortionConfirmation && !portionConfirmed) {
      setError('Confirm the nutrition values for this portion, or clear the values you don’t know.');
      requestAnimationFrame(() => document.getElementById(id + 'confirm-portion')?.focus());
      return;
    }
    const fields = { date: visible.date, mealSlot: visible.mealSlot, name, portion: visible.portion.trim() || null,
      calories: metrics.cal, protein: metrics.protein, carbs: metrics.carbs, fat: metrics.fat, fibre: metrics.fibre };
    const fingerprint = JSON.stringify(fields);
    const recordId = visible.id ?? (retry.current?.fingerprint === fingerprint ? retry.current.id : crypto.randomUUID());
    retry.current = { fingerprint, id: recordId };
    await perform(() => saveMeal({ id: recordId, ...fields }), () => {
      closeEntry();
      setStatus(visible.mode === 'edit' ? 'Meal updated.' : 'Meal logged.');
    }, 'Meal was not saved. Your draft is still here. Try saving again.');
  }

  function chooseMeal(option: MealOption) {
    void perform(() => onSelectMeal?.(date, option), () => {
      setSelectedByDay((old) => ({ ...old, [date]: option.name }));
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
          <button className="secondary" type="button" disabled={pending} onClick={(event) => { rememberOrigin(event.currentTarget); setEntrySlot(null); start(makeDraft(meal.date, meal.mealSlot, '', 'edit', meal)); }}>Edit</button>
          <button className="secondary" type="button" disabled={pending} onClick={(event) => { rememberOrigin(event.currentTarget); setEntrySlot(null); start(makeDraft(date, meal.mealSlot, '', 'repeat', meal)); }}>Repeat as draft</button>
          <button className="secondary" type="button" disabled={pending} onClick={() => { setDeleteId(meal.id); resetFeedback(); }}>Delete</button>
        </>}</div>}
        <hr />
    </article>);
  }

  return <div className="nutrition-logging">
    <section className="hero"><span className="eyebrow">Nourishment</span><h1>A place at the table.</h1>{readOnly && <p>Read-only meal diary.</p>}</section>
    <section className="card diary-totals">
      <h2>Nutrition totals</h2>
      {!loggedHere.length ? <p>No meals logged for this day.</p> : <ul>{nutrientFields.map(([key, title, unit]) => {
        const coverage = numericCoverage(loggedHere.map((meal) => nutrientValue(meal, key)));
        return <li key={key}>{title}: {coverage.subtotal === null ? 'Not recorded' : coverage.subtotal + ' ' + unit}
          <span className="small"> ({coverage.supplied === 0 ? 'Unavailable' : coverage.supplied < coverage.eligible ? 'Partial' : 'Logged meals only'} · {coverage.supplied} of {coverage.eligible} entries)</span>
        </li>;
      })}</ul>}
    </section>
    <details className="card diary-planned">
      <summary className="diary-plan-summary">
        <span aria-hidden="true" className="diary-plan-image">
          {!photoFailed && <img src={import.meta.env.BASE_URL + 'visuals/images/food-planned.webp'} alt="" width={88} height={88}
            onError={() => setPhotoFailed(true)} />}
        </span>
        <span><strong>Planned meals</strong><br /><span className="small">{selected ?? 'A little inspiration for the day'}</span></span>
      </summary>
      <p>Meal plans don’t count in your diary unless you log them.</p>
      {!readOnly && <div className="row">{mealOptions.map((option) => <button key={option.id} type="button" className="secondary"
        aria-pressed={selected === option.name} disabled={pending || !!form}
        onClick={() => chooseMeal(option)}>{option.name}</button>)}</div>}
      {!form && !entrySlot && error && !deleteId && <p className="el-error" role="alert">{error}</p>}
    </details>
    <p className="diary-feedback" role="status">{status}</p>
    <section className="card" aria-label="Meal journal for the selected day">
      <h2>Meal journal</h2>
      {slots.map(([value, label]) => {
        const entries = loggedHere.filter((meal) => meal.mealSlot === value);
        return <section className="diary-meal" key={value} aria-label={label}>
          <div className="diary-meal-heading">
            <h3>{label}</h3>
            {!readOnly && <button className="secondary" type="button" disabled={pending}
              aria-label={'Add food to ' + label.toLowerCase()} onClick={(event) => {
                rememberOrigin(event.currentTarget); start(null); setEntrySlot({ slot: value, date });
                requestAnimationFrame(() => sourcePanel.current?.focus());
              }}>Add food</button>}
          </div>
          {entries.length ? renderEntries(entries) : <p className="small">Nothing logged yet.</p>}
          {entrySlot === value && !form && !readOnly && <div className="diary-source">
            <h4 ref={sourcePanel} tabIndex={-1}>Add food to {label.toLowerCase()}</h4>
            <div className="row">
              <button type="button" onClick={() => start(makeDraft(date, value))}>Enter food manually</button>
              {selected && <button className="secondary" type="button" onClick={() => start(makeDraft(date, value, selected))}>Use planned meal</button>}
            </div>
            {recent.length > 0 && <p className="small">Recent foods</p>}
            {recent.length > 0 && <div className="row">{recent.map((meal) => <button className="secondary" type="button" key={meal.id}
              onClick={() => start(makeDraft(date, value, '', 'repeat', meal))}>{meal.name}</button>)}</div>}
            <button type="button" className="secondary" onClick={closeEntry}>Cancel</button>
          </div>}
        </section>;
      })}
      {loggedHere.some((meal) => !meal.mealSlot) && <section className="diary-meal" aria-label="Unassigned">
        <h3>Unassigned</h3>
        {renderEntries(loggedHere.filter((meal) => !meal.mealSlot))}
      </section>}
    </section>
    {form && !readOnly && <section className="card diary-editor">
      <h2>{form.mode === 'edit' ? 'Edit meal' : form.mode === 'repeat' ? 'Repeat meal' : 'Log food'}</h2>
      <form onSubmit={submitMeal} noValidate className="controls">
        <p className="small">{slotName(form.mealSlot)}{form.date !== date && <> · <time dateTime={form.date}>{dateLabel(form.date)}</time></>}</p>
        <label htmlFor={id + 'meal'}>Meal name</label>
        <input id={id + 'meal'} ref={editor} value={form.name} maxLength={80} disabled={pending}
          aria-invalid={invalid === 'meal' || undefined} aria-describedby={id + 'error'}
          onChange={(event) => setDraft({ ...form, name: event.currentTarget.value })} />
        <label htmlFor={id + 'portion'}>Portion (optional)</label>
        <input id={id + 'portion'} value={form.portion} maxLength={60} placeholder="e.g. 1 katori" disabled={pending}
          onChange={(event) => { setPortionConfirmed(false); setDraft({ ...form, portion: event.currentTarget.value }); }} />
        <details open={forceOptional} onToggle={(event) => setForceOptional(event.currentTarget.open)}>
          <summary>Optional nutrition values</summary>
          <p id={id + 'help'} className="small">Enter values for this portion only. Leave any values you don’t know blank.</p>
          <div className="grid">{nutrientFields.map(([key, title, unit]) => <div key={key}>
            <label htmlFor={id + key}>{title} ({unit})</label>
            <input id={id + key} type="text" inputMode="decimal" autoComplete="off" disabled={pending}
              aria-invalid={invalid === key || undefined} aria-describedby={id + 'help ' + id + 'error'}
              value={form.metrics[key]} onChange={(event) => {
                setPortionConfirmed(false);
                setDraft({ ...form, metrics: { ...form.metrics, [key]: event.currentTarget.value } });
              }} />
          </div>)}</div>
        </details>
        {needsPortionConfirmation && <label className="diary-confirm" htmlFor={id + 'confirm-portion'}>
          <input id={id + 'confirm-portion'} type="checkbox" checked={portionConfirmed} disabled={pending}
            onChange={(event) => setPortionConfirmed(event.currentTarget.checked)} />
          These nutrition values apply to the edited portion.
        </label>}
        <p id={id + 'error'} className="el-error" role={error ? 'alert' : undefined}>{error}</p>
        <div className="row">
          <button type="submit" disabled={pending}>{form.mode === 'edit' ? 'Save edit' : form.mode === 'repeat' ? 'Save repeat' : 'Log meal'}</button>
          <button type="button" className="secondary" disabled={pending} onClick={closeEntry}>Cancel draft</button>
        </div>
      </form>
    </section>}
    {history.length > 0 && <details className="card">
      <summary>Other dates</summary>
      {renderEntries(history)}
    </details>}
  </div>;
}
