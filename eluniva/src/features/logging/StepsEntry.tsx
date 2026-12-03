import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type { StepLog } from '../../domain/models';
import { parseManualSteps } from './validation';

export interface StepsEntryProps {
  date: string;
  steps: StepLog | null;
  saveSteps: (log: StepLog) => Promise<void>;
  onClose?: () => void;
}

export function StepsEntry({ date, steps, saveSteps, onClose }: StepsEntryProps) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const inFlight = useRef(false);
  const pendingId = useRef<string | null>(null);
  const [raw, setRaw] = useState(steps?.steps.toString() ?? '');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [status, setStatus] = useState('');
  useEffect(() => {
    setRaw(steps?.steps.toString() ?? '');
    setError('');
    setInvalid(false);
  }, [date, steps]);
  useEffect(() => { pendingId.current = null; setStatus(''); }, [date]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    setStatus('');
    const parsed = parseManualSteps(raw);
    if (!parsed.ok) {
      setError(parsed.error);
      setInvalid(true);
      input.current?.focus();
      return;
    }
    if (parsed.value === null) { setError('Enter a whole number to save steps, or leave the field blank.'); return; }
    inFlight.current = true;
    setPending(true);
    setError('');
    setInvalid(false);
    try {
      pendingId.current ??= steps?.id ?? crypto.randomUUID();
      await saveSteps({ id: pendingId.current, date, steps: parsed.value });
      setStatus('Manual steps saved.');
    } catch {
      setError('Steps were not saved. Try saving again.');
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  return <form onSubmit={submit} noValidate>
    <div className="row">
      <div>
        <label htmlFor={id}>Demo steps</label>
        <input id={id} ref={input} type="text" inputMode="numeric" autoComplete="off"
          value={raw} onChange={(event) => setRaw(event.currentTarget.value)}
          aria-invalid={invalid || undefined} aria-describedby={id + '-help ' + id + '-error'} />
      </div>
      <button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save steps'}</button>
      {onClose && <button className="secondary" type="button" onClick={onClose}>Close</button>}
    </div>
    <p id={id + '-help'} className="small">Optional. Enter demo steps for <time dateTime={date}>{date}</time>. Leave blank if not recorded.</p>
    <p id={id + '-error'} className="el-error" role={error ? 'alert' : undefined}>{error}</p>
    <p role="status">{status}</p>
  </form>;
}
