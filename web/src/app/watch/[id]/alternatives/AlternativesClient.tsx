'use client';

import { useParams, useRouter } from 'next/navigation';
import React, { useCallback, useEffect, useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { ProgressButton } from '@/components/MotionControls';
import { Rule } from '@/components/Rule';
import { Skeleton, SkeletonHandoff } from '@/components/Skeleton';
import { StateBlock } from '@/components/StateBlock';
import { fetchAlternatives, switchAlternativeTrain } from '@/lib/api';
import { getDemoMode } from '@/lib/device';
import { formatDurationMinutes, formatHHmm } from '@/lib/format';
import { useDebugState } from '@/lib/motion';
import { resolveDynamicId } from '@/lib/routeId';
import type { AlternativesPayload } from '@/lib/types';

export default function AlternativesClient() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const watchId = resolveDynamicId(params?.id, 1);
  const debugState = useDebugState();

  const [payload, setPayload] = useState<AlternativesPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetchAlternatives(watchId);
      setPayload(res.data);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not fetch backup trains.'
      );
    } finally {
      setLoading(false);
    }
  }, [watchId]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleSwitch(trainNumber: string): Promise<boolean> {
    try {
      await switchAlternativeTrain(watchId, trainNumber);
      router.push(`/watch/${encodeURIComponent(watchId)}?updated=1`);
      return true;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not switch train.');
      return false;
    }
  }

  const effectiveError = debugState === 'error';
  const effectiveLoading = debugState === 'loading' || (loading && !payload);
  const effectiveEmpty =
    debugState === 'empty' || (!loading && payload && payload.options.length === 0);
  const effectiveStale = debugState === 'stale' || Boolean(payload?.reading.stale);
  const effectivePartial = debugState === 'partial';

  return (
    <div className="flex min-h-screen flex-col pb-8">
      <AppBar
        title="Alternatives"
        backHref={`/watch/${encodeURIComponent(watchId)}`}
        demoMode={payload?.demoMode ?? getDemoMode()}
      />

      <main className="flex flex-1 flex-col gap-6 px-4 pt-6">
        {effectiveError || errorMsg ? (
          <StateBlock
            variant="error"
            title="Could not load alternatives"
            body={errorMsg || 'RailRadar between-stations query did not answer.'}
            action={{ label: 'Retry', onClick: load }}
          />
        ) : null}

        {effectiveStale ? (
          <StateBlock
            variant="stale"
            title="Cached train list"
            body="Backup schedules are served from cache."
          />
        ) : null}

        {effectivePartial ? (
          <StateBlock
            variant="partial"
            title="Exceptions feed unavailable"
            body="Verify running status before boarding."
          />
        ) : null}

        {effectiveEmpty ? (
          <StateBlock
            variant="empty"
            title="No later trains found on this corridor today."
            body="Check tomorrow's departures or return to the watch."
          />
        ) : null}

        {!effectiveError && !effectiveEmpty ? (
          <SkeletonHandoff
            loading={effectiveLoading}
            minHeight={280}
            skeleton={
              <div className="flex flex-col gap-4">
                <Skeleton height={30} width="80%" />
                <Skeleton height={80} />
                <Skeleton height={80} />
              </div>
            }
          >
            {payload ? (
              <div className="flex flex-col gap-6">
                {payload.recommended ? (
                  <section className="flex flex-col gap-3 rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)] p-4">
                    <span className="type-label">Recommended backup</span>
                    <h2 className="type-h2">
                      Take {payload.recommended.trainNumber} at{' '}
                      {formatHHmm(payload.recommended.departure)} from platform{' '}
                      {payload.recommended.platform ?? '--'}.
                    </h2>
                    <div className="flex flex-wrap gap-4 type-data">
                      <span>arrives {formatHHmm(payload.recommended.arrival)}</span>
                      <span>
                        {formatDurationMinutes(payload.recommended.arrivesLaterMinutes)} later than planned
                      </span>
                      <span>{payload.recommended.note}</span>
                    </div>
                    <p className="type-small">
                      Connection probability {payload.recommended.probability}%
                    </p>
                    <ProgressButton
                      label="Switch to this train"
                      outcomeLabel="Plan updated"
                      onAction={() => handleSwitch(payload.recommended!.trainNumber)}
                    />
                  </section>
                ) : null}

                <Rule />

                <section className="flex flex-col gap-3">
                  <span className="type-label">Other trains from this station</span>
                  <div className="divide-y divide-[var(--line)] rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)]">
                    {payload.options.map((opt) => (
                      <div
                        key={opt.trainNumber}
                        className="flex flex-col gap-2 px-4 py-3"
                      >
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="type-data">
                            {opt.trainNumber} | {opt.trainName}
                          </span>
                          <span className="type-data">
                            {opt.cancelled ? 'not running today' : `${opt.probability}%`}
                          </span>
                        </div>
                        <p className="type-small text-[var(--ink)]">
                          leaves {formatHHmm(opt.departure)}, arrives {formatHHmm(opt.arrival)},{' '}
                          {formatDurationMinutes(opt.arrivesLaterMinutes)} later than planned,{' '}
                          {opt.note}.
                        </p>
                        {!opt.cancelled ? (
                          <ProgressButton
                            label="Switch to this train"
                            outcomeLabel="Plan updated"
                            variant="secondary"
                            className="self-start"
                            onAction={() => handleSwitch(opt.trainNumber)}
                          />
                        ) : (
                          <span className="type-small text-[var(--blocked)]">
                            Cancelled in today&apos;s exceptions list.
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </section>

                <p className="type-small">Unofficial Indian Railways data via RailRadar.</p>
              </div>
            ) : null}
          </SkeletonHandoff>
        ) : null}
      </main>
    </div>
  );
}
