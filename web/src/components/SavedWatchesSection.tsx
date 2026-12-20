'use client';

import type { SavedWatch, StorageMode } from '@foggy/types';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { StateBlock } from '@/components/StateBlock';
import { SnowHoverCard } from '@/components/winter/FrostCard';
import { PixelMug, PixelTrain } from '@/components/winter/PixelDoodles';
import { btnSecondaryClass } from '@/components/winter/PlayfulControls';
import { formatIstDateTime, formatIstHour } from '@/lib/forecastText';
import { readOfflineCache, writeOfflineCache } from '@/lib/offlineCache';
import { describeWatchError, listWatches } from '@/lib/watchApi';

export interface SavedWatchesSectionProps {
  apiBase: string;
}

/** Render the Saved watches section on Today as spacious, friendly ticket cards. */
export function SavedWatchesSection({ apiBase }: SavedWatchesSectionProps) {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [watches, setWatches] = useState<SavedWatch[]>([]);
  const [storageMode, setStorageMode] = useState<StorageMode | null>(null);
  const [cachedAt, setCachedAt] = useState<string | null>(null);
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
      if (controller.signal.aborted || seq !== seqRef.current) return;
      setLoading(false);
      if (outcome.response.ok) {
        setWatches(outcome.response.watches);
        setStorageMode(outcome.response.storageMode);
        setCachedAt(null);
        writeOfflineCache('watches', { watches: outcome.response.watches, storageMode: outcome.response.storageMode });
        return;
      }
      const cached = readOfflineCache<{ watches: SavedWatch[]; storageMode: StorageMode }>('watches');
      if (cached && outcome.response.error.code === 'NETWORK_ERROR') {
        setWatches(cached.value.watches);
        setStorageMode(cached.value.storageMode);
        setCachedAt(cached.savedAt);
        return;
      }
      setWatches([]);
      setCachedAt(null);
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
      if (controller.signal.aborted || seq !== seqRef.current) return;
      setLoading(false);
      if (outcome.response.ok) {
        setWatches(outcome.response.watches);
        setStorageMode(outcome.response.storageMode);
        setCachedAt(null);
        writeOfflineCache('watches', { watches: outcome.response.watches, storageMode: outcome.response.storageMode });
        return;
      }
      const cached = readOfflineCache<{ watches: SavedWatch[]; storageMode: StorageMode }>('watches');
      if (cached && outcome.response.error.code === 'NETWORK_ERROR') {
        setWatches(cached.value.watches);
        setStorageMode(cached.value.storageMode);
        setCachedAt(cached.savedAt);
        return;
      }
      setWatches([]);
      setCachedAt(null);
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
    <section id="saved-watches" aria-label="Saved watches" className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-baseline gap-2.5">
            <h2 className="type-h2">Your saved watches</h2>
            {watches.length > 0 && <span className="type-small text-muted">Newest first</span>}
          </div>
          {cachedAt && (
            <p className="type-small font-medium text-ember-ink">
              Offline cached copy from {formatIstDateTime(cachedAt)}. Reconnect to refresh.
            </p>
          )}
          {storageMode === 'dynamodb' && (
            <p className="type-small text-muted">Foggy re-checks saved watches every ten minutes and saves the latest verdict or wake time for you.</p>
          )}
          {storageMode === 'memory' ? (
            <p className="type-small text-muted">
              Kept in temporary memory for this session while the local server stays running.
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link href="/watch/departure/new/" className={btnSecondaryClass}>
            New departure watch
          </Link>
          <Link href="/watch/connection/new/" className={btnSecondaryClass}>
            New connection watch
          </Link>
        </div>
      </div>

      {!apiBase ? (
        <StateBlock
          variant="empty"
          title="Saved watches aren't available offline"
          body="Start the local Foggy server to save and revisit plans on this device."
        />
      ) : loading ? (
        <StateBlock
          variant="loading"
          title="Loading your saved watches…"
          body="Fetching the snapshots saved on this browser."
        />
      ) : errorMsg ? (
        <StateBlock
          variant="error"
          title="Couldn't load saved watches"
          body={errorMsg}
          action={{ label: 'Try again', onClick: loadList }}
        />
      ) : watches.length === 0 ? (
        <StateBlock
          variant="empty"
          title="No watches saved on this device yet"
          body="Save a train transfer or wake plan so you can reopen and re-check it anytime."
          action={{ label: 'Create a connection watch', href: '/watch/connection/new/' }}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {watches.map((watch) => {
            if (watch.kind === 'departure') {
              return (
                <SnowHoverCard
                  key={watch.id}
                  href={`/watch/wake/?id=${encodeURIComponent(watch.id)}`}
                >
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex min-w-0 items-center gap-3.5">
                      <div className="shrink-0 rounded-xl border border-ember/30 bg-ember-tint p-2">
                        <PixelMug className="h-8 w-8" />
                      </div>
                      <div className="min-w-0 space-y-0.5">
                        <p className="type-label text-ember-ink">
                          Departure · {watch.inputs.routeId} ({watch.inputs.mode})
                        </p>
                        <p className="type-h3">
                          Wake {formatIstHour(watch.plan.wakeBy)} · Leave{' '}
                          {formatIstHour(watch.plan.leaveBy)} IST
                        </p>
                        <p className="type-small line-clamp-2 text-muted">
                          Saved {formatIstDateTime(watch.createdAt)} · {watch.plan.source}
                        </p>
                      </div>
                    </div>
                    <span className="type-data shrink-0 text-ink">{formatIstHour(watch.plan.wakeBy)}</span>
                  </div>
                </SnowHoverCard>
              );
            }

            const statusColor =
              watch.verdict.verdict === 'blocked'
                ? 'text-blocked'
                : watch.verdict.verdict === 'safe'
                  ? 'text-safe'
                  : 'text-ember-ink';

            return (
              <SnowHoverCard
                key={watch.id}
                href={`/watch/saved/?id=${encodeURIComponent(watch.id)}`}
              >
                <div className="flex items-center justify-between gap-4">
                  <div className="flex min-w-0 items-center gap-3.5">
                    <div className="shrink-0 rounded-xl border border-accent-soft/30 bg-frost-tint p-2">
                      <PixelTrain className="h-8 w-8" />
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <p className="type-label text-accent">
                        {watch.inputs.train1Id} → {watch.inputs.train2Id} at {watch.inputs.interchange}{' '}
                        · {watch.verdict.source === 'railradar' ? 'RailRadar' : watch.verdict.fixtureCase}
                      </p>
                      <p className="type-h3">{watch.verdict.verdictLine}</p>
                      <p className="type-small line-clamp-2 text-muted">
                        Saved {formatIstDateTime(watch.createdAt)} · {watch.verdict.source}
                      </p>
                    </div>
                  </div>
                  <span className={`type-small shrink-0 font-semibold capitalize ${statusColor}`}>
                    {watch.verdict.verdict}
                  </span>
                </div>
              </SnowHoverCard>
            );
          })}
        </div>
      )}
    </section>
  );
}
