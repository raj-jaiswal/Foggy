'use client';

import type { AirWindowPreview, DeparturePreview } from '@foggy/types';
import { useEffect, useRef, useState } from 'react';
import { SnowHoverCard } from '@/components/winter/FrostCard';
import { PixelAirBreeze, PixelMug, PixelTrain } from '@/components/winter/PixelDoodles';
import {
  type ConnectionPreviewPayload,
  fetchAirWindow,
  fetchConnectionPreview,
  fetchDeparturePreview,
} from '@/lib/api';
import { DEPARTURE_SAMPLE_INPUT } from '@/lib/demoInputs';
import { formatIstDateTime, formatIstHour } from '@/lib/forecastText';

export interface WatchPreviewsRailProps {
  apiBase: string;
  dataMode: 'fixtures' | 'live' | null;
  place: { lat: number; lng: number; label: string; cpcbCity: string };
}

interface RowState<T> {
  loading: boolean;
  error: boolean;
  data: T | null;
}

const IST_DATE = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

function formatIstDate(iso: string): string {
  const parsed = Date.parse(iso);
  return Number.isNaN(parsed) ? iso.slice(0, 10) : IST_DATE.format(new Date(parsed));
}

function formatAirRange(startIso: string, endIso: string): string {
  if (startIso.slice(0, 10) !== endIso.slice(0, 10)) {
    return `${formatIstDateTime(startIso)} – ${formatIstDateTime(endIso)}`;
  }
  return `${formatIstHour(startIso)} – ${formatIstHour(endIso)} IST`;
}

