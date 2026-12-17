'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { Rule } from '@/components/Rule';
import { Skeleton, SkeletonHandoff } from '@/components/Skeleton';
import { StateBlock } from '@/components/StateBlock';
import { fetchSources } from '@/lib/api';
import { formatHHmm } from '@/lib/format';
import { useDebugState } from '@/lib/motion';
import type { SourcesPayload } from '@/lib/types';

export default function SourcesPage() {
  const debugState = useDebugState();
  const [payload, setPayload] = useState<SourcesPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetchSources();
      setPayload(res.data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not load source metrics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const effectiveError = debugState === 'error';
  const effectiveLoading = debugState === 'loading' || (loading && !payload);
  const effectiveEmpty = debugState === 'empty';
  const effectiveStale = debugState === 'stale';
  const effectivePartial = debugState === 'partial';

  return (
    <div className="flex min-h-screen flex-col pb-8">
      <AppBar title="Sources and freshness" backHref="/" demoMode={payload?.demoMode} />

      <main className="flex flex-1 flex-col gap-6 px-4 pt-6">
        {effectiveError || errorMsg ? (
          <StateBlock
            variant="error"
            title="Source health unavailable"
            body={errorMsg || 'Could not query DynamoDB health records.'}
            action={{ label: 'Retry', onClick: load }}
          />
        ) : null}

        {effectiveStale ? (
          <StateBlock
            variant="stale"
            title="Source metrics cached"
            body="Last health snapshot is over 15 minutes old."
          />
        ) : null}

        {effectivePartial ? (
          <StateBlock
            variant="partial"
            title="Some adapters on fallback"
            body="OpenAQ and Mappls stand ready behind CPCB."
          />
        ) : null}

        {effectiveEmpty ? (
          <StateBlock
            variant="empty"
            title="No source calls recorded yet."
            body="Run a check on Today to populate source latency and counts."
          />
        ) : null}

        {!effectiveError && !effectiveEmpty ? (
          <SkeletonHandoff
            loading={effectiveLoading}
            minHeight={360}
            skeleton={<Skeleton height={340} />}
          >
            {payload ? (
              <div className="flex flex-col gap-6">
                {/* RailRadar quota bar */}
                <section className="flex flex-col gap-2 rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)] p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="type-h3">RailRadar monthly quota</span>
                    {payload.railQuota.guarded ? (
                      <span className="rounded-[var(--radius-sm)] border border-[var(--line)] bg-[var(--accent-tint)] px-2 py-0.5 type-label text-[var(--ink)]">
                        quota guard
                      </span>
                    ) : null}
                  </div>
                  <div className="h-[4px] w-full overflow-hidden bg-[var(--line)]">
                    <div
                      className="h-[4px] bg-[var(--accent-soft)]"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.round((payload.railQuota.used / payload.railQuota.limit) * 100)
                        )}%`,
                      }}
                    />
                  </div>
                  <div className="flex items-baseline justify-between type-data">
                    <span>
                      {payload.railQuota.used} / {payload.railQuota.limit} calls this month
                    </span>
                    <span className="type-small">guard at {payload.railQuota.guardAt}</span>
                  </div>
                </section>

                {/* One row per source */}
                <section className="divide-y divide-[var(--line)] rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)]">
                  {payload.sources.map((src) => (
                    <div
                      key={src.source}
                      className="flex min-h-[64px] items-center justify-between gap-3 px-4 py-3"
                    >
                      <div className="flex items-center gap-3">
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{
                            backgroundColor: src.ok ? 'var(--safe)' : 'var(--blocked)',
                          }}
                          aria-hidden="true"
                        />
                        <div className="flex flex-col">
                          <span className="type-h3">{src.source}</span>
                          <span className="type-small">
                            last success {formatHHmm(src.lastSuccessAt)} ({src.mode})
                          </span>
                        </div>
                      </div>
                      <div className="flex flex-col items-end">
                        <span className="type-data">
                          {src.latencyMs !== null ? `${src.latencyMs} ms` : '--'}
                        </span>
                        {src.source === 'railradar' && src.callsThisMonth !== null ? (
                          <span className="type-small">
                            {src.callsThisMonth} / {src.quota ?? 500}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </section>

                <Rule />

                <section className="flex flex-col gap-2">
                  <span className="type-label">Degraded and fixture adapters</span>
                  {payload.degraded.length === 0 ? (
                    <p className="type-body">All adapters are answering live.</p>
                  ) : (
                    payload.degraded.map((d) => (
                      <div key={d.source} className="flex items-baseline justify-between gap-2">
                        <span className="type-data">{d.source}</span>
                        <span className="type-small">{d.reason}</span>
                      </div>
                    ))
                  )}
                </section>

                <Rule />

                <footer className="type-small">
                  Open-Meteo (CC-BY 4.0) | CPCB / data.gov.in (GODL) | OpenAQ | Mappls | RailRadar (independent, unofficial) | OSRM
                </footer>
              </div>
            ) : null}
          </SkeletonHandoff>
        ) : null}
      </main>
    </div>
  );
}
