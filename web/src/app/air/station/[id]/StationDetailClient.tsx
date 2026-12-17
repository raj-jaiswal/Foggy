'use client';

import { useParams } from 'next/navigation';
import React, { useCallback, useEffect, useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { NumberBig } from '@/components/NumberBig';
import { Rule } from '@/components/Rule';
import { Skeleton, SkeletonHandoff } from '@/components/Skeleton';
import { StateBlock } from '@/components/StateBlock';
import { fetchStationDetail, getActivePlace } from '@/lib/api';
import { getDemoMode } from '@/lib/device';
import { formatAgeMinutes, formatHHmm } from '@/lib/format';
import { useDebugState } from '@/lib/motion';
import { resolveDynamicId } from '@/lib/routeId';
import type { StationDetailPayload } from '@/lib/types';

function Trend24hChart({
  points,
}: {
  points: { t: string; aqi: number | null }[];
}) {
  const w = 640;
  const h = 140;
  const pad = 12;
  const vals = points.map((p) => p.aqi).filter((v): v is number => v !== null);
  const maxVal = Math.max(250, ...vals);

  // Build disconnected path segments when aqi === null (gaps never interpolated)
  let d = '';
  let penDown = false;
  points.forEach((pt, idx) => {
    if (pt.aqi === null) {
      penDown = false;
      return;
    }
    const x = pad + (idx / Math.max(1, points.length - 1)) * (w - pad * 2);
    const y = pad + (1 - pt.aqi / maxVal) * (h - pad * 2);
    d += `${penDown ? 'L' : 'M'} ${x.toFixed(1)} ${y.toFixed(1)} `;
    penDown = true;
  });

  return (
    <div className="rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)] p-3">
      <svg viewBox={`0 0 ${w} ${h}`} className="h-[140px] w-full" role="img" aria-label="24-hour US AQI trend">
        <line x1={pad} y1={h - pad} x2={w - pad} y2={h - pad} stroke="var(--line)" strokeWidth={1} />
        {d ? (
          <path d={d.trim()} fill="none" stroke="var(--ink)" strokeWidth={1.5} strokeLinejoin="round" />
        ) : null}
      </svg>
    </div>
  );
}

export default function StationDetailClient() {
  const params = useParams<{ id: string }>();
  const stationId = resolveDynamicId(params?.id, 2);
  const debugState = useDebugState();

  const [payload, setPayload] = useState<StationDetailPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetchStationDetail(stationId, getActivePlace());
      setPayload(res.data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Station detail unavailable.');
    } finally {
      setLoading(false);
    }
  }, [stationId]);

  useEffect(() => {
    load();
  }, [load]);

  const effectiveError = debugState === 'error';
  const effectiveLoading = debugState === 'loading' || (loading && !payload);
  const effectiveEmpty = debugState === 'empty';
  const effectiveStale =
    debugState === 'stale' || Boolean(payload && !payload.station.includedInRanking);
  const effectivePartial =
    debugState === 'partial' || Boolean(payload && payload.station.aqi.value === null);

  const station = payload?.station;

  return (
    <div className="flex min-h-screen flex-col pb-8">
      <AppBar
        title="Station detail"
        backHref="/air"
        demoMode={payload?.demoMode ?? getDemoMode()}
      />

      <main className="flex flex-1 flex-col gap-6 px-4 pt-6">
        {effectiveError || errorMsg ? (
          <StateBlock
            variant="error"
            title="Station did not respond"
            body={errorMsg || 'Could not load station pollutant averages.'}
            action={{ label: 'Retry', onClick: load }}
          />
        ) : null}

        {effectiveStale ? (
          <StateBlock
            variant="stale"
            title="Station reading is stale"
            body="Older than 3 hours; excluded from air window ranking."
          />
        ) : null}

        {effectivePartial ? (
          <StateBlock
            variant="partial"
            title="Not enough pollutants for composite AQI"
            body="CPCB Indian AQI needs at least three pollutants including PM2.5 or PM10."
          />
        ) : null}

        {effectiveEmpty ? (
          <StateBlock
            variant="empty"
            title="No pollutant rows for this station."
            body="Return to the station list to pick another station."
          />
        ) : null}

        {!effectiveError && !effectiveEmpty ? (
          <SkeletonHandoff
            loading={effectiveLoading}
            minHeight={300}
            skeleton={
              <div className="flex flex-col gap-4">
                <Skeleton height={34} width="70%" />
                <Skeleton height={48} width={120} />
                <Skeleton height={140} />
              </div>
            }
          >
            {payload && station ? (
              <div className="flex flex-col gap-6">
                <section className="flex flex-col gap-1">
                  <h1 className="type-h1">{station.name}</h1>
                  <span className="type-small">
                    {station.city} | {station.distanceKm} km away
                  </span>
                </section>

                <NumberBig
                  value={station.aqi.value !== null ? station.aqi.value : '--'}
                  unit={station.aqiScale === 'US' ? 'US AQI' : 'Indian AQI'}
                  subLabel={
                    station.aqi.value !== null
                      ? station.band
                      : station.aqi.note ?? 'not enough pollutants'
                  }
                  muted={!station.includedInRanking}
                />

                <p className="type-data">
                  Last update {formatHHmm(station.lastUpdate)}, {formatAgeMinutes(station.ageMinutes)} ({station.aqi.source})
                </p>

                <section className="flex flex-col gap-2">
                  <span className="type-label">Pollutant sub-indices</span>
                  <div className="overflow-hidden rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)]">
                    <table className="w-full border-collapse text-left">
                      <thead>
                        <tr className="border-b border-[var(--line)]">
                          <th className="px-3 py-2 type-label">Pollutant</th>
                          <th className="px-3 py-2 type-label">Reported avg</th>
                          <th className="px-3 py-2 type-label">Sub-index</th>
                          <th className="px-3 py-2 type-label">Scale</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--line)]">
                        {station.pollutants.map((p) => {
                          const sub = p.subIndex ?? 0;
                          const pct = Math.min(100, Math.round((sub / 500) * 100));
                          return (
                            <tr key={p.id}>
                              <td className="px-3 py-2 type-data">{p.id}</td>
                              <td className="px-3 py-2 type-data">
                                {p.avg} {p.unit}
                              </td>
                              <td className="px-3 py-2 type-data">{p.subIndex ?? '--'}</td>
                              <td className="w-24 px-3 py-2">
                                <div className="h-[4px] w-full bg-[var(--line)]">
                                  <div
                                    className="h-[4px] bg-[var(--accent-soft)]"
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>

                <Rule />

                <section className="flex flex-col gap-2">
                  <span className="type-label">24-hour regional US AQI trend (Open-Meteo)</span>
                  <Trend24hChart points={payload.trend24h} />
                </section>

                <p className="type-small">
                  {payload.computationNote} Values are the station&apos;s reported averages.
                </p>
              </div>
            ) : null}
          </SkeletonHandoff>
        ) : null}
      </main>
    </div>
  );
}
