'use client';

import type { RailOption, WatchResponse } from '@foggy/types';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { Skeleton } from '@/components/Skeleton';
import { StateBlock } from '@/components/StateBlock';
import { FrostCard } from '@/components/winter/FrostCard';
import { PixelTrain } from '@/components/winter/PixelDoodles';
import {
  btnPrimaryClass,
  btnSecondaryClass,
  winterInputClass,
} from '@/components/winter/PlayfulControls';
import { pageContainerClass, WinterHeroShell } from '@/components/winter/WinterHeroShell';
import { formatIstDateTime } from '@/lib/forecastText';
import { fetchWatchJson, getWatch } from '@/lib/watchApi';

type SwitchProps = { busy: boolean; choose: (train: string) => void };

function Option({ option, busy, choose }: SwitchProps & { option: RailOption }) {
  return (
    <article className="space-y-2.5 py-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="type-label text-accent">Sample train &middot; {option.service}</p>
        {option.cancelled && <strong className="text-blocked">Cancelled</strong>}
      </div>
      <p className="type-h3">Arrives {formatIstDateTime(option.arrival)}</p>
      <p className="type-small text-muted">Departs {formatIstDateTime(option.departure)}</p>
      <p className="type-body">Arrival difference from saved schedule: {option.deltaMinutes} min</p>
      <button
        type="button"
        disabled={busy || option.cancelled}
        onClick={() => choose(option.service)}
        className={btnPrimaryClass}
      >
        Switch to this
      </button>
    </article>
  );
}

function Choices({ id }: { id: string }) {
  const router = useRouter();
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [train, setTrain] = useState('');

  async function choose(train2Id: string) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setMessage('');
    const { response } = await fetchWatchJson<WatchResponse>(
      `/watches/${encodeURIComponent(id)}/switch`,
      { method: 'POST', body: JSON.stringify({ train2Id }) },
    );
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
    return (
      <StateBlock
        variant="error"
        title="Connection watch not found."
        body="Choose a saved connection on this device."
        action={{ label: 'Saved watches', href: '/#saved-watches' }}
      />
    );
  }
  const { alternatives, watch } = result;
  const leg = watch.verdict.leg2;
  return (
    <div className="space-y-6">
      <Link href={`/watch/saved/?id=${encodeURIComponent(id)}`} className={btnSecondaryClass}>
        Open saved connection
      </Link>
      {(busy || message) && (
        <p role="status" className="type-body">{busy ? 'Checking replacement train…' : message}</p>
      )}
      {watch.verdict.source === 'railradar' ? (
        <FrostCard>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              choose(train);
            }}
          >
            <p className="type-body">
              RailRadar will check the replacement train at {leg.fromCode} for {leg.toCode}. Seat availability isn&apos;t checked.
            </p>
            <label className="type-small block space-y-1.5">
              <span className="type-label block">Replacement onward train</span>
              <input
                required
                pattern="[0-9]{5,6}"
                inputMode="numeric"
                className={winterInputClass}
                value={train}
                onChange={(e) => setTrain(e.target.value)}
              />
            </label>
            <button type="submit" disabled={busy} className={btnPrimaryClass}>
              Switch to this
            </button>
          </form>
        </FrostCard>
      ) : alternatives ? (
        <div className="space-y-6">
          <FrostCard className="space-y-1.5">
            <p className="type-label text-accent">Sample timetable &middot; {leg.fromCode} to {leg.toCode}</p>
            <p className="type-body">Saved arrival {formatIstDateTime(leg.scheduledArrival)}</p>
            <p className="type-small text-muted">Seat availability isn&apos;t checked.</p>
          </FrostCard>
          <FrostCard tone="safe">
            <section className="space-y-2">
              <h2 className="type-h2">Recommended</h2>
              <Option busy={busy} choose={choose} option={alternatives.recommendation} />
            </section>
          </FrostCard>
          <FrostCard>
            <section className="space-y-2">
              <h2 className="type-h2">Other services</h2>
              <div className="divide-y divide-line">
                {alternatives.others.map((option) => (
                  <Option busy={busy} choose={choose} key={option.service} option={option} />
                ))}
              </div>
            </section>
          </FrostCard>
        </div>
      ) : (
        <StateBlock
          variant="empty"
          title="No alternatives available."
          body="No sample train fits this transfer right now."
        />
      )}
    </div>
  );
}

function AlternativesScreen() {
  const id = useSearchParams().get('id')?.trim() ?? '';
  return (
    <main className="w-full">
      <WinterHeroShell variant="compact" className="space-y-4">
        <Link href="/" className={btnSecondaryClass}>
          <span className="foggy-icon" aria-hidden="true">arrow_back</span>
          <span>Back to Today</span>
        </Link>
        <div className="flex items-center justify-between gap-6">
          <h1 className="type-h1">Alternative onward trains</h1>
          <PixelTrain className="hidden h-12 w-14 shrink-0 sm:block" />
        </div>
      </WinterHeroShell>
      <div className={`${pageContainerClass} py-10`}>
        <div className="max-w-3xl">
          <Choices key={id} id={id} />
        </div>
      </div>
    </main>
  );
}

export default function AlternativesPage() {
  return (
    <Suspense fallback={<Skeleton />}>
      <AlternativesScreen />
    </Suspense>
  );
}
