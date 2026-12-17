'use client';

import type { AirWindowPreview, ApiResult } from '@foggy/types';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { StateBlock } from '@/components/StateBlock';
import { fetchAirWindow, getApiBase } from '@/lib/api';
import { PLACE_OPTIONS } from '@/lib/fixtures';
import { formatIstDateTime, formatIstHour } from '@/lib/forecastText';

const DURATION_OPTIONS = [60, 90, 120] as const;

function resolveInitialPlace(raw: string | null): string {
  if (!raw) {
    return 'Patna';
  }
  const match = PLACE_OPTIONS.find((item) => item.label === raw);
  return match ? match.label : 'Patna';
}

function formatWindowRange(startIso: string, endIso: string): string {
  const crossesMidnight = startIso.slice(0, 10) !== endIso.slice(0, 10);
  if (crossesMidnight) {
    return `${formatIstDateTime(startIso)} – ${formatIstDateTime(endIso)}`;
  }
  return `${formatIstHour(startIso)} – ${formatIstHour(endIso)} IST`;
}

/** Render the Air Window forecast preview wired to GET /air/window. */
export function AirWindowScreen() {
  const searchParams = useSearchParams();
  const [placeLabel, setPlaceLabel] = useState(() =>
    resolveInitialPlace(searchParams.get('place')),
  );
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

  const isFixture =
    payload?.dataMode === 'fixtures' || payload?.source === 'synthetic fixture';
  const missingDemoCityFixture = Boolean(
    payload && isFixture && windows.length === 0 && place.label !== 'Patna',
  );

  const modeLabel = payload
    ? isFixture
      ? 'Synthetic demo'
      : 'Live'
    : 'Unavailable';

  const sourceLabel = payload
    ? payload.source === 'open-meteo-air'
      ? 'open-meteo-air (model forecast)'
      : payload.source
    : 'unavailable';

  const fetchedLabel = payload?.fetchedAt ? formatIstDateTime(payload.fetchedAt) : 'Unavailable';

  const validHours = payload
    ? Array.from(
        new Set(payload.windows.flatMap((w) => w.contributions.map((c) => c.validAt))),
      )
    : [];

  const summaryHeadline = !apiBase
    ? 'Air Window preview unavailable.'
    : loading
      ? 'Checking forecast windows…'
      : apiError
        ? 'Air Window preview unavailable.'
        : missingDemoCityFixture
          ? `No synthetic forecast for ${place.label}.`
          : windows.length > 0
            ? 'Lower forecast PM2.5 among the available windows.'
            : `No forecast windows to show for ${place.label} right now.`;

  const summaryBody = !apiBase
    ? 'API base URL is not configured in this build.'
    : loading
      ? `Loading ${durationMinutes}-minute forecast windows for ${place.label}.`
      : apiError
        ? 'Could not load air forecast windows for this place.'
        : missingDemoCityFixture
          ? 'Only Patna has a synthetic forecast for this demo.'
          : windows.length > 0 && payload
            ? payload.method
            : 'Try another place or retry.';

  return (
    <main className="space-y-6 py-4">
      <header className="space-y-3 border-b border-line pb-4">
        <AppBar placeLabel={place.label} onSelectPlace={setPlaceLabel} />

        <Link
          href="/"
          className="inline-flex min-h-11 items-center gap-1 type-body text-ink underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <span className="foggy-icon" aria-hidden="true">
            arrow_back
          </span>
          <span>Back to Today</span>
        </Link>

        {loading ? (
          <p className="type-data-small text-muted">Checking forecast windows…</p>
        ) : payload && !missingDemoCityFixture ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="type-data-small text-ink">Mode: {modeLabel}</span>
            <span className="type-data-small text-muted">Source: {sourceLabel}</span>
            <span className="type-data-small text-muted">Fetched: {fetchedLabel}</span>
          </div>
        ) : missingDemoCityFixture ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="type-data-small text-ink">Mode: Synthetic demo</span>
          </div>
        ) : null}

        {!loading && isFixture && !missingDemoCityFixture && windows.length > 0 ? (
          <p className="type-small text-muted">
            Synthetic demo: uses reconstructed hourly timestamps and is not a station reading.
            Only Patna has a synthetic fixture.
          </p>
        ) : null}
      </header>

      <section aria-label="Air window summary" className="space-y-3 border-b border-line pb-6">
        <p className="type-label">
          Air window preview · {place.label} · {durationMinutes} min
        </p>
        <h1 className="type-editorial">{summaryHeadline}</h1>
        <p className="type-body max-w-[62ch] text-text">{summaryBody}</p>

        <fieldset className="flex flex-wrap items-center gap-2 border-0 p-0 pt-1">
          <legend className="sr-only">Window duration</legend>
          {DURATION_OPTIONS.map((mins) => {
            const selected = durationMinutes === mins;
            return (
              <button
                key={mins}
                type="button"
                aria-pressed={selected}
                onClick={() => setDurationMinutes(mins)}
                className={`inline-flex min-h-11 items-center justify-center rounded-[var(--radius-sm)] border px-3 type-small font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                  selected
                    ? 'border-ink bg-accent-tint text-ink'
                    : 'border-line bg-surface text-text'
                }`}
              >
                {mins} min
              </button>
            );
          })}
        </fieldset>
      </section>

      {!apiBase ? (
        <StateBlock
          variant="error"
          title="Air Window preview unavailable."
          body="API base URL is not configured in this build."
        />
      ) : loading ? (
        <StateBlock
          variant="loading"
          title="Checking forecast windows…"
          body={`Loading ${durationMinutes}-minute forecast windows for ${place.label}.`}
        />
      ) : apiError ? (
        <StateBlock
          variant="error"
          title="Air Window preview unavailable."
          body="Could not load forecast windows for this place. Check your connection and try again."
          action={{
            label: 'Retry',
            onClick: () => loadWindows(place.lat, place.lng, durationMinutes),
          }}
        />
      ) : missingDemoCityFixture ? (
        <StateBlock
          variant="partial"
          title={`Only Patna has a synthetic forecast for this demo.`}
          body={`Switch the place picker above to Patna to view the synthetic demo windows, or retry.`}
          action={{
            label: 'Retry',
            onClick: () => loadWindows(place.lat, place.lng, durationMinutes),
          }}
        />
      ) : payload && windows.length === 0 ? (
        <StateBlock
          variant="partial"
          title={`No forecast windows to show for ${place.label} right now.`}
          body="Try another place or retry."
          action={{
            label: 'Retry',
            onClick: () => loadWindows(place.lat, place.lng, durationMinutes),
          }}
        />
      ) : payload ? (
        <div className="grid grid-cols-1 gap-8 border-b border-line pb-6 lg:grid-cols-12">
          <section aria-label="Ranked air windows" className="space-y-3 lg:col-span-7">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="type-label">Available windows (lowest forecast PM2.5 first)</h2>
              <span className="type-data-small">{windows.length} shown</span>
            </div>

            <ol className="border-t border-line">
              {windows.map((win, idx) => (
                <li
                  key={`${win.start}-${win.end}`}
                  className="flex flex-wrap items-baseline justify-between gap-3 border-b border-line py-4"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="type-label">Rank {idx + 1}</p>
                    <p className="type-h3">{formatWindowRange(win.start, win.end)}</p>
                    <p className="type-data-small">
                      Forecast hours:{' '}
                      {win.contributions.map((c) => formatIstHour(c.validAt)).join(', ')} IST
                    </p>
                  </div>

                  <p className="type-data shrink-0">
                    {win.averagePm25.toFixed(2)}{' '}
                    <span className="type-small text-muted">{payload.unit}</span>
                  </p>
                </li>
              ))}
            </ol>
          </section>

          <section aria-label="Forecast provenance" className="space-y-3 lg:col-span-5">
            <h2 className="type-label">Provenance &amp; limits</h2>
            <div className="space-y-2 border-t border-b border-line py-3">
              <p className="type-data-small text-ink">Mode: {modeLabel}</p>
              <p className="type-data-small">Source: {sourceLabel}</p>
              <p className="type-data-small">Fetched: {fetchedLabel}</p>
              {validHours.length > 0 ? (
                <p className="type-data-small">
                  Valid times covered: {validHours.map((h) => formatIstHour(h)).join(', ')} IST
                </p>
              ) : null}
            </div>
            <p className="type-small text-muted">
              Modelled PM2.5 comparison only. Not a station reading and not medical or exercise
              advice.
            </p>
          </section>
        </div>
      ) : null}
    </main>
  );
}
