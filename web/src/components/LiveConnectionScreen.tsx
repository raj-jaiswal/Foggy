'use client';

import type { ApiResult, ConnectionEvaluation, LiveConnectionEvaluation, TrainLeg } from '@foggy/types';
import Link from 'next/link';
import { type FormEvent, useRef, useState } from 'react';
import { StateBlock } from '@/components/StateBlock';
import { createWatch } from '@/lib/watchApi';
import { evaluateConnection } from '@/lib/api';
import { formatIstDateTime } from '@/lib/forecastText';

const field = 'type-data mt-2 block min-h-12 w-full min-w-0 rounded-sm border border-line bg-surface px-3 focus:outline-accent';
const button = 'type-body min-h-12 rounded-sm bg-accent px-5 font-semibold text-white disabled:opacity-60';

function Report({ leg, arrival }: { leg: TrainLeg; arrival: boolean }) {
  return (
    <section className="space-y-2 border-t border-line py-4">
      <h2 className="type-label">Train {leg.trainNumber} &middot; Expected {arrival ? 'arrival' : 'departure'}</h2>
      <p className="type-h2">{formatIstDateTime(arrival ? leg.expectedArrival : leg.expectedDeparture)}</p>
      <p className="type-data">Delay {leg.delayMinutes} min &middot; Platform {leg.platform}</p>
      <p className="type-small text-muted">RailRadar report &middot; {formatIstDateTime(leg.lastReportAt)}</p>
    </section>
  );
}

export function LiveVerdict({ result }: { result: LiveConnectionEvaluation }) {
  return (
    <section aria-label="Connection verdict" className="space-y-3">
      <p className="type-label">S5 &middot; {result.provider} &middot; {result.verdict}</p>
      <h1 className="type-h1">{result.verdictLine}</h1>
      <p className="type-body">Includes {result.walkMinutes} min walking and a {result.boardingBuffer} min boarding buffer.</p>
      <p className="type-small">Model score {result.score}/99. {result.scoreLabel}</p>
      <Report leg={result.leg1} arrival />
      <Report leg={result.leg2} arrival={false} />
      <p className="type-body">Latest arrival &middot; {formatIstDateTime(result.impossibleAt)}</p>
      <p className="type-small">Seat availability is unverified.</p>
    </section>
  );
}

/** Keep S5 in this view so navigation or hydration never repeats a paid lookup. */
export function LiveConnectionScreen() {
  const [result, setResult] = useState<ApiResult<ConnectionEvaluation> | null>(null);
  const [saved, setSaved] = useState('');
  const [error, setError] = useState('');
  async function save(verdict: LiveConnectionEvaluation) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      const {response} = await createWatch({
        train1Id:verdict.leg1.trainNumber, train2Id:verdict.leg2.trainNumber,
        serviceDate:verdict.leg1.scheduledArrival.slice(0,10), interchange:verdict.interchange.code,
        walkMinutes:verdict.walkMinutes, boardingBuffer:verdict.boardingBuffer,
      });
      if (response.ok) setSaved(response.watch.id);
      else setError(response.error.message);
    } finally {
      setBusy(false);
      pending.current = false;
    }
  }
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    const form = new FormData(event.currentTarget);
    const value = (key: string) => String(form.get(key)).trim();
    pending.current = true;
    setBusy(true);
    try {
      setResult(await evaluateConnection({
        train1Id: value('train1Id'), train2Id: value('train2Id'), serviceDate: value('serviceDate'),
        interchange: value('interchange').toUpperCase(), walkMinutes: Number(value('walkMinutes')),
        boardingBuffer: Number(value('boardingBuffer')),
      }));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return (
    <main className="mx-auto max-w-xl space-y-5 pb-8">
      <Link href="/" className="type-small inline-flex min-h-12 items-center underline underline-offset-4">Back to Today</Link>
      <form hidden={!!result} onSubmit={submit}>
        <fieldset disabled={busy} className="min-w-0 space-y-5">
          <p className="type-label">S4 &middot; Live connection &middot; RailRadar</p>
          <h1 className="type-h1">Check a train connection</h1>
          <div className="grid grid-cols-2 gap-3">
            <label className="type-small min-w-0">Incoming train
              <input className={field} name="train1Id" inputMode="numeric" required pattern="[0-9]{5,6}" />
            </label>
            <label className="type-small min-w-0">Onward train
              <input className={field} name="train2Id" inputMode="numeric" required pattern="[0-9]{5,6}" />
            </label>
          </div>
          <label className="type-small block">Interchange station code
            <input name="interchange" required pattern="[A-Za-z]{2,5}" placeholder="DDU" className={`${field} uppercase`} />
          </label>
          <label className="type-small block">Transfer date at the interchange (IST)
            <input type="date" name="serviceDate" className={field} required />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="type-small min-w-0">Walk (min)
              <input type="number" name="walkMinutes" min="0" max="1440" required defaultValue="8" className={field} />
            </label>
            <label className="type-small min-w-0">Boarding buffer (min)
              <input type="number" name="boardingBuffer" min="0" max="1440" required defaultValue="4" className={field} />
            </label>
          </div>
          <p className="type-small">Both trains must call at the interchange on the same IST date. Each check uses up to two RailRadar requests.</p>
          <button type="submit" className={button}>{busy ? 'Checking trains...' : 'See verdict'}</button>
        </fieldset>
      </form>
      {result && (
        <>
          {!result.ok ? <StateBlock variant="error" title="Could not check connection." body={result.error.message} />
            : result.source === 'railradar' ? <LiveVerdict result={result} />
            : <StateBlock variant="partial" title="Cannot confirm connection."
                body={result.source === 'unavailable' ? result.verdictLine : 'API mode changed. Reload to continue.'} />}
          {result.ok && result.source === 'railradar' && (
            <div className="space-y-2">
              {saved ? <Link href={`/watch/saved/?id=${encodeURIComponent(saved)}`} className="underline">Open saved watch</Link>
                : <button type="button" disabled={busy} className={button} onClick={() => save(result)}>Save connection watch</button>}
              {error && <p role="status">{error}</p>}
            </div>
          )}
          <button type="button" disabled={busy} className={button} onClick={() => {
            setSaved(''); setError(''); setResult(null);
          }}>Edit connection</button>
        </>
      )}
    </main>
  );
}
