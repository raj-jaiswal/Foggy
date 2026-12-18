'use client';

import type { SavedWatch, StorageMode } from '@foggy/types';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { StateBlock } from '@/components/StateBlock';
import { formatIstDateTime, formatIstHour } from '@/lib/forecastText';
import { describeWatchError, listWatches } from '@/lib/watchApi';

export interface SavedWatchesSectionProps {
  apiBase: string;
}

/** Render the separate Saved watches section on Today with independent loading/error/Retry states. */
export function SavedWatchesSection({ apiBase }: SavedWatchesSectionProps) {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [watches, setWatches] = useState<SavedWatch[]>([]);
  const [storageMode, setStorageMode] = useState<StorageMode | null>(null);
  const seqRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  const loadList = () => {
    if (!apiBase) {
      setLoading(false);
      setErrorMsg(null);
      setWatches([]);
      setStorageMode(null);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const seq = ++seqRef.current;

    setLoading(true);
    setErrorMsg(null);

    listWatches(20, controller.signal).then((outcome) => {
      if (controller.signal.aborted || seq !== seqRef.current) {
        return;
      }
      setLoading(false);
      if (outcome.response.ok) {
        setWatches(outcome.response.watches);
        setStorageMode(outcome.response.storageMode);
        return;
      }
      setWatches([]);
      setErrorMsg(
        describeWatchError(
          outcome.status,
          outcome.response.error.code,
          outcome.response.error.message,
        ),
      );
    });
  };

  useEffect(() => {
    if (!apiBase) {
      setLoading(false);
      setErrorMsg(null);
      setWatches([]);
      setStorageMode(null);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const seq = ++seqRef.current;

    setLoading(true);
    setErrorMsg(null);

    listWatches(20, controller.signal).then((outcome) => {
      if (controller.signal.aborted || seq !== seqRef.current) {
        return;
      }
      setLoading(false);
      if (outcome.response.ok) {
        setWatches(outcome.response.watches);
        setStorageMode(outcome.response.storageMode);
        return;
      }
      setWatches([]);
      setErrorMsg(
        describeWatchError(
          outcome.status,
          outcome.response.error.code,
          outcome.response.error.message,
        ),
      );
    });

    return () => controller.abort();
  }, [apiBase]);

  return (
    <section
      id="saved-watches"
      aria-label="Saved watches"
      className="space-y-3 border-b border-line pb-6"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-2">
          <h2 className="type-label">Saved watches</h2>
          {storageMode === 'memory' ? (
            <span className="type-small text-muted">
              Local memory: saved watches disappear when the API restarts.
            </span>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/watch/departure/new/"
            className="inline-flex min-h-11 items-center type-small text-ink underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            New departure watch
          </Link>
          <Link
            href="/watch/connection/new/"
            className="inline-flex min-h-11 items-center type-small text-ink underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            New connection watch
          </Link>
        </div>
      </div>

      {!apiBase ? (
        <StateBlock
          variant="empty"
          title="Saved watches unavailable."
          body="Configure NEXT_PUBLIC_API_BASE to save and list watches on this device."
        />
      ) : loading ? (
        <StateBlock
          variant="loading"
          title="Loading saved watches…"
          body="Reading saved connection snapshots for this browser."
        />
      ) : errorMsg ? (
        <StateBlock
          variant="error"
          title="Could not load saved watches."
          body={errorMsg}
          action={{ label: 'Retry', onClick: loadList }}
        />
      ) : watches.length === 0 ? (
        <StateBlock
          variant="empty"
          title="No watches saved on this device yet."
          body="Save a connection snapshot from S4 setup to reopen it here later."
          action={{ label: 'Open S4 setup', href: '/watch/connection/new/' }}
        />
      ) : (
        <div className="border-t border-line">
          {watches.map((watch) => {
            if (watch.kind === 'departure') {
              return (
                <Link
                  key={watch.id}
                  href={`/watch/wake/?id=${encodeURIComponent(watch.id)}`}
                  className="relative flex min-h-16 items-center justify-between gap-4 border-b border-line py-3 pl-4 pr-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  <span
                    aria-hidden="true"
                    className="absolute top-2 bottom-2 left-0 w-1 rounded-[var(--radius-sm)] bg-safe"
                  />
                  <div className="min-w-0">
                    <p className="type-label">
                      Departure · {watch.inputs.routeId} ({watch.inputs.mode})
                    </p>
                    <p className="type-h3 truncate">
                      Wake {formatIstHour(watch.plan.wakeBy)} · Leave{' '}
                      {formatIstHour(watch.plan.leaveBy)} IST
                    </p>
                    <p className="type-data-small truncate">
                      Saved {formatIstDateTime(watch.createdAt)} · {watch.plan.source}
                    </p>
                  </div>
                  <span className="type-data shrink-0 text-ink">
                    {formatIstHour(watch.plan.wakeBy)}
                  </span>
                </Link>
              );
            }

            return (
              <Link
                key={watch.id}
                href={`/watch/saved/?id=${encodeURIComponent(watch.id)}`}
                className="relative flex min-h-16 items-center justify-between gap-4 border-b border-line py-3 pl-4 pr-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                <span
                  aria-hidden="true"
                  className={`absolute top-2 bottom-2 left-0 w-1 rounded-[var(--radius-sm)] ${
                    watch.verdict.verdict === 'blocked'
                      ? 'bg-blocked'
                      : watch.verdict.verdict === 'safe'
                        ? 'bg-safe'
                        : 'bg-accent'
                  }`}
                />
                <div className="min-w-0">
                  <p className="type-label">
                    {watch.inputs.train1Id} → {watch.inputs.train2Id} at {watch.inputs.interchange}{' '}
                    · {watch.verdict.source === 'railradar' ? 'RailRadar' : watch.verdict.fixtureCase}
                  </p>
                  <p className="type-h3 truncate">{watch.verdict.verdictLine}</p>
                  <p className="type-data-small truncate">
                    Saved {formatIstDateTime(watch.createdAt)} · {watch.verdict.source}
                  </p>
                </div>
                <span className="type-data shrink-0 text-ink">{watch.verdict.verdict}</span>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}
