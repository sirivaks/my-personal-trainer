import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { nutrientFields, parseNutrient } from './validation';
import { formatNutrientSubtotal, NUTRIENT_LIMITS, parseNutrientSource, summarizeNutrient, validNutrientAmount } from '../../domain/nutrition';
import type { NutrientDetail, NutrientDetails, NutrientKey } from '../../domain/nutrition';
import type { NutrientField, NutritionInput, SuppliedNutrients } from './validation';
import type { MealLog, MealSlot } from '../../domain/models';
import { MealRotationPreview, type RehearsalRotation } from './MealRotationPreview';
import './logging.css';
import './meal-editor.css';

export interface MealOption {
  id: string;
  name: string;
}
export interface NutritionProps {
  readOnly?: boolean;
  syntheticRotationAccountId?: string;
  rehearsalRotation?: RehearsalRotation;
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
type DetailInput = { kind: NutrientDetail['kind']; low: string; high: string; source: string };
const emptyDetail: DetailInput = { kind: 'reported', low: '', high: '', source: '' };
function detailInput(detail?: NutrientDetail): DetailInput {
  return detail ? { kind: detail.kind, low: detail.kind === 'range' ? String(detail.low) : '',
    high: detail.kind === 'range' ? String(detail.high) : '', source: detail.source } : emptyDetail;
}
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
  name: string; portion: string; originalPortion: string; metrics: NutritionInput; details: Partial<Record<NutrientField, DetailInput>>;
};
function makeDraft(date: string, mealSlot?: MealSlot, name = '', mode: Draft['mode'] = 'new', from?: MealLog): Draft {
  return {
    id: mode === 'edit' ? from?.id ?? null : null, mode, date, mealSlot,
    name: from?.name ?? name, portion: from?.portion ?? '', originalPortion: from?.portion ?? '',
    details: Object.fromEntries(nutrientFields.filter(([key]) => from?.nutrientDetails?.[nutrientKey(key)])
      .map(([key]) => [key, detailInput(from?.nutrientDetails?.[nutrientKey(key)])])),
    metrics: Object.fromEntries(nutrientFields.map(([key]) => [key, from ? nutrientValue(from, key)?.toString() ?? '' : ''])) as NutritionInput,
  };
}

