import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { nutrientFields, parseNutrient } from './validation';
import { formatNutrientSubtotal, NUTRIENT_LIMITS, summarizeNutrient, validNutrientAmount } from '../../domain/nutrition';
import type { NutrientDetail, NutrientDetails, NutrientKey } from '../../domain/nutrition';
import type { NutrientField, NutritionInput, SuppliedNutrients } from './validation';
import type { MealLog, MealSlot } from '../../domain/models';
import type { MealRotationPlan } from '../../domain/mealRotation';
import { LiveSyntheticNutritionPlan } from './LiveSyntheticNutritionPlan';
import { MealRotationPreview, type RehearsalRotation } from './MealRotationPreview';
import './logging.css';
import './meal-editor.css';
import './planned-menu.css';

export interface MealOption {
  id: string;
  name: string;
}
export interface NutritionProps {
  readOnly?: boolean;
  syntheticRotationAccountId?: string;
  rehearsalRotation?: RehearsalRotation;
  liveSyntheticPlan?: MealRotationPlan;
  menuOpen?: boolean;
  onOpenMenu?: () => void;
  onBackFromMenu?: () => void;
  onOpenDiary?: () => void;
  onDateChange?: (date: string) => void;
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
const nutrientKey = (key: NutrientField): NutrientKey => key === 'cal' ? 'calories' : key;
const nutrientValue = (meal: MealLog, key: NutrientField) => meal[nutrientKey(key)];
const kindLabel: Record<NutrientDetail['kind'], string> = { reported: 'Reported value', estimated: 'Estimated value', range: 'Estimated range' };
const dateLabel = (value: string) => new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short',
}).format(new Date(value + 'T12:00:00Z'));

const slots: readonly [MealSlot, string][] = [
  ['breakfast', 'Breakfast'], ['lunch', 'Lunch'], ['dinner', 'Dinner'], ['snack', 'Snacks'],
];
const slotName = (slot?: MealSlot) => slots.find(([value]) => value === slot)?.[1] ?? 'Unassigned';

function loggedNutrient(meal: MealLog, key: NutrientField, unit: string, compact = false) {
  const field = nutrientKey(key), value = nutrientValue(meal, key), detail = meal.nutrientDetails?.[field];
  if (detail?.kind === 'range') return detail.low + '–' + detail.high + ' ' + unit + (compact ? '' : ' (estimated range)');
  if (!validNutrientAmount(value, field)) return null;
  return (detail?.kind === 'estimated' ? '~' : '') + value + ' ' + unit;
}

type Draft = {
  id: string | null; mode: 'new' | 'edit' | 'repeat'; date: string; mealSlot?: MealSlot;
  name: string; portion: string | null; metrics: NutritionInput; original?: MealLog;
};
function makeDraft(date: string, mealSlot?: MealSlot, name = '', mode: Draft['mode'] = 'new', from?: MealLog): Draft {
  return {
    id: mode === 'edit' ? from?.id ?? null : null, mode, date, mealSlot,
    name: from?.name ?? name, portion: from?.portion ?? null, original: from,
    metrics: Object.fromEntries(nutrientFields.map(([key]) => [key, from ? nutrientValue(from, key)?.toString() ?? '' : ''])) as NutritionInput,
  };
}

