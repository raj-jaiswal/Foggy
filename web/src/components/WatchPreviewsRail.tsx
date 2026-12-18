'use client';

import type { AirWindowPreview, DeparturePreview } from '@foggy/types';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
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

/** Render the three linked Watch previews rows (Departure, Connection, Air Window). */
export function WatchPreviewsRail({
  apiBase,
  dataMode,
  place,
}: WatchPreviewsRailProps) {
  const [dep, setDep] = useState<RowState<DeparturePreview>>({
    loading: false,
    error: false,
    data: null,
  });
  const [conn, setConn] = useState<RowState<ConnectionPreviewPayload>>({
    loading: false,
    error: false,
    data: null,
  });
  const [air, setAir] = useState<RowState<AirWindowPreview>>({
    loading: false,
    error: false,
    data: null,
  });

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
    <section aria-label="Watch previews" className="space-y-3 lg:col-span-5">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="type-label">Watch previews</h2>
        <span className="type-data-small">
          {isFixtureMode ? 'Demo & synthetic' : dataMode === 'live' ? 'Live mode' : 'Preview links'}
        </span>
      </div>

      <div className="border-t border-line">
        <Link
          href="/departure/"
          className="relative flex min-h-16 items-center justify-between gap-4 border-b border-line py-3 pl-4 pr-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <span
            aria-hidden="true"
            className={`absolute top-2 bottom-2 left-0 w-1 rounded-[var(--radius-sm)] ${
              dep.data ? 'bg-safe' : 'bg-muted'
            }`}
          />
          <div className="min-w-0">
            <p className="type-label">Departure</p>
            <p className="type-h3 truncate">
              {isFixtureMode
                ? dep.loading
                  ? 'Loading departure preview…'
                  : dep.error
                    ? 'Departure preview unavailable.'
                    : dep.data
                      ? `Wake ${formatIstHour(dep.data.wakeBy)} · Leave ${formatIstHour(dep.data.leaveBy)}`
                      : 'Enter a route estimate'
                : 'Enter a route estimate'}
            </p>
            <p className="type-small truncate text-muted">
              {isFixtureMode && dep.data
                ? `${formatIstDate(dep.data.wakeBy)} · Demo inputs · not your plan.`
                : 'Calculate leave and wake times from your route'}
            </p>
          </div>
          <span className="type-data shrink-0 text-ink">
            {isFixtureMode && dep.data ? formatIstHour(dep.data.wakeBy) : 'Open'}
          </span>
        </Link>

        <Link
          href="/connection/"
          className="relative flex min-h-16 items-center justify-between gap-4 border-b border-line py-3 pl-4 pr-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <span
            aria-hidden="true"
            className={`absolute top-2 bottom-2 left-0 w-1 rounded-[var(--radius-sm)] ${
              connConfirmed
                ? connConfirmed.verdict === 'short'
                  ? 'bg-blocked'
                  : 'bg-safe'
                : 'bg-muted'
            }`}
          />
          <div className="min-w-0">
            <p className="type-label">Connection</p>
            <p className="type-h3 truncate">
              {isFixtureMode
                ? conn.loading
                  ? 'Loading connection preview…'
                  : conn.error
                    ? 'Connection preview unavailable.'
                    : connConfirmed
                      ? `DDU transfer: ${connConfirmed.verdict}`
                      : conn.data
                        ? 'Cannot confirm connection'
                        : 'Open connection preview'
                : 'Open connection preview'}
            </p>
            <p className="type-small truncate text-muted">
              {isFixtureMode && conn.data
                ? 'Synthetic demo · simulate incoming delay'
                : 'Simulate incoming train delay at interchange'}
            </p>
          </div>
          <span className="type-data shrink-0 text-ink">
            {isFixtureMode && connConfirmed
              ? connConfirmed.marginMinutes >= 0
                ? `${connConfirmed.marginMinutes} min spare`
                : `${Math.abs(connConfirmed.marginMinutes)} min short`
              : 'Open'}
          </span>
        </Link>

        <Link
          href={`/air/window/?place=${encodeURIComponent(place.label)}`}
          className="relative flex min-h-16 items-center justify-between gap-4 border-b border-line py-3 pl-4 pr-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <span
            aria-hidden="true"
            className={`absolute top-2 bottom-2 left-0 w-1 rounded-[var(--radius-sm)] ${
              bestAir ? 'bg-safe' : 'bg-muted'
            }`}
          />
          <div className="min-w-0">
            <p className="type-label">Air Window · 90 min</p>
            <p className="type-h3 truncate">
              {isFixtureMode
                ? air.loading
                  ? 'Loading air window preview…'
                  : air.error
                    ? 'Air Window preview unavailable.'
                    : bestAir
                      ? formatAirRange(bestAir.start, bestAir.end)
                      : `No synthetic fixture for ${place.label}.`
                : 'Open air window preview'}
            </p>
            <p className="type-small truncate text-muted">
              {isFixtureMode && air.data
                ? `Synthetic demo · model forecast · ${place.label}`
                : `Check lowest 90-min PM2.5 windows for ${place.label}`}
            </p>
          </div>
          <span className="type-data shrink-0 text-ink">
            {isFixtureMode && bestAir && air.data
              ? `${bestAir.averagePm25.toFixed(2)} ${air.data.unit}`
              : isFixtureMode && air.data
                ? 'No data'
                : 'Open'}
          </span>
        </Link>
        <Link href={`/air/?city=${encodeURIComponent(place.cpcbCity)}`} className="type-body inline-flex min-h-11 items-center underline underline-offset-4">
          View air stations
        </Link>
      </div>
    </section>
  );
}