export function Nutrition({
  date, options, plannedMeal, onSelectMeal, meals, saveMeal, removeMeal, readOnly = false, syntheticRotationAccountId, rehearsalRotation,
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
  const [portionConfirmed, setPortionConfirmed] = useState(false);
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
  const needsPortionConfirmation = !!form && form.mode !== 'new' && form.portion.trim() !== form.originalPortion
    && nutrientFields.some(([key]) => {
      const evidence = form.details[key];
      return evidence?.kind === 'range' ? evidence.low.trim() || evidence.high.trim() : form.metrics[key].trim();
    });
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
    setEntryFocus({ savedId, trigger });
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
    const details: NutrientDetails = {};
    for (const [key, title] of nutrientFields) {
      const field = nutrientKey(key);
      const evidence = visible.details[key] ?? emptyDetail;
      const source = parseNutrientSource(evidence.source);
      const range = evidence.kind === 'range';
      const focusInvalid = (suffix: string, message: string) => {
        setForceOptional(true);
        setInvalid(key);
        setError(title + ': ' + message);
        setValidationFocus({ fieldId: id + key + suffix });
      };
      const parse = (raw: string, suffix: string) => {
        const parsed = parseNutrient(raw);
        if (!parsed.ok || (parsed.value !== null && !validNutrientAmount(parsed.value, field))) {
          focusInvalid(suffix, 'Enter 0 to ' + NUTRIENT_LIMITS[field].toLocaleString('en-GB') + ' with up to two decimal places.');
          return undefined;
        }
        return parsed.value;
      };
      if (range) {
        const low = parse(evidence.low, '-low');
        if (low === undefined) return;
        const high = parse(evidence.high, '-high');
        if (high === undefined) return;
        if (low === null || high === null || low >= high) {
          focusInvalid(low === null ? '-low' : '-high', 'Enter both ends of the range; the upper end must be greater.');
          return;
        }
        if (!source) {
          focusInvalid('-source', 'Say where this range came from.');
          return;
        }
        details[field] = { kind: 'range', low, high, source };
      } else {
        const value = parse(visible.metrics[key], '');
        if (value === undefined) return;
        if (evidence.kind === 'estimated' && value === null) {
          focusInvalid('', 'Enter the estimate, or change the value type to Reported value and leave it blank.');
          return;
        }
        if (evidence.kind === 'estimated' && !source) {
          focusInvalid('-source', 'Say where this estimate came from.');
          return;
        }
        if (evidence.source.trim() && !source) {
          focusInvalid('-source', 'Enter a source up to 120 characters.');
          return;
        }
        if (source && value === null) {
          focusInvalid('', 'Enter a value to keep this source, or clear the source.');
          return;
        }
        metrics[key] = value;
        if (source) details[field] = { kind: evidence.kind === 'estimated' ? 'estimated' : 'reported', source };
      }
    }
    if (needsPortionConfirmation && !portionConfirmed) {
      setError('Confirm the nutrition values for this portion, or clear the values you don’t know.');
      setValidationFocus({ fieldId: id + 'confirm-portion' });
      return;
    }
    const fields = { date: visible.date, mealSlot: visible.mealSlot, name, portion: visible.portion.trim() || null,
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
      const protein = loggedNutrient(meal, 'protein', 'g', true);
      const summary = [energy, protein && protein + ' protein'].filter(Boolean).join(' · ');
      return <details className="diary-entry" key={meal.id} onToggle={event => {
        if (!event.currentTarget.open) setDeleteId(current => current === meal.id ? null : current);
      }}>
        <summary className="diary-entry-summary" id={id + 'entry-' + meal.id}>
          <span className="diary-entry-label">
            <strong className="diary-entry-title">{meal.name}</strong>
            {meal.portion && <span className="diary-entry-caption">{meal.portion}</span>}
            {meal.date !== date && <time className="diary-entry-caption" dateTime={meal.date}>{dateLabel(meal.date)}</time>}
          </span>
          {summary && <span className="diary-entry-caption diary-entry-preview">{summary}</span>}
        </summary>
        <div className="diary-entry-body">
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
    <details className="card diary-planned">
      <summary className="diary-plan-summary">
        <span aria-hidden="true" className="diary-plan-image">
          {!photoFailed && <img src={import.meta.env.BASE_URL + 'visuals/images/food-planned.webp'} alt="" width={88} height={88}
            onError={() => setPhotoFailed(true)} />}
        </span>
        <span><strong>Planned meals</strong><br /><span className="small">View the menu for this day</span></span>
      </summary>
      <p>Meal plans don’t count in your diary unless you log them.</p>
      {syntheticRotationAccountId && !readOnly
        ? <MealRotationPreview key={syntheticRotationAccountId} date={date} owner={syntheticRotationAccountId} rehearsal={rehearsalRotation}
          fallback={mealChoices} actionsDisabled={pending || !!form} onDraft={(slot, recipe, element) => {
            rememberOrigin(element);
            setEntrySlot(null);
            const next = makeDraft(date, slot, recipe.name);
            start({ ...next, portion: recipe.portion ?? '', originalPortion: recipe.portion ?? '' });
          }} />
        : <><p>{selected ?? 'No menu has been set for this day.'}</p>{mealChoices}</>}
      {!form && !entrySlot && error && !deleteId && <p className="el-error" role="alert">{error}</p>}
    </details>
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
        <label htmlFor={id + 'meal'}>Meal name</label>
        <input id={id + 'meal'} ref={editor} value={form.name} maxLength={80} disabled={pending}
          aria-invalid={invalid === 'meal' || undefined} aria-describedby={invalid === 'meal' && error ? id + 'meal-error' : undefined}
          onChange={(event) => { const name=event.currentTarget.value; setDraft(current=>current ? { ...current, name } : current); }} />
        {invalid === 'meal' && error && <p id={id + 'meal-error'} className="el-error" role="alert">{error}</p>}
        </div>
        <div className="meal-editor-field">
        <label htmlFor={id + 'portion'}>Portion (optional)</label>
        <input id={id + 'portion'} value={form.portion} maxLength={60} placeholder="e.g. 1 katori" disabled={pending}
          onChange={(event) => { const portion=event.currentTarget.value; setPortionConfirmed(false); setDraft(current=>current ? { ...current, portion } : current); }} />
        </div>
        <details className="meal-editor-nutrients" open={forceOptional} onToggle={(event) => setForceOptional(event.currentTarget.open)}>
          <summary><span>Optional nutrition values</span></summary>
          <p id={id + 'help'} className="small">Enter values for this portion only. Leave any values you don’t know blank.</p>
          <div className="meal-editor-metrics">{nutrientFields.map(([key, title, unit]) => {
            const evidence = form.details[key] ?? emptyDetail;
            const range = evidence.kind === 'range';
            const setEvidence = (update: Partial<DetailInput>) => {
              setPortionConfirmed(false);
              setDraft(current=>current ? { ...current, details: { ...current.details, [key]: { ...(current.details[key]??emptyDetail), ...update } } } : current);
            };
            const fieldHasError = (suffix = '') => !!error && invalid === key && validationFocus?.fieldId === id + key + suffix;
            const fieldFeedback = (suffix = '') => fieldHasError(suffix)
              ? <p id={id + key + suffix + '-error'} className="el-error" role="alert">{error}</p> : null;
            return <div key={key} className="meal-editor-metric">
              {!range && <><label htmlFor={id + key}>{title} ({unit})</label>
                <input id={id + key} type="text" inputMode="decimal" autoComplete="off" disabled={pending}
                  aria-invalid={fieldHasError() || undefined} aria-describedby={id + 'help' + (fieldHasError() ? ' ' + id + key + '-error' : '')}
                  value={form.metrics[key]} onChange={(event) => {
                    setPortionConfirmed(false);
                    const value=event.currentTarget.value;
                    setDraft(current=>current ? { ...current, metrics: { ...current.metrics, [key]: value } } : current);
                  }} />{fieldFeedback()}</>}
              <details className="diary-evidence">
                <summary>{title} range or source{evidence.kind !== 'reported' || evidence.source ? ' · ' + kindLabel[evidence.kind] : ''}</summary>
                <label htmlFor={id + key + '-kind'}>{title} value type</label>
                <select id={id + key + '-kind'} value={evidence.kind} disabled={pending} onChange={event => {
                  const kind = event.currentTarget.value as DetailInput['kind'];
                  if (kind === 'range' || range) {
                    setPortionConfirmed(false);
                    setDraft(current=>current ? { ...current, metrics: { ...current.metrics, [key]: '' },
                      details: { ...current.details, [key]: { ...(current.details[key]??emptyDetail), kind, low: '', high: '' } } } : current);
                  } else setEvidence({ kind });
                }}>{Object.entries(kindLabel).map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}</select>
                {range && <><label htmlFor={id + key + '-low'}>{title} lower end ({unit})</label>
                  <input id={id + key + '-low'} type="text" inputMode="decimal" value={evidence.low} disabled={pending}
                    aria-invalid={fieldHasError('-low') || undefined} aria-describedby={fieldHasError('-low') ? id + key + '-low-error' : undefined} onChange={event => setEvidence({ low: event.currentTarget.value })} />{fieldFeedback('-low')}
                  <label htmlFor={id + key + '-high'}>{title} upper end ({unit})</label>
                  <input id={id + key + '-high'} type="text" inputMode="decimal" value={evidence.high} disabled={pending}
                    aria-invalid={fieldHasError('-high') || undefined} aria-describedby={fieldHasError('-high') ? id + key + '-high-error' : undefined} onChange={event => setEvidence({ high: event.currentTarget.value })} />{fieldFeedback('-high')}</>}
                <label htmlFor={id + key + '-source'}>{title} source{evidence.kind === 'reported' ? ' (optional)' : ''}</label>
                <input id={id + key + '-source'} type="text" maxLength={120} value={evidence.source} disabled={pending}
                  aria-invalid={fieldHasError('-source') || undefined} aria-describedby={fieldHasError('-source') ? id + key + '-source-error' : undefined} placeholder="e.g. My estimate or package label" onChange={event => setEvidence({ source: event.currentTarget.value })} />{fieldFeedback('-source')}
              </details>
            </div>;
          })}</div>
        </details>
        {needsPortionConfirmation && <div className="meal-editor-portion-check"><label className="diary-confirm" htmlFor={id + 'confirm-portion'}>
          <input id={id + 'confirm-portion'} type="checkbox" checked={portionConfirmed} disabled={pending}
            aria-describedby={error && validationFocus?.fieldId === id + 'confirm-portion' ? id + 'portion-error' : undefined}
            onChange={(event) => setPortionConfirmed(event.currentTarget.checked)} />
          These nutrition values apply to the edited portion.
        </label>
          {error && validationFocus?.fieldId === id + 'confirm-portion' && <p id={id + 'portion-error'} className="el-error" role="alert">{error}</p>}
        </div>}
        {error && !invalid && !validationFocus && <p className="el-error meal-editor-save-error" role="alert">{error}</p>}
        <div className="meal-editor-actions">
          <button type="submit" disabled={pending}>{form.mode === 'edit' ? 'Save edit' : form.mode === 'repeat' ? 'Save repeat' : 'Log meal'}</button>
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
