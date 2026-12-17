'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import React, { useCallback, useEffect, useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { LegTimeline } from '@/components/LegTimeline';
import { ToggleSwitch } from '@/components/MotionControls';
import { Rule } from '@/components/Rule';
import { Skeleton, SkeletonHandoff } from '@/components/Skeleton';
import { StateBlock } from '@/components/StateBlock';
import { VerdictBar } from '@/components/VerdictBar';
import {
  createShareCard,
  fetchWatch,
  refreshWatch,
  toggleWatchFlipAlert,
} from '@/lib/api';
import { getDemoMode } from '@/lib/device';
import { formatAgeMinutes, formatCountdownTo, formatHHmm } from '@/lib/format';
import { useDebugState } from '@/lib/motion';
import { resolveDynamicId } from '@/lib/routeId';
import type { WatchDetailConnection } from '@/lib/types';

export default function ConnectionWatchClient() {
  const params = useParams<{ id: string }>();
  const watchId = resolveDynamicId(params?.id, 1);
  const debugState = useDebugState();

  const [watch, setWatch] = useState<WatchDetailConnection | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [tripMode, setTripMode] = useState(false);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const load = useCallback(
    async (isRefresh = false) => {
      if (!isRefresh) setLoading(true);
      setErrorMsg(null);
      try {
        const res = isRefresh
          ? await refreshWatch(watchId)
          : await fetchWatch(watchId);
        if (res.data.watch.kind === 'connection') {
          setWatch(res.data.watch);
          if (res.data.watch.isLive) setTripMode(true);
        }
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : "RailRadar didn't answer."
        );
      } finally {
        setLoading(false);
      }
    },
    [watchId]
  );

  useEffect(() => {
    load(false);
  }, [load]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const q = new URLSearchParams(window.location.search);
      if (q.get('updated') === '1') {
        setToastMsg('Plan updated.');
      }
    }
  }, []);

  // Recompute countdown every 60s
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  // Battery-honest 3-minute polling in trip mode when visible
  useEffect(() => {
    if (!tripMode) return;
    let intervalId: number | null = null;
    const startPoll = () => {
      if (intervalId !== null) return;
      intervalId = window.setInterval(() => {
        if (!document.hidden) load(true);
      }, 180_000);
    };
    const onVis = () => {
      if (!document.hidden) {
        load(true);
        startPoll();
      } else if (intervalId !== null) {
        window.clearInterval(intervalId);
        intervalId = null;
      }
    };
    startPoll();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      if (intervalId !== null) window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [tripMode, load]);

  async function handleToggleFlip(next: boolean) {
    if (!watch) return;
    const prev = watch.notifyOnFlip;
    setWatch({ ...watch, notifyOnFlip: next });
    try {
      const res = await toggleWatchFlipAlert(watch.id, next);
      setWatch(res.data.watch);
    } catch {
      setWatch({ ...watch, notifyOnFlip: prev });
    }
  }

  async function handleShare(): Promise<boolean> {
    if (!watch) return false;
    try {
      const res = await createShareCard(watch.id);
      if (res.data.url) {
        setShareUrl(res.data.url);
      } else {
        setToastMsg('Share card prepared in demo mode.');
      }
      return true;
    } catch {
      return false;
    }
  }

  const effectiveError = debugState === 'error';
  const effectiveLoading = debugState === 'loading' || (loading && !watch);
  const effectiveEmpty = debugState === 'empty';
  const effectiveStale = debugState === 'stale' || Boolean(watch?.railReading.stale);
  const effectivePartial = debugState === 'partial' || Boolean(watch?.weatherReading.stale);

  const reportAgeMin = watch?.leg1.lastReportAt
    ? Math.max(0, Math.round((nowMs - new Date(watch.leg1.lastReportAt).getTime()) / 60_000))
    : null;

  const countdownAnchor = watch
    ? Math.min(nowMs, new Date(watch.computedAt).getTime() + 5 * 60_000)
    : nowMs;

  return (
    <div className="flex min-h-screen flex-col">
      <AppBar
        title={
          watch
            ? `${watch.leg1.trainNumber} to ${watch.leg2.trainNumber}`
            : 'Connection verdict'
        }
        backHref="/"
        rightHref={`/watch/${encodeURIComponent(watchId)}/alternatives`}
        rightLabel="Alternatives"
        demoMode={getDemoMode()}
      />

      <main className="flex flex-1 flex-col gap-6 px-4 pt-6 pb-8">
        {toastMsg ? (
          <div className="rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)] px-4 py-3 type-small font-medium text-[var(--ink)]">
            {toastMsg}
          </div>
        ) : null}

        {effectiveError ? (
          <StateBlock
            variant="error"
            title="RailRadar didn't answer."
            body={
              errorMsg ||
              `Last position is ${reportAgeMin ?? 6} minutes old. Retry to fetch live status.`
            }
            action={{ label: 'Retry', onClick: () => load(true) }}
          />
        ) : null}

        {effectiveStale ? (
          <StateBlock
            variant="stale"
            title={`Rail data is ${reportAgeMin ?? 9} minutes old.`}
            body="Showing the last cached running position until the next report."
          />
        ) : null}

        {effectivePartial ? (
          <StateBlock
            variant="partial"
            title="Fog forecast unavailable, showing rail only."
            body="Using clear baseline multiplier on approach."
          />
        ) : null}

        {effectiveEmpty ? (
          <StateBlock
            variant="empty"
            title="No connection selected."
            body="Pick two trains and an interchange to track."
            action={{ label: 'Set up connection', onClick: () => (window.location.href = '/watch/connection/new') }}
          />
        ) : null}

        {!effectiveError && !effectiveEmpty ? (
          <SkeletonHandoff
            loading={effectiveLoading}
            minHeight={360}
            skeleton={
              <div className="flex flex-col gap-4">
                <Skeleton height={34} width="85%" />
                <Skeleton height={22} width="45%" />
                <Skeleton height={132} />
                <Skeleton height={96} />
              </div>
            }
          >
            {watch ? (
              <div className="flex flex-col gap-6">
                <section className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="type-label">
                      {watch.verdict === 'safe'
                        ? 'Safe'
                        : watch.verdict === 'tight'
                          ? 'Tight'
                          : "Won't hold"}
                      {' · '}
                      <span className="type-data">{watch.probability}%</span>
                    </span>
                    {watch.isLive ? (
                      <button
                        type="button"
                        onClick={() => setTripMode((v) => !v)}
                        className="min-h-[44px] px-2 type-small font-semibold text-[var(--accent)]"
                      >
                        {tripMode ? 'Standard view' : 'Trip mode'}
                      </button>
                    ) : null}
                  </div>

                  <h2 className="type-h2">{watch.verdictLine}</h2>

                  {watch.verdict !== 'safe' ? (
                    <div className="flex items-baseline gap-2">
                      <span className="type-data text-[var(--blocked)]">
                        dies in {formatCountdownTo(watch.impossibleAt, countdownAnchor)}
                      </span>
                      <span className="type-small">
                        (at {formatHHmm(watch.impossibleAt)})
                      </span>
                    </div>
                  ) : null}
                </section>

                {/* S7 Trip mode live position block */}
                {tripMode ? (
                  <section className="flex flex-col gap-4 rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)] p-4">
                    <div className="flex items-baseline justify-between gap-2">
                      <h2 className="type-h2">
                        {watch.leg1.positionNote || `En route to ${watch.interchange.code}`}
                      </h2>
                      <span className="type-data text-[var(--accent)]">
                        {watch.leg1.delayMinutes ?? 0} min late
                      </span>
                    </div>

                    {watch.delayTrendMinutes.length > 0 ? (
                      <div className="flex flex-col gap-1">
                        <span className="type-label">Delay trend (last 3 checks)</span>
                        <div className="flex items-end gap-2 pt-1">
                          {watch.delayTrendMinutes.map((mins, idx) => (
                            <div key={idx} className="flex flex-1 flex-col items-start gap-1">
                              <div
                                className="w-full rounded-[var(--radius-sm)] bg-[var(--accent-soft)]"
                                style={{ height: `${Math.max(8, Math.min(40, mins))}px` }}
                              />
                              <span className="type-data">{mins}m</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : null}

                    <Rule />

                    <div className="flex flex-col gap-1">
                      <span className="type-label">Interchange at {watch.interchange.code}</span>
                      <p className="type-body">
                        Platform {watch.leg1.platform ?? '--'} arrival, {watch.walkMinutes} minute walk, same station.
                      </p>
                      {watch.backups[0] ? (
                        <p className="type-small">
                          Fallback {watch.backups[0].trainNumber} departs {formatHHmm(watch.backups[0].departure)} from platform {watch.backups[0].platform ?? '--'}.
                        </p>
                      ) : null}
                    </div>

                    <div className="flex items-center justify-between border-t border-[var(--line)] pt-3">
                      <div className="flex flex-col">
                        <span className="type-h3">Notify me if this flips</span>
                        <span className="type-small">One email when probability drops under 55%.</span>
                      </div>
                      <ToggleSwitch
                        checked={watch.notifyOnFlip}
                        onToggle={handleToggleFlip}
                        label="Notify me if this flips"
                      />
                    </div>
                  </section>
                ) : null}

                <LegTimeline
                  leg1={watch.leg1}
                  leg2={watch.leg2}
                  marginMinutes={watch.marginMinutes}
                  walkMinutes={watch.walkMinutes}
                  boardingBuffer={watch.boardingBuffer}
                />

                <section className="flex flex-col gap-1">
                  <h3 className="type-h3">
                    {watch.leg1.delayMinutes !== null
                      ? `${watch.leg1.delayMinutes} min late.`
                      : 'Running on schedule.'}
                  </h3>
                  <p className="type-small">
                    Last position {watch.leg1.positionNote ?? watch.interchange.code},{' '}
                    {formatAgeMinutes(reportAgeMin)}.
                  </p>
                  {watch.leg1.platform && watch.leg1.platformChangedFrom ? (
                    <p className="type-body font-medium text-[var(--ink)]">
                      Platform {watch.leg1.platform} now. Was {watch.leg1.platformChangedFrom}.
                    </p>
                  ) : null}
                </section>

                <Rule />

                <section className="flex flex-col gap-3">
                  <span className="type-label">Why the number moved</span>
                  {watch.reasons.map((r) => (
                    <div key={r.label} className="flex flex-col gap-1">
                      <span className="type-label text-[var(--ink)]">{r.label}</span>
                      <p className="type-body">{r.detail}</p>
                    </div>
                  ))}
                </section>

                <p className="type-small">{watch.confidence.reason}</p>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={handleShare}
                    className="min-h-[44px] rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)] px-4 type-small font-semibold text-[var(--ink)]"
                  >
                    Share verdict card
                  </button>
                  <Link href="/sources" className="type-small underline">
                    Unofficial Indian Railways data
                  </Link>
                </div>

                {shareUrl ? (
                  <p className="type-small">
                    Share card ready:{' '}
                    <a href={shareUrl} className="text-[var(--accent)] underline" target="_blank" rel="noreferrer">
                      Open 1080x1350 PNG
                    </a>
                  </p>
                ) : null}
              </div>
            ) : null}
          </SkeletonHandoff>
        ) : null}
      </main>

      {watch && !effectiveError && !effectiveEmpty ? (
        <VerdictBar
          tone={watch.verdict === 'tight' ? 'accent' : watch.verdict}
          sentence={
            watch.verdict === 'blocked'
              ? `Backup ${watch.backups[0]?.trainNumber ?? ''} at ${formatHHmm(watch.backups[0]?.departure)}`
              : watch.verdict === 'tight'
                ? `${watch.marginMinutes} min margin at ${watch.interchange.code}`
                : `${watch.marginMinutes} min spare at ${watch.interchange.code}`
          }
          actionLabel={
            watch.verdict === 'blocked'
              ? 'See the alternative'
              : watch.verdict === 'tight'
                ? 'Refresh'
                : 'Alternatives'
          }
          outcomeLabel="Updated"
          href={
            watch.verdict === 'blocked' || watch.verdict === 'safe'
              ? `/watch/${encodeURIComponent(watch.id)}/alternatives`
              : undefined
          }
          onAction={
            watch.verdict === 'tight'
              ? async () => {
                  await load(true);
                  return true;
                }
              : undefined
          }
        />
      ) : null}
    </div>
  );
}
