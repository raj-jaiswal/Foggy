'use client';

import type { RailOption, WatchResponse } from '@foggy/types';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { Skeleton } from '@/components/Skeleton';
import { StateBlock } from '@/components/StateBlock';
import { formatIstDateTime } from '@/lib/forecastText';
import { fetchWatchJson, getWatch } from '@/lib/watchApi';

type SwitchProps = { busy:boolean; choose:(train:string)=>void };

function Option({ option, busy, choose }: SwitchProps & { option: RailOption }) {
  return (
    <article className="space-y-2 py-4">
      <p className="type-label">Synthetic &middot; {option.service}</p>
      {option.cancelled && <strong className="text-blocked">Cancelled</strong>}
      <p className="type-h3">Arrival {formatIstDateTime(option.arrival)}</p>
      <p className="type-data-small">Departure {formatIstDateTime(option.departure)}</p>
      <p className="type-body">Arrival difference from saved schedule: {option.deltaMinutes} min</p>
      <button type="button" disabled={busy || option.cancelled} onClick={() => choose(option.service)}
        className="min-h-11 rounded-sm bg-accent px-4 font-semibold text-white disabled:opacity-50">Switch to this</button>
    </article>
  );
}

function Choices({ id }: { id: string }) {
  const router = useRouter();
  const pending = useRef(false);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');
  const [train,setTrain] = useState('');
  async function choose(train2Id:string) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setMessage('');
    const {response} = await fetchWatchJson<WatchResponse>(`/watches/${encodeURIComponent(id)}/switch`,
      {method:'POST',body:JSON.stringify({train2Id})});
    if (response.ok) {
      router.replace(`/watch/saved/?id=${encodeURIComponent(id)}`);
      return;
    }
    setMessage(response.error.message);
    pending.current = false;
    setBusy(false);
  }
  const [result, setResult] = useState<WatchResponse | null>(null);
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    getWatch(id, controller.signal).then(({ response }) => {
      if (!controller.signal.aborted) setResult(response);
    });
    return () => controller.abort();
  }, [id]);

  if (id && !result) return <Skeleton />;
  if (result && !result.ok && result.error.code !== 'NOT_FOUND') {
    return <StateBlock variant="error" title="Could not load alternatives." body={result.error.message} />;
  }
  if (!result?.ok || result.watch.kind !== 'connection') {
    return <StateBlock variant="error" title="Connection watch not found."
      body="Choose a saved connection on this device." action={{ label:'Saved watches', href:'/#saved-watches' }} />;
  }
  const { alternatives, watch } = result;
  const leg = watch.verdict.leg2;
  return (
    <>
      <Link href={`/watch/saved/?id=${encodeURIComponent(id)}`} className="type-small underline underline-offset-4">Open saved connection</Link>
      <p role="status" className="type-body">{busy ? 'Checking replacement...' : message}</p>
      {watch.verdict.source === 'railradar' ? (
        <form className="space-y-4" onSubmit={e=>{e.preventDefault();choose(train);}}>
          <p>RailRadar will check the replacement at {leg.fromCode} for the saved destination {leg.toCode}. Seat availability is unverified.</p>
          <label className="type-small block">Replacement onward train
            <input required pattern="[0-9]{5,6}" inputMode="numeric" className="type-data block min-h-12 w-full border border-line px-3"
              value={train} onChange={e=>setTrain(e.target.value)} />
          </label>
          <button type="submit" disabled={busy} className="min-h-11 rounded-sm bg-accent px-4 text-white">Switch to this</button>
        </form>
      ) : alternatives ? (
        <>
          <div className="space-y-2">
            <p className="type-label text-accent">Synthetic timetable &middot; {leg.fromCode} to {leg.toCode}</p>
            <p className="type-body">Saved arrival {formatIstDateTime(leg.scheduledArrival)}</p>
            <p className="type-small">Seat availability is unverified.</p>
          </div>
          <section className="rounded-card border border-line bg-surface px-4 pt-4">
            <h2 className="type-h2">Recommended</h2>
            <Option busy={busy} choose={choose} option={alternatives.recommendation} />
          </section>
          <section>
            <h2 className="type-h2">Other services</h2>
            <div className="divide-y divide-line">
              {alternatives.others.map(option => <Option busy={busy} choose={choose} key={option.service} option={option} />)}
            </div>
          </section>
        </>
      ) : <StateBlock variant="empty" title="No alternatives available." body="No synthetic service fits this transfer." />}
    </>
  );
}

function AlternativesScreen() {
  const id = useSearchParams().get('id')?.trim() ?? '';
  return (
    <main className="mx-auto max-w-xl space-y-5 pb-8">
      <Link href="/" className="type-small inline-flex min-h-12 items-center underline underline-offset-4">Back to Today</Link>
      <h1 className="type-h1">Connection alternatives</h1>
      <Choices key={id} id={id} />
    </main>
  );
}

export default function AlternativesPage() {
  return <Suspense fallback={<Skeleton />}><AlternativesScreen /></Suspense>;
}
