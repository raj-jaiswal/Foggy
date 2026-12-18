'use client';

import type { DepartureWatch, StorageMode } from '@foggy/types';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { routeLabel } from '@/components/RouteFields';
import { WatchRecheck } from '@/components/WatchRecheck';
import { WakeHistory } from '@/components/WakeHistory';
import { StateBlock } from '@/components/StateBlock';
import { getApiBase } from '@/lib/api';
import { formatIstDateTime, formatIstHour } from '@/lib/forecastText';
import { buildDepartureIcs } from '@/lib/ics';
import { describeWatchError, getWatch } from '@/lib/watchApi';

/** Render S9 saved Departure wake card from GET /watches/{id} without recalculating. */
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
      if (controller.signal.aborted || seq !== seqRef.current) {
        return;
      }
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
        message: describeWatchError(
          outcome.status,
          outcome.response.error.code,
          outcome.response.error.message,
        ),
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
      if (controller.signal.aborted || seq !== seqRef.current) {
        return;
      }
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
        message: describeWatchError(
          outcome.status,
          outcome.response.error.code,
          outcome.response.error.message,
        ),
      });
    });

    return () => controller.abort();
  }, [apiBase, id]);

  const handleDownloadIcs = () => {
    if (!watch) {
      return;
    }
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
    <main className="space-y-6 py-4">
      <header className="space-y-3 border-b border-line pb-4">
        <div className="flex flex-wrap items-center gap-4">
          <Link
            href="/#saved-watches"
            className="inline-flex min-h-11 items-center gap-1 type-body text-ink underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <span className="foggy-icon" aria-hidden="true">
              arrow_back
            </span>
            <span>Back to Saved watches</span>
          </Link>
          <Link
            href="/watch/departure/new/"
            className="inline-flex min-h-11 items-center px-2 type-body text-ink underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            S8 setup
          </Link>
        </div>
      </header>

      {!id ? (
        <StateBlock
          variant="error"
          title="This watch isn't saved on this device."
          body="No watch ID was provided."
          action={{ label: 'Back to Today', href: '/' }}
        />
      ) : !apiBase ? (
        <StateBlock
          variant="error"
          title="Wake card unavailable."
          body="API base URL is not configured."
        />
      ) : loading ? (
        <StateBlock
          variant="loading"
          title="Loading wake card…"
          body="Reading the stored departure snapshot for this device."
        />
      ) : errorState ? (
        <StateBlock
          variant="error"
          title={
            errorState.status === 404
              ? "This watch isn't saved on this device."
              : 'Could not open wake card.'
          }
          body={errorState.message}
          action={
            errorState.connectionId
              ? {
                  label: 'Open connection watch',
                  href: `/watch/saved/?id=${encodeURIComponent(errorState.connectionId)}`,
                }
              : errorState.status === 404
                ? { label: 'Back to Today', href: '/' }
                : { label: 'Retry', onClick: loadWakeCard }
          }
        />
      ) : watch ? (
        <>
          {wakePassed ? (
            <StateBlock
              variant="partial"
              title="This wake time has already passed."
              body="Showing the saved snapshot without rolling the wake time forward."
            />
          ) : null}

          <section aria-label="Saved wake card" className="space-y-4 border-b border-line pb-6">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="type-data-small text-ink">Mode: Synthetic demo</span>
              <span className="type-data-small text-muted">Source: {watch.plan.source}</span>
              <span className="type-data-small text-muted">
                Computed: {formatIstDateTime(watch.plan.computedAt)}
              </span>
              <span className="type-data-small text-muted">
                Saved: {formatIstDateTime(watch.createdAt)}
              </span>
            </div>

            {storageMode === 'memory' ? (
              <p className="type-small text-muted">
                Local memory: saved watches disappear when the API restarts.
              </p>
            ) : null}

            <div className="space-y-1">
              <p className="type-label">
                S9 · Wake card · {watch.inputs.routeId} ({watch.inputs.mode})
              </p>
              <p className="type-small text-muted">Wake at</p>
              <h1 className="type-data-display">{formatIstHour(watch.plan.wakeBy)} IST</h1>
              <p className="type-data-small">{formatIstDateTime(watch.plan.wakeBy)}</p>
            </div>

            <div className="space-y-1">
              <p className="type-h2">Leave by {formatIstDateTime(watch.plan.leaveBy)}</p>
              <p className="type-data-small">
                Deadline: {formatIstDateTime(watch.plan.deadline)}
              </p>
            </div>

            <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:items-center">
              <button
                type="button"
                onClick={handleDownloadIcs}
                className="inline-flex min-h-12 w-full items-center justify-center rounded-[var(--radius-card)] bg-accent px-6 type-body font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:w-auto"
              >
                Download demo calendar file
              </button>
              {downloaded ? (
                <span className="type-small text-safe">
                  Downloaded .ics (synthetic demo, no alarm).
                </span>
              ) : null}
            </div>

            <p className="type-small text-muted">
              Foggy sends no reminder or alarm in this demo. It cannot ring your phone.
            </p>
          </section>

          <div className="grid grid-cols-1 gap-8 border-b border-line pb-6 lg:grid-cols-12">
            <section aria-label="Arithmetic" className="space-y-2 lg:col-span-7">
              <h2 className="type-label">Backend arithmetic</h2>
              <ol className="space-y-2 border-t border-line pt-3">
                {watch.plan.arithmetic.map((line) => (
                  <li key={line} className="type-data-small text-ink">
                    {line}
                  </li>
                ))}
              </ol>
            </section>

            <section aria-label="Assumed fog and provenance" className="space-y-2 lg:col-span-5">
              <h2 className="type-label">Assumed fog &amp; route inputs</h2>
              <div className="space-y-1 border-t border-line pt-3">
                <p className="type-data-small text-ink">
                  Fog band: {watch.plan.fogBand} (×{watch.plan.fogMultiplier}, +
                  {watch.plan.fogExtraMinutes} min assumed fog)
                </p>
                <p className="type-data-small">
                  Synthetic visibility:{' '}
                  {watch.plan.visibilityAtDeparture.value !== null
                    ? `${watch.plan.visibilityAtDeparture.value} m`
                    : 'unavailable'}{' '}
                  (assumed: {String(watch.plan.visibilityAtDeparture.assumed)})
                </p>
                <p className="type-data-small">
                  Route source: {routeLabel(watch.plan.routeSource)}.
                  Free-flow route: {watch.plan.freeFlowSeconds} s → {watch.plan.baseMinutes} min
                  base ({watch.plan.mode} ×{watch.plan.modeMultiplier}) →{' '}
                  {watch.plan.travelMinutes} min travel
                </p>
              </div>
            </section>
          </div>
          <WatchRecheck watch={watch} update={next => { if (next.kind === 'departure') setWatch(next); }} />
          <WakeHistory entries={watch.fixtureHistory} />
        </>
      ) : null}
    </main>
  );
}
