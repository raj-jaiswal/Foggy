'use client';

import type { ApiResult, FogCurve } from '@foggy/types';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { NumberBig } from '@/components/NumberBig';
import { Skeleton } from '@/components/Skeleton';
import { StateBlock } from '@/components/StateBlock';
import { VisibilityCurve } from '@/components/VisibilityCurve';
import { WatchPreviewsRail } from '@/components/WatchPreviewsRail';
import { SavedWatchesSection } from '@/components/SavedWatchesSection';
import { fetchFogCurve, fetchHealth, getApiBase } from '@/lib/api';
import {
  getTodayFixture,
  PLACE_OPTIONS,
  type TodayConditionItem,
  type TodayScreenState,
} from '@/lib/fixtures';
import {
  describeCurve,
  forecastHeadline,
  formatIstDateTime,
  formatIstHour,
} from '@/lib/forecastText';
import { useReducedMotion } from '@/lib/useReducedMotion';

const VALID_STATES: readonly TodayScreenState[] = [
  'ready',
  'loading',
  'empty',
  'stale',
  'partial',
  'error',
];

function parseDebugState(raw: string | null): TodayScreenState | null {
  if (process.env.NODE_ENV !== 'development') {
    return null;
  }
  if (raw && (VALID_STATES as readonly string[]).includes(raw)) {
    return raw as TodayScreenState;
  }
  return null;
}