/** Render the three friendly snow-hover Watch preview cards and Air Stations card. */
export function WatchPreviewsRail({
  apiBase,
  dataMode,
  place,
}: WatchPreviewsRailProps) {
  const [dep, setDep] = useState<RowState<DeparturePreview>>({ loading: false, error: false, data: null });
  const [conn, setConn] = useState<RowState<ConnectionPreviewPayload>>({ loading: false, error: false, data: null });
  const [air, setAir] = useState<RowState<AirWindowPreview>>({ loading: false, error: false, data: null });

  const dcSeqRef = useRef(0);
  const airSeqRef = useRef(0);
  const isFixtureMode = Boolean(apiBase) && dataMode === 'fixtures';

  useEffect(() => {
    if (!isFixtureMode) {
      setDep({ loading: false, error: false, data: null });
      setConn({ loading: false, error: false, data: null });
      return;
    }

    const seq = ++dcSeqRef.current;
    const controller = new AbortController();
    setDep({ loading: true, error: false, data: null });
    setConn({ loading: true, error: false, data: null });

    fetchDeparturePreview(DEPARTURE_SAMPLE_INPUT, controller.signal).then((res) => {
      if (!controller.signal.aborted && seq === dcSeqRef.current) {
        setDep({ loading: false, error: !res.ok, data: res.ok ? res : null });
      }
    });

    fetchConnectionPreview(undefined, controller.signal).then((res) => {
      if (!controller.signal.aborted && seq === dcSeqRef.current) {
        setConn({ loading: false, error: !res.ok, data: res.ok ? res : null });
      }
    });

    return () => controller.abort();
  }, [isFixtureMode]);

  useEffect(() => {
    if (!isFixtureMode) {
      setAir({ loading: false, error: false, data: null });
      return;
    }

    const seq = ++airSeqRef.current;
    const controller = new AbortController();
    setAir({ loading: true, error: false, data: null });

    fetchAirWindow(place.lat, place.lng, 90, controller.signal).then((res) => {
      if (!controller.signal.aborted && seq === airSeqRef.current) {
        setAir({ loading: false, error: !res.ok, data: res.ok ? res : null });
      }
    });

    return () => controller.abort();
  }, [isFixtureMode, place.lat, place.lng]);

  const connConfirmed = conn.data && conn.data.verdict !== 'cannot confirm' ? conn.data : null;
  const bestAir = air.data?.windows[0] ?? null;

  return (
    <section aria-label="Watch previews" className="flex flex-col gap-4 lg:col-span-5">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="type-h3">Quick previews</h2>
        <span className="type-small text-muted">
          {isFixtureMode ? 'Sample scenarios' : dataMode === 'live' ? 'Live mode' : 'Explore tools'}
        </span>
      </div>

      <div className="flex flex-1 flex-col justify-between gap-4">
        <SnowHoverCard href="/departure/">
          <div className="flex items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-3.5">
              <div className="shrink-0 rounded-xl border border-ember/30 bg-ember-tint p-2">
                <PixelMug className="h-8 w-8" />
              </div>
              <div className="min-w-0 space-y-0.5">
                <p className="type-label text-ember-ink">Morning departure</p>
                <p className="type-h3 truncate">
                  {isFixtureMode
                    ? dep.loading
                      ? 'Loading morning plan…'
                      : dep.error
                        ? 'Departure preview unavailable'
                        : dep.data
                          ? `Wake ${formatIstHour(dep.data.wakeBy)} · Leave ${formatIstHour(dep.data.leaveBy)}`
                          : 'Plan your wake and leave times'
                    : 'Plan your wake and leave times'}
                </p>
                <p className="type-small truncate text-muted">
                  {isFixtureMode && dep.data
                    ? `Sample plan for ${formatIstDate(dep.data.wakeBy)}`
                    : 'Work back from your arrival deadline'}
                </p>
              </div>
            </div>
            <span className="foggy-icon shrink-0 text-accent transition-transform group-hover:translate-x-1" aria-hidden="true">
              arrow_forward
            </span>
          </div>
        </SnowHoverCard>

        <SnowHoverCard href="/connection/">
          <div className="flex items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-3.5">
              <div className="shrink-0 rounded-xl border border-accent-soft/30 bg-frost-tint p-2">
                <PixelTrain className="h-8 w-8" />
              </div>
              <div className="min-w-0 space-y-0.5">
                <p className="type-label text-accent">Train connection</p>
                <p className="type-h3 truncate">
                  {isFixtureMode
                    ? conn.loading
                      ? 'Checking sample transfer…'
                      : conn.error
                        ? 'Connection preview unavailable'
                        : connConfirmed
                          ? `DDU transfer · ${connConfirmed.marginMinutes >= 0 ? `${connConfirmed.marginMinutes} min spare` : `${Math.abs(connConfirmed.marginMinutes)} min short`}`
                          : conn.data
                            ? 'Cannot confirm transfer'
                            : 'Check a train transfer'
                    : 'Check a train transfer'}
                </p>
                <p className="type-small truncate text-muted">
                  {isFixtureMode && conn.data
                    ? 'Test how incoming train delays affect your transfer'
                    : 'Simulate an incoming delay at your interchange'}
                </p>
              </div>
            </div>
            <span className="foggy-icon shrink-0 text-accent transition-transform group-hover:translate-x-1" aria-hidden="true">
              arrow_forward
            </span>
          </div>
        </SnowHoverCard>

        <SnowHoverCard href={`/air/window/?place=${encodeURIComponent(place.label)}`}>
          <div className="flex items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-3.5">
              <div className="shrink-0 rounded-xl border border-safe/30 bg-safe-tint p-2">
                <PixelAirBreeze className="h-8 w-8" />
              </div>
              <div className="min-w-0 space-y-0.5">
                <p className="type-label text-safe">Outdoor air window · 90 min</p>
                <p className="type-h3 truncate">
                  {isFixtureMode
                    ? air.loading
                      ? 'Finding cleaner air windows…'
                      : air.error
                        ? 'Air forecast unavailable'
                        : bestAir
                          ? `${formatAirRange(bestAir.start, bestAir.end)}`
                          : `No sample air forecast for ${place.label}`
                    : 'Find cleaner outdoor hours'}
                </p>
                <p className="type-small truncate text-muted">
                  {isFixtureMode && bestAir && air.data
                    ? `Around ${bestAir.averagePm25.toFixed(1)} ${air.data.unit} forecast PM2.5 in ${place.label}`
                    : `Compare 90-min forecast air windows in ${place.label}`}
                </p>
              </div>
            </div>
            <span className="foggy-icon shrink-0 text-accent transition-transform group-hover:translate-x-1" aria-hidden="true">
              arrow_forward
            </span>
          </div>
        </SnowHoverCard>

        <SnowHoverCard href={`/air/?city=${encodeURIComponent(place.cpcbCity)}&lat=${place.lat}&lng=${place.lng}`}>
          <div className="flex items-center justify-between gap-4">
            <div className="space-y-0.5">
              <p className="type-h3">Browse local air stations</p>
              <p className="type-small text-muted">See reported station readings near {place.label}</p>
            </div>
            <span className="foggy-icon shrink-0 text-accent transition-transform group-hover:translate-x-1" aria-hidden="true">
              arrow_forward
            </span>
          </div>
        </SnowHoverCard>
      </div>
    </section>
  );
}
