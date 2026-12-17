'use client';

import Link from 'next/link';
import React, { useCallback, useEffect, useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { Rule } from '@/components/Rule';
import { Skeleton, SkeletonHandoff } from '@/components/Skeleton';
import { StateBlock } from '@/components/StateBlock';
import { StationRow } from '@/components/StationRow';
import { fetchAirStations, getActivePlace } from '@/lib/api';
import { getDemoMode } from '@/lib/device';
import { useDebugState } from '@/lib/motion';
import type { AirStationsPayload } from '@/lib/types';

export default function AirStationsPage() {
  const debugState = useDebugState();
  const [payload, setPayload] = useState<AirStationsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetchAirStations(getActivePlace());
      setPayload(res.data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'CPCB station feed did not respond.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const effectiveError = debugState === 'error';
  const effectiveLoading = debugState === 'loading' || (loading && !payload);
  const effectiveEmpty =
    debugState === 'empty' || (!loading && payload && payload.stations.length === 0);
  const effectiveStale = debugState === 'stale' || Boolean(payload?.reading.stale);
  const effectivePartial = debugState === 'partial' || Boolean(payload?.fallbackMode);

  return (
    <div className="flex min-h-screen flex-col pb-8">
      <AppBar
        title="Air stations"
        backHref="/"
        rightHref="/air/window"
        rightLabel="Best window"
        demoMode={payload?.demoMode ?? getDemoMode()}
      />

      <main className="flex flex-1 flex-col gap-6 px-4 pt-6">
        {effectiveError || errorMsg ? (
          <StateBlock
            variant="error"
            title="Air readings unavailable"
            body={errorMsg || 'CPCB and OpenAQ both timed out.'}
            action={{ label: 'Retry', onClick: load }}
          />
        ) : null}

        {effectiveStale ? (
          <StateBlock
            variant="stale"
            title="Stations older than 3 hours"
            body="Stale stations are shown greyed with their age and excluded from ranking."
          />
        ) : null}

        {effectivePartial ? (
          <StateBlock
            variant="partial"
            title="Fallback air reading"
            body={
              payload?.fallbackBanner ||
              'Station data unavailable. This is a modelled reading for the area.'
            }
          />
        ) : null}

        {effectiveEmpty ? (
          <StateBlock
            variant="empty"
            title="No monitoring stations within 25 km."
            body="Open the air window planner to use Open-Meteo hourly air series."
            action={{ label: 'Open air window', onClick: () => (window.location.href = '/air/window') }}
          />
        ) : null}

        {!effectiveError && !effectiveEmpty ? (
          <SkeletonHandoff
            loading={effectiveLoading}
            minHeight={300}
            skeleton={
              <div className="flex flex-col gap-3">
                <Skeleton height={22} width="70%" />
                <Skeleton height={64} />
                <Skeleton height={64} />
                <Skeleton height={64} />
              </div>
            }
          >
            {payload ? (
              <div className="flex flex-col gap-4">
                <section className="flex flex-col gap-1">
                  <h3 className="type-h3">{payload.place.label}</h3>
                  <p className="type-body">{payload.nearestSummary}</p>
                  {payload.disagreementNote ? (
                    <p className="type-small text-[var(--accent)]">
                      {payload.disagreementNote}
                    </p>
                  ) : null}
                </section>

                <Link
                  href="/air/window"
                  className="flex min-h-[48px] w-full items-center justify-center rounded-[var(--radius)] bg-[var(--accent)] px-4 type-body font-semibold text-white"
                >
                  Find cleanest 90-minute window
                </Link>

                <Rule />

                <section className="flex flex-col">
                  {payload.stations.map((st) => (
                    <StationRow key={st.id} station={st} />
                  ))}
                </section>

                {payload.mapplsCrossCheck ? (
                  <p className="type-small">
                    Mappls reads {payload.mapplsCrossCheck.value}, {payload.mapplsCrossCheck.band}
                    {payload.mapplsCrossCheck.estimated ? ' (modelled).' : '.'}
                  </p>
                ) : null}

                <p className="type-small">
                  Indian AQI is computed from station-reported pollutant averages via CPCB breakpoints.
                </p>
              </div>
            ) : null}
          </SkeletonHandoff>
        ) : null}
      </main>
    </div>
  );
}
