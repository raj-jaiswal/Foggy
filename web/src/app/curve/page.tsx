'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { FogCurveChart } from '@/components/FogCurve';
import { ToggleSwitch } from '@/components/MotionControls';
import { Rule } from '@/components/Rule';
import { Skeleton, SkeletonHandoff } from '@/components/Skeleton';
import { StateBlock } from '@/components/StateBlock';
import { fetchFogCurve, getActivePlace } from '@/lib/api';
import { formatHHmm, formatMeters } from '@/lib/format';
import { useDebugState } from '@/lib/motion';
import type { FogCurvePayload } from '@/lib/types';

export default function FogCurvePage() {
  const debugState = useDebugState();
  const [payload, setPayload] = useState<FogCurvePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showDew, setShowDew] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetchFogCurve(getActivePlace());
      setPayload(res.data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Forecast did not answer.');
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
  const effectiveStale = debugState === 'stale' || Boolean(payload?.curve.reading.stale);
  const effectivePartial = debugState === 'partial';

  return (
    <div className="flex min-h-screen flex-col pb-8">
      <AppBar
        title="Fog curve"
        backHref="/"
        rightHref="/sources"
        rightLabel="Sources"
        demoMode={payload?.demoMode}
      />

      <main className="flex flex-1 flex-col gap-6 px-4 pt-6">
        {effectiveError ? (
          <StateBlock
            variant="error"
            title="Forecast unavailable"
            body={errorMsg || 'Open-Meteo visibility curve failed to load.'}
            action={{ label: 'Retry', onClick: load }}
          />
        ) : null}

        {effectiveStale ? (
          <StateBlock
            variant="stale"
            title="Cached forecast"
            body="Visibility series is older than 90 minutes."
          />
        ) : null}

        {effectivePartial ? (
          <StateBlock
            variant="partial"
            title="Air strip unavailable"
            body="Visibility curve loaded; hourly US AQI strip is missing."
          />
        ) : null}

        {effectiveEmpty ? (
          <StateBlock
            variant="empty"
            title="No curve points for this coordinate."
            body="Select a place on Today to plot its 48-hour visibility curve."
          />
        ) : null}

        {!effectiveError && !effectiveEmpty ? (
          <SkeletonHandoff
            loading={effectiveLoading}
            minHeight={260}
            skeleton={
              <div className="flex flex-col gap-3">
                <Skeleton height={220} />
                <Skeleton height={12} />
                <Skeleton height={24} width="60%" />
              </div>
            }
          >
            {payload ? (
              <div className="flex flex-col gap-6">
                <section className="flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="type-label">{payload.curve.place.label}</span>
                    <div className="flex items-center gap-2">
                      <span className="type-small">Dew spread</span>
                      <ToggleSwitch
                        checked={showDew}
                        onToggle={setShowDew}
                        label="Show dew-point spread"
                      />
                    </div>
                  </div>

                  <FogCurveChart
                    curve={payload.curve}
                    airHourly={effectivePartial ? undefined : payload.airHourly}
                    watchMarkers={payload.watchMarkers}
                    showDewSpread={showDew}
                    nowIso={payload.curve.reading.validAt ?? undefined}
                  />
                </section>

                <section className="flex flex-col gap-2">
                  <h3 className="type-h3">
                    {payload.curve.clearsAt
                      ? `Clears at ${payload.curve.clearsAt}.`
                      : 'Visibility stays above 1,000 m.'}
                  </h3>
                  <p className="type-small">
                    Open-Meteo numerical model forecast, not a roadside sensor reading.
                  </p>
                </section>

                <Rule />

                <section className="flex flex-col gap-2">
                  <span className="type-label">Fog windows</span>
                  {payload.curve.fogWindows.length === 0 ? (
                    <p className="type-body">No hours under 1,000 m in the next 48 hours.</p>
                  ) : (
                    payload.curve.fogWindows.map((win, idx) => (
                      <div
                        key={`${win.start}-${idx}`}
                        className="flex flex-wrap items-baseline gap-2 border-b border-[var(--line)] py-2"
                      >
                        <span className="type-data">
                          {formatHHmm(win.start)} to {formatHHmm(win.end)}
                        </span>
                        <span className="type-body">
                          worst {formatHHmm(win.worstAt)} at {formatMeters(win.worstMeters)}.
                        </span>
                      </div>
                    ))
                  )}
                </section>

                <section className="flex flex-col gap-2">
                  <span className="type-label">Next six hours</span>
                  <div className="overflow-hidden rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)]">
                    <table className="w-full border-collapse text-left">
                      <thead>
                        <tr className="border-b border-[var(--line)]">
                          <th className="px-3 py-2 type-label">Hour</th>
                          <th className="px-3 py-2 type-label">Visibility</th>
                          <th className="px-3 py-2 type-label">Band</th>
                          <th className="px-3 py-2 type-label">US AQI</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--line)]">
                        {payload.curve.points.slice(0, 6).map((pt, i) => (
                          <tr key={pt.t}>
                            <td className="px-3 py-2 type-data">{formatHHmm(pt.t)}</td>
                            <td className="px-3 py-2 type-data">{formatMeters(pt.meters)}</td>
                            <td className="px-3 py-2 type-small text-[var(--ink)]">{pt.band}</td>
                            <td className="px-3 py-2 type-data">
                              {payload.airHourly[i]?.aqi ?? '--'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>
            ) : null}
          </SkeletonHandoff>
        ) : null}
      </main>
    </div>
  );
}
