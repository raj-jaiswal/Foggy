'use client';

import type { AirWindowPreview, ApiResult } from '@foggy/types';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { StateBlock } from '@/components/StateBlock';
import { FrostCard } from '@/components/winter/FrostCard';
import { PixelAirBreeze } from '@/components/winter/PixelDoodles';
import { btnSecondaryClass, pillToggleClass } from '@/components/winter/PlayfulControls';
import { pageContainerClass, WinterHeroShell } from '@/components/winter/WinterHeroShell';
import { fetchAirWindow, getApiBase } from '@/lib/api';
import { PLACE_OPTIONS } from '@/lib/fixtures';
import { formatIstDateTime, formatIstHour } from '@/lib/forecastText';

const DURATION_OPTIONS = [60, 90, 120] as const;

function resolveInitialPlace(raw: string | null): string {
  if (!raw) return 'Patna';
  const match = PLACE_OPTIONS.find((item) => item.label === raw);
  return match ? match.label : 'Patna';
}

function formatWindowRange(startIso: string, endIso: string): string {
  if (startIso.slice(0, 10) !== endIso.slice(0, 10)) {
    return `${formatIstDateTime(startIso)} – ${formatIstDateTime(endIso)}`;
  }
  return `${formatIstHour(startIso)} – ${formatIstHour(endIso)} IST`;
}

