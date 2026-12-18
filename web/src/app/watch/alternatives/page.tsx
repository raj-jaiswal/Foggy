'use client';

import type { RailOption, WatchResponse } from '@foggy/types';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { Skeleton } from '@/components/Skeleton';
import { StateBlock } from '@/components/StateBlock';
import { formatIstDateTime } from '@/lib/forecastText';
import { getWatch } from '@/lib/watchApi';

function Option({ option }: { option: RailOption }) {
  return (
    <article className="space-y-2 py-4">
      <p className="type-label">Synthetic &middot; {option.service}</p>
      {option.cancelled && <strong className="text-blocked">Cancelled</strong>}
      <p className="type-h3">Arrival {formatIstDateTime(option.arrival)}</p>
      <p className="type-data-small">Departure {formatIstDateTime(option.departure)}</p>
      <p className="type-body">{option.deltaMinutes} min later than the saved schedule</p>
    </article>
  );
}

function Choices({ id }: { id: string }) {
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
      {alternatives ? (
        <>
          <div className="space-y-2">
            <p className="type-label text-accent">Synthetic timetable &middot; {leg.fromCode} to {leg.toCode}</p>
            <p className="type-body">Saved arrival {formatIstDateTime(leg.scheduledArrival)}</p>
            <p className="type-small">Seat availability is unverified.</p>
          </div>
          <section className="rounded-card border border-line bg-surface px-4 pt-4">
            <h2 className="type-h2">Recommended</h2>
            <Option option={alternatives.recommendation} />
          </section>
          <section>
            <h2 className="type-h2">Other services</h2>
            <div className="divide-y divide-line">
              {alternatives.others.map(option => <Option key={option.service} option={option} />)}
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