export function Nutrition({
  date, options, plannedMeal, onSelectMeal, meals, saveMeal, removeMeal, readOnly = false, syntheticRotationAccountId, rehearsalRotation, liveSyntheticPlan, menuOpen: controlledMenu, onOpenMenu, onBackFromMenu, onOpenDiary, onDateChange,
}: NutritionProps) {
  const id = useId();
  const [localMenu, setLocalMenu] = useState(false);
  const [manage, setManage] = useState(false);
  const menuOpen = controlledMenu ?? localMenu;
  const menuHeading = useRef<HTMLHeadingElement>(null);
  const menuEntry = useRef<HTMLButtonElement>(null);
  const wasMenu = useRef(false);
  function showMenu() {
    setManage(false);
    if (onOpenMenu) onOpenMenu(); else setLocalMenu(true);
  }
  function backFromMenu() {
    if (manage) { setManage(false); return; }
    if (onBackFromMenu) onBackFromMenu(); else setLocalMenu(false);
  }
  useLayoutEffect(() => {
    if (menuOpen) {
      window.scrollTo(0, 0);
      menuHeading.current?.focus({ preventScroll: true });
    } else if (wasMenu.current) {
      menuEntry.current?.focus();
    }
    wasMenu.current = menuOpen;
  }, [menuOpen, manage]);
  useEffect(() => {
    if (!menuOpen) {
      const id = requestAnimationFrame(() => setManage(false));
      return () => cancelAnimationFrame(id);
    }
  }, [menuOpen]);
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
  const [validationFocus, setValidationFocus] = useState<{ fieldId: string } | null>(null);
  // Focus after React opens the disclosure, but before the error is painted.
  // A deferred animation-frame callback can steal focus from a correction already underway.
  useLayoutEffect(() => {
    if (!validationFocus) return;
    const field = document.getElementById(validationFocus.fieldId);
    for (let disclosure = field?.closest('details'); disclosure; disclosure = disclosure.parentElement?.closest('details')) {
      disclosure.open = true;
    }
    field?.focus();
  }, [validationFocus]);
  const [status, setStatus] = useState('');
  const form = draft?.date === date || draft?.mode === 'edit' ? draft : null;
  const [entryContext, setEntrySlot] = useState<{ slot: MealSlot; date: string } | null>(null);
  const entrySlot = entryContext?.date === date ? entryContext.slot : null;
  const [photoFailed, setPhotoFailed] = useState(false);
  const [widePhotoFailed, setWidePhotoFailed] = useState(false);
  const origin = useRef<HTMLElement | null>(null);
  const sourcePanel = useRef<HTMLHeadingElement>(null);
  const journalHeading = useRef<HTMLHeadingElement>(null);
  const [entryFocus, setEntryFocus] = useState<{ savedId?: string; trigger: HTMLElement | null } | null>(null);
  useLayoutEffect(() => {
    if (!entryFocus) return;
    const row = entryFocus.savedId ? document.getElementById(id + 'entry-' + entryFocus.savedId) : null;
    if (row) {
      const details = row.closest('details');
      const archive = details?.parentElement?.closest('.diary-history');
      if (archive instanceof HTMLDetailsElement) archive.open = true;
      if (details) details.open = false;
    }
    const trigger = entryFocus.trigger;
    const target = row ?? (trigger?.isConnected ? trigger : journalHeading.current);
    target?.focus();
  }, [entryFocus, id]);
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

  function closeEntry(savedId?: string) {
    const trigger = origin.current;
    origin.current = null;
    start(null); setEntrySlot(null);
    setEntryFocus({ savedId, trigger: trigger?.isConnected ? trigger : menuEntry.current });
  }

  function resetFeedback() {
    setError('');
    setInvalid(null);
    setValidationFocus(null);
    setStatus('');
  }

  function start(next: Draft | null) {
    setDraft(next);
    setDeleteId(null);
    setForceOptional(false);
    retry.current = null;
    resetFeedback();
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
      setError('Enter a food name, up to 80 characters.');
      editor.current?.focus();
      return;
    }
    const metrics: SuppliedNutrients = { cal: null, carbs: null, protein: null, fat: null, fibre: null };
    const details: NutrientDetails = {};
    for (const [key, title] of nutrientFields) {
      const field = nutrientKey(key);
      const parsed = parseNutrient(visible.metrics[key]);
      if (!parsed.ok || (parsed.value !== null && !validNutrientAmount(parsed.value, field))) {
        if (key !== 'cal') setForceOptional(true);
        setInvalid(key);
        setError(title + ': Enter 0 to ' + NUTRIENT_LIMITS[field].toLocaleString('en-GB') + ' with up to two decimal places.');
        setValidationFocus({ fieldId: id + key });
        return;
      }
      metrics[key] = parsed.value;
      // An update to another field must not erase stored evidence, including ranges without a scalar.
      // A changed value is a new, unsourced entry; never imply the old source supplied it.
      const previousDetail = visible.original?.nutrientDetails?.[field];
      if (previousDetail && parsed.value === visible.original?.[field]) details[field] = previousDetail;
    }
    const fields = { date: visible.date, mealSlot: visible.mealSlot, name, portion: visible.portion,
      calories: metrics.cal, protein: metrics.protein, carbs: metrics.carbs, fat: metrics.fat, fibre: metrics.fibre,
      ...(Object.keys(details).length ? { nutrientDetails: details } : {}) };
    const fingerprint = JSON.stringify(fields);
    const recordId = visible.id ?? (retry.current?.fingerprint === fingerprint ? retry.current.id : crypto.randomUUID());
    retry.current = { fingerprint, id: recordId };
    await perform(() => saveMeal({ id: recordId, ...fields }), () => {
      closeEntry(recordId);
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
    return entries.map((meal) => {
      const energy = loggedNutrient(meal, 'cal', 'kcal', true);
      return <details className="diary-entry" key={meal.id} onToggle={event => {
        if (!event.currentTarget.open) setDeleteId(current => current === meal.id ? null : current);
      }}>
        <summary className="diary-entry-summary" id={id + 'entry-' + meal.id}>
          <span className="diary-entry-label">
            <strong className="diary-entry-title">{meal.name}</strong>
          </span>
          {energy && <span className="diary-entry-caption diary-entry-preview">{energy}</span>}
        </summary>
        <div className="diary-entry-body">
          {(meal.portion || meal.date !== date) && <p className="diary-entry-caption">
            {meal.date !== date && <time dateTime={meal.date}>{dateLabel(meal.date)}</time>}
            {meal.date !== date && meal.portion && ' · '}{meal.portion}
          </p>}
          <dl className="diary-nutrient-list" aria-label="Nutrition details">
            {nutrientFields.map(([key, title, unit]) => {
              const detail = meal.nutrientDetails?.[nutrientKey(key)];
              return <div key={key}><dt>{title}</dt><dd>{loggedNutrient(meal, key, unit) ?? 'Not recorded'}
                {detail && <small>{kindLabel[detail.kind]} · {detail.source}</small>}
              </dd></div>;
            })}
          </dl>
          {!readOnly && (deleteId === meal.id ? <div className="diary-delete-confirm">
            <p>Remove this entry from your diary?</p>
            <div className="diary-entry-actions">
              <button className="secondary" type="button" disabled={pending} onClick={() => {
                setDeleteId(null); resetFeedback();
                document.getElementById(id + 'entry-' + meal.id)?.focus();
              }}>Keep entry</button>
              <button type="button" disabled={pending} onClick={() => void perform(() => removeMeal(meal.id), () => {
                setDeleteId(null);
                if (draft?.id === meal.id) start(null);
                setStatus('Meal deleted.');
                journalHeading.current?.focus();
              }, 'Meal was not deleted. Try confirming again.')}>Confirm delete</button>
            </div>
            {error && <p className="el-error" role="alert">{error}</p>}
          </div> : <div className="diary-entry-actions">
            <button className="secondary" type="button" disabled={pending || !!form} onClick={() => {
              const row = document.getElementById(id + 'entry-' + meal.id);
              if (row) rememberOrigin(row);
              setEntrySlot(null); start(makeDraft(meal.date, meal.mealSlot, '', 'edit', meal));
            }}>Edit</button>
            <button className="secondary" type="button" disabled={pending || !!form} onClick={() => {
              const row = document.getElementById(id + 'entry-' + meal.id);
              if (row) rememberOrigin(row);
              setEntrySlot(null); start(makeDraft(date, meal.mealSlot, '', 'repeat', meal));
            }}>Repeat as draft</button>
            <button className="secondary diary-remove" type="button" disabled={pending || !!form}
              onClick={() => { setDeleteId(meal.id); resetFeedback(); }}>Delete</button>
          </div>)}
        </div>
      </details>;
    });
  }

  function renderMetric(key: NutrientField, label: string) {
    if (!form) return null;
    const hasError = !!error && invalid === key;
    const range = form.original?.nutrientDetails?.[nutrientKey(key)];
    return <div key={key} className="meal-editor-field">
      <label htmlFor={id + key}>{label}</label>
      <input id={id + key} type="text" inputMode="decimal" autoComplete="off" disabled={pending}
        aria-invalid={hasError || undefined} aria-describedby={hasError ? id + key + '-error' : undefined}
        placeholder={range?.kind === 'range' ? `${range.low}–${range.high} (saved range)` : undefined}
        value={form.metrics[key]} onChange={(event) => {
          const value = event.currentTarget.value;
          setDraft(current => current ? { ...current, metrics: { ...current.metrics, [key]: value } } : current);
        }} />
      {hasError && <p id={id + key + '-error'} className="el-error" role="alert">{error}</p>}
    </div>;
  }

  const totalPreviews = ([['calories', 'kcal'], ['protein', 'g']] as const).flatMap(([key, unit]) => {
    const coverage = summarizeNutrient(loggedHere, key);
    return coverage.supplied ? [formatNutrientSubtotal(coverage, unit) + (key === 'protein' ? ' protein' : '')] : [];
  });

  const mealChoices = !readOnly && <details className="meal-plan-settings">
    <summary>Choose a meal idea</summary>
    {selected && <p>Selected idea: {selected}</p>}
    <div className="row">{mealOptions.map(option => <button key={option.id} type="button" className="secondary"
      aria-pressed={selected === option.name} disabled={pending || !!form}
      onClick={() => chooseMeal(option)}>{option.name}</button>)}</div>
  </details>;
  if (menuOpen) return <div className="nutrition-logging nutrition-menu-screen">
    <header className="my-menu-header">
      <button type="button" className="secondary my-menu-back" aria-label={manage ? 'Back to My menu' : 'Back from My menu'} onClick={backFromMenu}>
        <svg aria-hidden="true" viewBox="0 0 24 24" width={22} height={22} fill="none"><path d="M19 12H6m6-6-6 6 6 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
      </button>
      <h1 tabIndex={-1} ref={menuHeading}>{manage ? 'Manage meal plan' : 'My menu'}</h1>
      {!manage && <div className="my-menu-date">
        <span aria-hidden="true">
          <svg viewBox="0 0 24 24" width={18} height={18} fill="none"><path d="M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Zm2-2v4m10-4v4M3 11h18" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
          <time dateTime={date}>{new Intl.DateTimeFormat('en-GB', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' }).format(new Date(date + 'T12:00Z'))}</time>
        </span>
        <input type="date" aria-label="Menu date" value={date} onChange={event => onDateChange?.(event.currentTarget.value)} disabled={!onDateChange}
          onClick={event => { if (event.detail !== 0) { try { event.currentTarget.showPicker?.(); } catch { /* native date input remains accessible */ } } }} />
      </div>}
    </header>
    {!manage && <figure className="my-menu-photo" aria-hidden="true">
      {!photoFailed && <img src={import.meta.env.BASE_URL + (widePhotoFailed ? 'visuals/images/food-planned.webp' : 'visuals/images/food-my-menu-960.webp')} srcSet={widePhotoFailed ? undefined : import.meta.env.BASE_URL + 'visuals/images/food-my-menu-480.webp 480w, ' + import.meta.env.BASE_URL + 'visuals/images/food-my-menu-960.webp 960w'}
        sizes="(min-width: 760px) 712px, calc(100vw - 40px)" alt="" width={960} height={540}
        onError={() => widePhotoFailed ? setPhotoFailed(true) : setWidePhotoFailed(true)}/>}
    </figure>}
    {liveSyntheticPlan ? <LiveSyntheticNutritionPlan plan={liveSyntheticPlan} date={date}/> : syntheticRotationAccountId && !readOnly
      ? <MealRotationPreview key={syntheticRotationAccountId} date={date} owner={syntheticRotationAccountId} rehearsal={rehearsalRotation}
        manage={manage} onManage={() => setManage(true)} onSetupDone={() => setManage(false)} fallback={mealChoices}
        actionsDisabled={pending || !!form} onDraft={(slot, recipe, element) => {
          rememberOrigin(element);
          setEntrySlot(null);
          start({ ...makeDraft(date, slot, recipe.name), portion: recipe.portion ?? null });
          if (onOpenDiary) onOpenDiary(); else setLocalMenu(false);
        }} />
      : <><p>{selected ?? 'No menu has been set for this day.'}</p>{mealChoices}</>}
    {!form && error && <p className="el-error" role="alert">{error}</p>}
  </div>;
  return <div className="nutrition-logging">
    <section className="diary-intro"><h1>Nutrition diary</h1>{readOnly && <p>Read-only meal diary.</p>}</section>
    {loggedHere.length > 0 && <details className="diary-totals">
      <summary className="diary-totals-summary">
        <span className="diary-summary-copy">Nutrition totals</span>
        {totalPreviews.length > 0 && <span className="diary-total-preview">{totalPreviews.join(' · ')} logged</span>}
      </summary>
      <p className="small">Totals reflect only the values recorded, not everything eaten.</p>
      <dl className="diary-nutrient-list">{nutrientFields.map(([key, title, unit]) => {
        const coverage = summarizeNutrient(loggedHere, nutrientKey(key));
        return <div key={key}><dt>{title}</dt><dd>
          {coverage.supplied ? formatNutrientSubtotal(coverage, unit) : coverage.rangeOnly ? 'No single value' : 'Not recorded'}
          <small>{coverage.supplied === 0 && !coverage.rangeOnly ? 'Unavailable' : coverage.supplied < coverage.eligible ? 'Partial' : 'Logged meals only'} · {coverage.supplied} of {coverage.eligible} entries
            {coverage.rangeOnly ? ' · ' + coverage.rangeOnly + ' range-only' : ''}</small>
        </dd></div>;
      })}</dl>
    </details>}
    <button className="diary-menu-entry" type="button" onClick={showMenu} ref={menuEntry}>
      <span className="diary-plan-image" aria-hidden="true">
        {!photoFailed && <img src={import.meta.env.BASE_URL + 'visuals/images/food-planned.webp'} alt="" width={88} height={88}
          onError={() => setPhotoFailed(true)} />}
      </span>
      <span className="diary-menu-entry-copy"><strong>Planned meals</strong><span>View the menu for this day</span></span>
      <svg aria-hidden="true" viewBox="0 0 24 24" width={20} height={20} fill="none"><path d="m9 6 6 6-6 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
    </button>
    <p className="diary-feedback" role="status">{status}</p>
    <section className="diary-journal" aria-label="Meal journal for the selected day">
      <h2 ref={journalHeading} tabIndex={-1}>Meal journal</h2>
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
          {entries.length ? renderEntries(entries) : <p className="diary-empty">Nothing logged yet.</p>}
          {entrySlot === value && !form && !readOnly && <div className="diary-source">
            <h4 ref={sourcePanel} tabIndex={-1}>Add food to {label.toLowerCase()}</h4>
            <div className="row">
              <button type="button" onClick={() => start(makeDraft(date, value))}>Enter food manually</button>
              {selected && <button className="secondary" type="button" onClick={() => start(makeDraft(date, value, selected))}>Use meal idea</button>}
            </div>
            {recent.length > 0 && <p className="small">Recent foods</p>}
            {recent.length > 0 && <div className="row">{recent.map((meal) => <button className="secondary" type="button" key={meal.id}
              onClick={() => start(makeDraft(date, value, '', 'repeat', meal))}>{meal.name}</button>)}</div>}
            <button type="button" className="secondary" onClick={() => closeEntry()}>Cancel</button>
          </div>}
        </section>;
      })}
      {loggedHere.some((meal) => !meal.mealSlot) && <section className="diary-meal" aria-label="Unassigned">
        <h3>Unassigned</h3>
        {renderEntries(loggedHere.filter((meal) => !meal.mealSlot))}
      </section>}
    </section>
    {form && !readOnly && <section className="diary-editor" aria-labelledby={id + 'editor-title'}>
      <header className="meal-editor-intro">
        <p>{slotName(form.mealSlot)} <span aria-hidden="true">·</span> <time dateTime={form.date}>{dateLabel(form.date)}</time></p>
        <h2 id={id + 'editor-title'}>{form.mode === 'edit' ? 'Edit meal' : form.mode === 'repeat' ? 'Repeat meal' : 'Log food'}</h2>
      </header>
      <form key={formKey} onSubmit={submitMeal} noValidate className="controls">
        <div className="meal-editor-field">
          <label htmlFor={id + 'meal'}>Food name</label>
          <input id={id + 'meal'} ref={editor} value={form.name} maxLength={80} disabled={pending} required
            aria-invalid={invalid === 'meal' || undefined} aria-describedby={invalid === 'meal' && error ? id + 'meal-error' : undefined}
            onChange={(event) => { const name=event.currentTarget.value; setDraft(current=>current ? { ...current, name } : current); }} />
          {invalid === 'meal' && error && <p id={id + 'meal-error'} className="el-error" role="alert">{error}</p>}
        </div>
        {renderMetric('cal', 'Calories (kcal)')}
        <details className="meal-editor-nutrients" open={forceOptional} onToggle={(event) => setForceOptional(event.currentTarget.open)}>
          <summary><span>Optional nutrition values</span></summary>
          <div className="meal-editor-metrics">{nutrientFields.filter(([key]) => key !== 'cal')
            .map(([key, title, unit]) => renderMetric(key, (key === 'carbs' ? 'Carbohydrates' : title) + ' (' + unit + ')'))}</div>
        </details>
        {error && !invalid && !validationFocus && <p className="el-error meal-editor-save-error" role="alert">{error}</p>}
        <div className="meal-editor-actions">
          <button type="submit" disabled={pending}>Save</button>
          <button type="button" className="secondary" disabled={pending} onClick={() => closeEntry()}>Cancel draft</button>
        </div>
      </form>
    </section>}
    {history.length > 0 && <details className="diary-history">
      <summary>Other dates</summary>
      {renderEntries(history)}
    </details>}
  </div>;
}