/** Render the Air Window forecast preview wired to GET /air/window. */
export function AirWindowScreen() {
  const searchParams = useSearchParams();
  const [placeLabel, setPlaceLabel] = useState(() => resolveInitialPlace(searchParams.get('place')));
  const [durationMinutes, setDurationMinutes] = useState<number>(90);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ApiResult<AirWindowPreview> | null>(null);
  const requestSeqRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  const apiBase = getApiBase();
  const place = PLACE_OPTIONS.find((item) => item.label === placeLabel) ?? PLACE_OPTIONS[0];

  const loadWindows = (lat: number, lng: number, duration: number) => {
    if (!apiBase) {
      setLoading(false);
      setResult(null);
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const seq = ++requestSeqRef.current;

    setLoading(true);
    setResult(null);

    fetchAirWindow(lat, lng, duration, controller.signal).then((res) => {
      if (!controller.signal.aborted && seq === requestSeqRef.current) {
        setResult(res);
        setLoading(false);
      }
    });
  };

  useEffect(() => {
    if (!apiBase) {
      setLoading(false);
      setResult(null);
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const seq = ++requestSeqRef.current;

    setLoading(true);
    setResult(null);

    fetchAirWindow(place.lat, place.lng, durationMinutes, controller.signal).then((res) => {
      if (!controller.signal.aborted && seq === requestSeqRef.current) {
        setResult(res);
        setLoading(false);
      }
    });

    return () => controller.abort();
  }, [apiBase, place.lat, place.lng, durationMinutes]);

  const payload = !loading && result?.ok ? result : null;
  const apiError = !loading && result && !result.ok ? result.error : null;
  const windows = payload ? payload.windows.slice(0, 3) : [];

  const isFixture = payload?.dataMode === 'fixtures' || payload?.source === 'synthetic fixture';
  const missingDemoCityFixture = Boolean(payload && isFixture && windows.length === 0 && place.label !== 'Patna');

  const modeLabel = payload ? (isFixture ? 'Sample forecast demo' : 'Live forecast') : 'Unavailable';
  const sourceLabel = payload
    ? payload.source === 'open-meteo-air'
      ? 'Open-Meteo Air Quality forecast'
      : payload.source
    : 'unavailable';
  const fetchedLabel = payload?.fetchedAt ? formatIstDateTime(payload.fetchedAt) : 'Unavailable';
  const validHours = payload
    ? Array.from(new Set(payload.windows.flatMap((w) => w.contributions.map((c) => c.validAt))))
    : [];

  const summaryHeadline = !apiBase
    ? 'Air Window preview unavailable'
    : loading
      ? 'Checking outdoor air windows…'
      : apiError
        ? 'Air Window preview unavailable'
        : missingDemoCityFixture
          ? `No sample air forecast for ${place.label}`
          : windows.length > 0
            ? 'Best forecast outdoor windows'
            : `No forecast windows for ${place.label} right now`;

  const summaryBody = !apiBase
    ? 'Connect to the Foggy server to compare forecast air quality windows.'
    : loading
      ? `Looking at ${durationMinutes}-minute slots in ${place.label}…`
      : apiError
        ? 'Could not load air forecast windows for this place.'
        : missingDemoCityFixture
          ? 'Only Patna has a sample air forecast in demo mode.'
          : windows.length > 0 && payload
            ? payload.method
            : 'Try another place or try again.';

  return (
    <main className="w-full">
      <WinterHeroShell variant="compact" className="space-y-6">
        <AppBar placeLabel={place.label} onSelectPlace={setPlaceLabel} />

        <div className="flex flex-wrap items-center gap-3">
          <Link href="/" className={btnSecondaryClass}>
            <span className="foggy-icon" aria-hidden="true">arrow_back</span>
            <span>Back to Today</span>
          </Link>
          <p className="type-small text-ink/80">
            {loading
              ? 'Checking forecast windows…'
              : payload && !missingDemoCityFixture
                ? `${modeLabel} · ${sourceLabel} · Updated ${fetchedLabel}`
                : missingDemoCityFixture
                  ? 'Sample demo'
                  : ''}
          </p>
        </div>

        {!loading && isFixture && !missingDemoCityFixture && windows.length > 0 ? (
          <p className="type-small max-w-2xl text-ink/80">
            Sample forecast with reconstructed hourly timestamps (not a live station reading). Only Patna is included in demo mode.
          </p>
        ) : null}

        <FrostCard snowLedge className="space-y-5">
          <section aria-label="Air window summary" className="space-y-4">
            <div className="flex items-start justify-between gap-6">
              <div className="space-y-2">
                <p className="type-label text-safe">
                  Outdoor air · {place.label} · {durationMinutes} minutes
                </p>
                <h1 className="type-editorial">{summaryHeadline}</h1>
                <p className="type-body max-w-[65ch] text-text">{summaryBody}</p>
              </div>
              <PixelAirBreeze className="hidden h-14 w-16 shrink-0 sm:block" />
            </div>

            <fieldset className="flex flex-wrap items-center gap-2.5 border-0 p-0 pt-1">
              <legend className="sr-only">Window duration</legend>
              {DURATION_OPTIONS.map((mins) => (
                <button
                  key={mins}
                  type="button"
                  aria-pressed={durationMinutes === mins}
                  onClick={() => setDurationMinutes(mins)}
                  className={pillToggleClass(durationMinutes === mins)}
                >
                  {mins} min
                </button>
              ))}
            </fieldset>
          </section>
        </FrostCard>
      </WinterHeroShell>

      <div className={`${pageContainerClass} py-10`}>
        {!apiBase ? (
          <StateBlock variant="error" title="Air Window preview unavailable" body="Connect to the Foggy server to compare outdoor air windows." />
        ) : loading ? (
          <StateBlock
            variant="loading"
            title="Finding cleaner air windows…"
            body={`Checking ${durationMinutes}-minute forecast slots for ${place.label}.`}
          />
        ) : apiError ? (
          <StateBlock
            variant="error"
            title="Air Window preview unavailable"
            body="Could not load forecast windows for this place. Check your connection and try again."
            action={{ label: 'Try again', onClick: () => loadWindows(place.lat, place.lng, durationMinutes) }}
          />
        ) : missingDemoCityFixture ? (
          <StateBlock
            variant="partial"
            title="Only Patna has a sample air forecast in demo mode"
            body="Pick Patna in the place menu above to explore the sample air windows."
            action={{ label: 'Try again', onClick: () => loadWindows(place.lat, place.lng, durationMinutes) }}
          />
        ) : payload && windows.length === 0 ? (
          <StateBlock
            variant="partial"
            title={`No forecast windows for ${place.label} right now`}
            body="Try another place or refresh."
            action={{ label: 'Try again', onClick: () => loadWindows(place.lat, place.lng, durationMinutes) }}
          />
        ) : payload ? (
          <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12 lg:gap-10">
            <section aria-label="Ranked air windows" className="space-y-4 lg:col-span-7">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="type-h3">Top outdoor slots (lowest forecast PM2.5 first)</h2>
                <span className="type-small text-muted">{windows.length} shown</span>
              </div>

              <ol className="space-y-4">
                {windows.map((win, idx) => (
                  <li key={`${win.start}-${win.end}`}>
                    <FrostCard tone={idx === 0 ? 'safe' : 'ice'} className="flex flex-wrap items-center justify-between gap-4">
                      <div className="min-w-0 space-y-1">
                        <p className="type-label text-accent">Choice {idx + 1}</p>
                        <p className="type-h3">{formatWindowRange(win.start, win.end)}</p>
                        <p className="type-small text-muted">
                          Hours: {win.contributions.map((c) => formatIstHour(c.validAt)).join(', ')} IST
                        </p>
                      </div>

                      <p className="type-data shrink-0">
                        {win.averagePm25.toFixed(2)}{' '}
                        <span className="type-small text-muted">{payload.unit}</span>
                      </p>
                    </FrostCard>
                  </li>
                ))}
              </ol>
            </section>

            <FrostCard className="space-y-4 lg:col-span-5">
              <section aria-label="Forecast provenance" className="space-y-3">
                <h2 className="type-h3">About this forecast</h2>
                <div className="space-y-2 rounded-[var(--radius-sm)] border border-line bg-bg/70 p-4">
                  <p className="type-small text-ink">
                    <strong>Mode:</strong> {modeLabel}
                  </p>
                  <p className="type-small text-muted">
                    <strong>Source:</strong> {sourceLabel}
                  </p>
                  <p className="type-small text-muted">
                    <strong>Updated:</strong> {fetchedLabel}
                  </p>
                  {validHours.length > 0 ? (
                    <p className="type-small text-muted">
                      <strong>Hours compared:</strong> {validHours.map((h) => formatIstHour(h)).join(', ')} IST
                    </p>
                  ) : null}
                </div>
                <p className="type-small text-muted">
                  Modelled PM2.5 comparison only — not a live station reading and not medical or exercise advice.
                </p>
              </section>
            </FrostCard>
          </div>
        ) : null}
      </div>
    </main>
  );
}
