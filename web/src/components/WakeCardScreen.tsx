'use client';

import { ShareAction } from '@/components/ShareAction';

import type { DepartureWatch, StorageMode } from '@foggy/types';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { routeLabel } from '@/components/RouteFields';
import { StateBlock } from '@/components/StateBlock';
import { WakeHistory } from '@/components/WakeHistory';
import { WatchRecheck } from '@/components/WatchRecheck';
import { FrostCard } from '@/components/winter/FrostCard';
import { PixelAlarm } from '@/components/winter/PixelDoodles';
import { btnPrimaryClass, btnSecondaryClass } from '@/components/winter/PlayfulControls';
import { pageContainerClass, WinterHeroShell } from '@/components/winter/WinterHeroShell';
import { getApiBase } from '@/lib/api';
import { formatIstDateTime, formatIstHour } from '@/lib/forecastText';
import { buildDepartureIcs } from '@/lib/ics';
import { describeWatchError, getWatch } from '@/lib/watchApi';

/** Render saved Departure wake card from GET /watches/{id} without recalculating. */
export function WakeCardScreen() {
  const searchParams = useSearchParams();
  const id = searchParams.get('id')?.trim() ?? '';

  const [loading, setLoading] = useState(false);
  const [errorState, setErrorState] = useState<{
    status: number;
    message: string;
    connectionId?: string;
  } | null>(null);
  const [watch, setWatch] = useState<DepartureWatch | null>(null);
  const [storageMode, setStorageMode] = useState<StorageMode | null>(null);
  const [downloaded, setDownloaded] = useState(false);
  const seqRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  const apiBase = getApiBase();

  const loadWakeCard = () => {
    if (!apiBase || !id) {
      setLoading(false);
      setWatch(null);
      setErrorState(null);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const seq = ++seqRef.current;

    setLoading(true);
    setWatch(null);
    setErrorState(null);
    setDownloaded(false);

    getWatch(id, controller.signal).then((outcome) => {
      if (controller.signal.aborted || seq !== seqRef.current) return;
      setLoading(false);
      if (outcome.response.ok) {
        if (outcome.response.watch.kind !== 'departure') {
          setErrorState({
            status: 400,
            message: 'This ID belongs to a connection watch, not a departure wake card.',
            connectionId: outcome.response.watch.id,
          });
          return;
        }
        setWatch(outcome.response.watch);
        setStorageMode(outcome.response.storageMode);
        return;
      }
      setErrorState({
        status: outcome.status,
        message: describeWatchError(outcome.status, outcome.response.error.code, outcome.response.error.message),
      });
    });
  };

  useEffect(() => {
    if (!apiBase || !id) {
      setLoading(false);
      setWatch(null);
      setErrorState(null);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const seq = ++seqRef.current;

    setLoading(true);
    setWatch(null);
    setErrorState(null);
    setDownloaded(false);

    getWatch(id, controller.signal).then((outcome) => {
      if (controller.signal.aborted || seq !== seqRef.current) return;
      setLoading(false);
      if (outcome.response.ok) {
        if (outcome.response.watch.kind !== 'departure') {
          setErrorState({
            status: 400,
            message: 'This ID belongs to a connection watch, not a departure wake card.',
            connectionId: outcome.response.watch.id,
          });
          return;
        }
        setWatch(outcome.response.watch);
        setStorageMode(outcome.response.storageMode);
        return;
      }
      setErrorState({
        status: outcome.status,
        message: describeWatchError(outcome.status, outcome.response.error.code, outcome.response.error.message),
      });
    });

    return () => controller.abort();
  }, [apiBase, id]);

  const handleDownloadIcs = () => {
    if (!watch) return;
    const content = buildDepartureIcs(watch);
    const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `foggy-wake-${watch.inputs.routeId}.ics`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
    setDownloaded(true);
  };

  const wakePassed = watch ? Date.parse(watch.plan.wakeBy) < Date.now() : false;

  return (
    <main className="w-full">
      <WinterHeroShell variant="compact">
        <div className="flex flex-wrap items-center gap-3">
          <Link href="/#saved-watches" className={btnSecondaryClass}>
            <span className="foggy-icon" aria-hidden="true">arrow_back</span>
            <span>Back to Saved watches</span>
          </Link>
          <Link href="/watch/departure/new/" className={btnSecondaryClass}>
            New departure watch
          </Link>
        </div>
      </WinterHeroShell>

      <div className={`${pageContainerClass} py-10`}>
        {!id ? (
          <StateBlock
            variant="error"
            title="This watch isn't saved on this device."
            body="No watch ID was provided."
            action={{ label: 'Back to Today', href: '/' }}
          />
        ) : !apiBase ? (
          <StateBlock variant="error" title="Wake card unavailable" body="Connect to the Foggy server to open saved wake cards." />
        ) : loading ? (
          <StateBlock
            variant="loading"
            title="Loading your wake card…"
            body="Opening your saved morning schedule."
          />
        ) : errorState ? (
          <StateBlock
            variant="error"
            title={errorState.status === 404 ? "This watch isn't saved on this device." : 'Could not open wake card.'}
            body={errorState.message}
            action={
              errorState.connectionId
                ? { label: 'Open connection watch', href: `/watch/saved/?id=${encodeURIComponent(errorState.connectionId)}` }
                : errorState.status === 404
                  ? { label: 'Back to Today', href: '/' }
                  : { label: 'Try again', onClick: loadWakeCard }
            }
          />
        ) : watch ? (
          <div className="space-y-8">
            {wakePassed ? (
              <StateBlock
                variant="partial"
                title="This wake time has already passed"
                body="Showing the snapshot as it was saved without shifting times forward."
              />
            ) : null}

            <FrostCard tone="ember" className="space-y-5">
              <section aria-label="Saved wake card" className="space-y-4">
                <p className="type-small text-muted">
                  {watch.plan.dataMode === 'live' ? 'Live · Open-Meteo forecast' : `Sample demo · ${watch.plan.source}`} · Computed {formatIstDateTime(watch.plan.computedAt)} · Saved {formatIstDateTime(watch.createdAt)}
                </p>

                {storageMode === 'memory' ? (
                  <p className="type-small text-muted">
                    Kept in temporary memory until the local server restarts.
                  </p>
                ) : null}

                <div className="flex items-start justify-between gap-6">
                  <div className="space-y-1.5">
                    <p className="type-label text-ember-ink">
                      Wake card · {watch.inputs.routeId} ({watch.inputs.mode})
                    </p>
                    <p className="type-small text-muted">Wake up by</p>
                    <h1 className="type-data-display">{formatIstHour(watch.plan.wakeBy)} IST</h1>
                    <p className="type-small text-muted">{formatIstDateTime(watch.plan.wakeBy)}</p>
                  </div>
                  <PixelAlarm className="h-14 w-14 shrink-0" />
                </div>

                <div className="rounded-[var(--radius-sm)] border border-ember/30 bg-white/80 p-4">
                  <p className="type-h2">Leave by {formatIstDateTime(watch.plan.leaveBy)}</p>
                  <p className="type-small mt-1 text-muted">Arrive by {formatIstDateTime(watch.plan.deadline)}</p>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button type="button" onClick={handleDownloadIcs} className={btnPrimaryClass}>
                    Download calendar reminder (.ics)
                  </button>
                  {downloaded ? (
                    <span className="type-small font-medium text-safe">
                      Downloaded a calendar file with an alarm at your wake time.
                    </span>
                  ) : null}
                </div>

                <p className="type-small text-muted">
                  Import the file to enable the wake-time alarm in your calendar. Foggy itself sends no push notifications.
                </p>
              </section>
            </FrostCard>

            <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
              <FrostCard className="space-y-3 lg:col-span-7">
                <section aria-label="Arithmetic" className="space-y-3">
                  <h2 className="type-h3">How this schedule was built</h2>
                  <ol className="space-y-2.5 pt-1">
                    {watch.plan.arithmetic.map((line) => (
                      <li key={line} className="rounded-[var(--radius-sm)] bg-bg/70 px-3.5 py-2.5 type-data-small text-ink">
                        {line}
                      </li>
                    ))}
                  </ol>
                </section>
              </FrostCard>

              <FrostCard className="space-y-3 lg:col-span-5">
                <section aria-label="Assumed fog and provenance" className="space-y-3">
                  <h2 className="type-h3">Fog &amp; route details</h2>
                  <div className="space-y-2.5 pt-1">
                    <p className="type-small text-ink">
                      Fog level: {watch.plan.fogBand} (×{watch.plan.fogMultiplier}, +
                      {watch.plan.fogExtraMinutes} min extra cushion)
                    </p>
                    <p className="type-small text-muted">
                      {watch.plan.dataMode === 'live' ? 'Forecast' : 'Sample'} visibility:{' '}
                      {watch.plan.visibilityAtDeparture.value !== null
                        ? `${watch.plan.visibilityAtDeparture.value} m`
                        : 'unavailable'}
                      {watch.plan.dataMode === 'live' && watch.plan.visibilityAtDeparture.validAt &&
                        ` at ${formatIstHour(watch.plan.visibilityAtDeparture.validAt)} IST`}
                    </p>
                    <p className="type-small text-muted">
                      Route: {routeLabel(watch.plan.routeSource)}. Base drive {watch.plan.freeFlowSeconds} s →{' '}
                      {watch.plan.baseMinutes} min ({watch.plan.mode} ×{watch.plan.modeMultiplier}) →{' '}
                      {watch.plan.travelMinutes} min total travel.
                    </p>
                  </div>
                </section>
              </FrostCard>
            </div>

            <ShareAction key={watch.id} watchId={watch.id} wake />
            <WatchRecheck watch={watch} update={(next) => { if (next.kind === 'departure') setWatch(next); }} />
            <WakeHistory entries={watch.fixtureHistory} />
          </div>
        ) : null}
      </div>
    </main>
  );
}