/** Render the Today screen as an editorial winter dispatch wired to GET /fog/curve. */
export function TodayScreen() {
  const [placeLabel, setPlaceLabel] = useState('Patna');
  const [retryCount, setRetryCount] = useState(0);
  const [debugParam, setDebugParam] = useState<string | null>(null);
  const [apiLoading, setApiLoading] = useState(false);
  const [apiResult, setApiResult] = useState<ApiResult<FogCurve> | null>(null);
  const [healthMode, setHealthMode] = useState<'fixtures' | 'live' | null>(null);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (process.env.NODE_ENV === 'development' && typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      setDebugParam(params.get('state'));
    }
  }, []);

  const apiBase = getApiBase();
  const forcedDebugState = parseDebugState(debugParam);
  const place = PLACE_OPTIONS.find((item) => item.label === placeLabel) ?? PLACE_OPTIONS[0];

  useEffect(() => {
    if (!apiBase || forcedDebugState !== null) {
      setHealthMode(null);
      return;
    }
    const controller = new AbortController();
    fetchHealth(controller.signal).then((res) => {
      if (!controller.signal.aborted && res.ok) {
        setHealthMode(res.dataMode);
      }
    });
    return () => controller.abort();
  }, [apiBase, forcedDebugState]);

  useEffect(() => {
    if (!apiBase || forcedDebugState !== null) {
      setApiLoading(false);
      setApiResult(null);
      return;
    }

    const controller = new AbortController();
    setApiLoading(true);
    fetchFogCurve(place.lat, place.lng, controller.signal).then((result) => {
      if (!controller.signal.aborted) {
        setApiResult(result);
        setApiLoading(false);
      }
    });

    return () => controller.abort();
  }, [apiBase, forcedDebugState, place.lat, place.lng]);

  const handleRefresh = () => {
    setRetryCount((prev) => prev + 1);
    if (apiBase && forcedDebugState === null) {
      setApiLoading(true);
      fetchFogCurve(place.lat, place.lng).then((result) => {
        setApiResult(result);
        setApiLoading(false);
      });
    }
  };

  let activeState: TodayScreenState = forcedDebugState ?? 'ready';
  if (forcedDebugState === null && apiBase) {
    if (apiLoading && apiResult === null) {
      activeState = 'loading';
    } else if (apiResult && !apiResult.ok) {
      activeState = 'error';
    } else if (apiResult?.ok && apiResult.reading.stale) {
      activeState = 'stale';
    }
  } else if (retryCount > 0 && (forcedDebugState === 'error' || forcedDebugState === 'stale')) {
    activeState = 'ready';
  }

  const fixture = getTodayFixture(activeState, placeLabel);
  const liveCurve = apiResult?.ok ? apiResult : null;
  const apiError = apiResult && !apiResult.ok ? apiResult.error : null;

  const modeLabel = liveCurve
    ? liveCurve.dataMode === 'live'
      ? 'Live'
      : liveCurve.reading.assumed ? 'Synthetic demo' : 'Recorded replay'
    : apiError
      ? 'Unavailable'
      : 'Illustrative demo';

  const curveSourceLabel = liveCurve
    ? liveCurve.reading.assumed ? 'Synthetic fixture' : 'Open-Meteo model forecast'
    : fixture.curve.sourceLabel;

  const curveTimestampLabel = liveCurve
    ? `Fetched ${formatIstDateTime(liveCurve.reading.fetchedAt)}${liveCurve.reading.stale ? ' (stale)' : ''}`
    : fixture.curve.timestampLabel;

  const conditions: TodayConditionItem[] = liveCurve
    ? [
      {
        label: 'Fog windows',
        value: String(liveCurve.fogWindows.length),
        unit: liveCurve.fogWindows.length === 1 ? 'window (<1,000 m)' : 'windows (<1,000 m)',
        provenance: liveCurve.clearsAt
          ? `Clears ${formatIstHour(liveCurve.clearsAt)} IST`
          : '48-hour forecast',
        muted: liveCurve.reading.stale,
      },
      {
        label: 'Forecast points',
        value: String(liveCurve.points.length),
        unit: 'hours',
        provenance: `Fetched ${formatIstDateTime(liveCurve.reading.fetchedAt)}`,
        muted: liveCurve.reading.stale,
      },
    ]
    : fixture.conditions.filter(item => item.label !== 'Foggy score');

  const decisionEyebrow = liveCurve
    ? liveCurve.reading.stale
      ? `Stale forecast · ${formatIstDateTime(liveCurve.reading.fetchedAt)}`
      : `Forecast summary · ${place.label}`
    : fixture.decision.eyebrow;

  const decisionHeadline = liveCurve ? forecastHeadline(liveCurve) : fixture.decision.headline;

  const decisionReason = liveCurve
    ? describeCurve(liveCurve)
    : apiError
      ? `${apiError.message} No fallback forecast is substituted.`
      : fixture.decision.reason;

  const stateBanner = apiError
    ? {
        variant: 'error' as const,
        title: 'Visibility forecast unavailable.',
        body: `${apiError.message} (${apiError.code}).`,
      }
    : liveCurve
      ? liveCurve.reading.stale
        ? {
            variant: 'stale' as const,
            title: 'Weather forecast is stale.',
            body: `Last fetched ${formatIstDateTime(liveCurve.reading.fetchedAt)}. Refresh for a newer reading.`,
          }
        : undefined
      : fixture.stateBanner;

  const isReplayMode = liveCurve?.dataMode === 'fixtures' || apiError?.source === 'fixture';

  const sourcesFreshness = apiBase
    ? [
        {
          label: 'Weather',
          time: liveCurve ? formatIstDateTime(liveCurve.reading.fetchedAt) : null,
        },
        { label: 'Air', time: null },
        { label: 'Rail', time: null },
      ]
    : fixture.freshness;

  const showRefreshPrimary =
    fixture.primaryAction.kind === 'refresh' || Boolean(apiError) || Boolean(liveCurve?.reading.stale);

  const effectiveDataMode = liveCurve?.dataMode ?? healthMode;

  return (
    <main className="space-y-6">
      <div className="border-b border-line pb-2">
        <AppBar placeLabel={fixture.place.label} onSelectPlace={setPlaceLabel} />

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 pb-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="type-data-small text-ink">Mode: {modeLabel}</span>
            <span className="type-data-small text-muted">Source: {curveSourceLabel}</span>
            <span className="type-data-small text-muted">{curveTimestampLabel}</span>
          </div>
          {process.env.NODE_ENV === 'development' && forcedDebugState ? (
            <span className="type-label text-accent">{fixture.fixtureLabel}</span>
          ) : null}
        </div>
        {isReplayMode ? (
          <p className="type-small pb-2 text-muted">
            Patna uses a recorded forecast. The fog demo is synthetic.
          </p>
        ) : null}
      </div>

      {activeState === 'loading' ? (
        <div
          className={
            reducedMotion ? '' : 'transition-opacity duration-[var(--dur-2)] ease-[var(--ease-out)]'
          }
        >
          <Skeleton />
        </div>
      ) : (
        <div
          className={`space-y-6 ${reducedMotion ? '' : 'transition-opacity duration-[var(--dur-3)] ease-[var(--ease-out)]'
            }`}
        >
          {stateBanner ? (
            <StateBlock
              variant={stateBanner.variant}
              title={stateBanner.title}
              body={stateBanner.body}
            />
          ) : null}

          <section aria-label="Morning decision" className="space-y-4 border-b border-line pb-6">
            <div className="space-y-3">
              <p className="type-label">{decisionEyebrow}</p>
              <h1
                className={`type-editorial ${fixture.decision.historical || liveCurve?.reading.stale ? 'text-muted' : 'text-ink'
                  }`}
              >
                {decisionHeadline}
              </h1>
              <p className="type-body max-w-[60ch] text-text">{decisionReason}</p>
            </div>

            <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:flex-wrap sm:items-center">
              <Link href="/watch/new/" className="type-body inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
                New watch
              </Link>
              {showRefreshPrimary ? (
                <>
                  <button
                    type="button"
                    onClick={handleRefresh}
                    className="inline-flex min-h-12 w-full items-center justify-center rounded-[var(--radius-card)] bg-accent px-6 type-body font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:w-auto"
                  >
                    Refresh
                  </button>
                  <Link
                    href="/departure/"
                    className="inline-flex min-h-11 items-center justify-center px-3 type-body text-ink underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    Departure preview
                  </Link>
                </>
              ) : (
                <Link
                  href="/departure/"
                  className="inline-flex min-h-12 w-full items-center justify-center rounded-[var(--radius-card)] bg-accent px-6 type-body font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:w-auto"
                >
                  {fixture.primaryAction.label}
                </Link>
              )}

              <Link
                href="/connection/"
                className="inline-flex min-h-11 items-center justify-center px-3 type-body text-ink underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                Connection preview
              </Link>

              <Link
                href={`/air/window/?place=${encodeURIComponent(place.label)}`}
                className="inline-flex min-h-11 items-center justify-center px-3 type-body text-ink underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                Air Window preview
              </Link>

              <a
                href="#sources"
                className="inline-flex min-h-11 items-center justify-center px-3 type-body text-ink underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                {fixture.secondaryLink.label}
              </a>
            </div>
          </section>

          {liveCurve?.score != null && (
            <section aria-label="Foggy score" className="flex flex-wrap items-center gap-x-8 gap-y-3 border-b border-line pb-4">
              <div>
                <h2 className="type-label">Foggy score</h2>
                <NumberBig value={String(liveCurve.score)} muted={liveCurve.reading.stale} />
                <p className="type-small text-muted">{liveCurve.scoreBand}</p>
              </div>
              <div className="space-y-1 border-l border-line pl-4">
                <p className="type-label">Forecast visibility</p>
                <p className="type-data">{liveCurve.reading.value?.toLocaleString('en-IN')} m</p>
                <p className="type-data-small">Valid {formatIstDateTime(liveCurve.reading.validAt)}</p>
              </div>
            </section>
          )}

          <section
            aria-label="Current conditions"
            className="grid grid-cols-1 divide-y divide-line border-b border-line pb-6 sm:grid-cols-2 sm:divide-x sm:divide-y-0"
          >
            {conditions.map((item, idx) => (
              <div
                key={item.label}
                className={`py-3 sm:py-0 ${idx > 0 ? 'sm:pl-4' : ''} ${idx < conditions.length - 1 ? 'sm:pr-4' : ''
                  }`}
              >
                <p className="type-label">{item.label}</p>
                <p className="mt-1 flex items-baseline gap-1.5">
                  <span className={`type-data ${item.muted ? 'text-muted' : 'text-ink'}`}>
                    {item.value}
                  </span>
                  {item.unit ? <span className="type-small text-muted">{item.unit}</span> : null}
                </p>
                <p className="type-data-small mt-1">{item.provenance}</p>
              </div>
            ))}
          </section>

          <div className="grid grid-cols-1 gap-8 border-b border-line pb-6 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <VisibilityCurve
                points={liveCurve ? liveCurve.points : apiError ? [] : fixture.curve.points}
                fogWindows={liveCurve ? liveCurve.fogWindows : apiError ? [] : fixture.curve.fogWindows}
                clearsAt={liveCurve ? liveCurve.clearsAt : apiError ? null : fixture.curve.clearsAt}
                modeLabel={`Mode: ${modeLabel}`}
                sourceLabel={`Source: ${curveSourceLabel}`}
                timestampLabel={curveTimestampLabel}
                stale={liveCurve ? liveCurve.reading.stale : fixture.curve.stale}
                errorMessage={apiError ? apiError.message : null}
              />
              <Link href={`/curve/?place=${encodeURIComponent(place.label)}`}
                className="type-body inline-flex min-h-11 items-center underline underline-offset-4">
                View 48-hour fog curve
              </Link>
            </div>

            <WatchPreviewsRail
              key={retryCount}
              apiBase={apiBase}
              dataMode={forcedDebugState ? null : effectiveDataMode}
              place={place}
            />
          </div>

          <SavedWatchesSection apiBase={apiBase} />

          <section id="sources" aria-label="Sources and provenance" className="space-y-3 pt-1">
            <h2 className="type-label">Sources and provenance</h2>
            <Link href={`/sources/?place=${encodeURIComponent(place.label)}`}
              className="type-body inline-flex min-h-11 items-center underline underline-offset-4">
              View all sources
            </Link>
            <p className="type-small text-text">
              Mode: {modeLabel} · Source: {curveSourceLabel} · {curveTimestampLabel}. Watch
              previews use fixture/sample inputs in replay mode and do not save, schedule, or send
              anything.
            </p>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {sourcesFreshness.map((item, idx) => (
                <span key={item.label} className="inline-flex items-center gap-2">
                  {idx > 0 ? (
                    <span className="type-data-small text-muted" aria-hidden="true">
                      |
                    </span>
                  ) : null}
                  <span className="type-data-small">
                    {item.label} {item.time ?? 'unavailable'}
                  </span>
                </span>
              ))}
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
