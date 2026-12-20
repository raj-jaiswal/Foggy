'use client';

import type { ApiResult, FogCurve } from '@foggy/types';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { SavedWatchesSection } from '@/components/SavedWatchesSection';
import { Skeleton } from '@/components/Skeleton';
import { StateBlock } from '@/components/StateBlock';
import { TodayHero } from '@/components/TodayHero';
import { VisibilityCurve } from '@/components/VisibilityCurve';
import { WatchPreviewsRail } from '@/components/WatchPreviewsRail';
import { FrostCard } from '@/components/winter/FrostCard';
import { btnSecondaryClass } from '@/components/winter/PlayfulControls';
import { pageContainerClass } from '@/components/winter/WinterHeroShell';
import { fetchFogCurve, fetchHealth, getApiBase } from '@/lib/api';
import { PLACE_OPTIONS, type TodayScreenState } from '@/lib/fixtures';
import { readOfflineCache, writeOfflineCache } from '@/lib/offlineCache';
import { parsePlace, placeQuery, resolvePlace } from '@/lib/place';
import { buildTodayViewModel } from '@/lib/todayViewModel';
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
  if (process.env.NODE_ENV !== 'development') return null;
  if (raw && (VALID_STATES as readonly string[]).includes(raw)) return raw as TodayScreenState;
  return null;
}

/** Render the Today screen with full-bleed sky hero and spacious 1280px dashboard grid. */
export function TodayScreen() {
  const [placeLabel, setPlaceLabel] = useState<string>(PLACE_OPTIONS[0].label);
  const [retryCount, setRetryCount] = useState(0);
  const [debugParam, setDebugParam] = useState<string | null>(null);
  const [apiLoading, setApiLoading] = useState(true);
  const [apiResult, setApiResult] = useState<ApiResult<FogCurve> | null>(null);
  const [healthMode, setHealthMode] = useState<'fixtures' | 'live' | null>(null);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (process.env.NODE_ENV === 'development' && typeof window !== 'undefined') {
      setDebugParam(new URLSearchParams(window.location.search).get('state'));
    }
    setPlaceLabel(parsePlace(window.location.search).label);
  }, []);

  const choosePlace = (label: string) => {
    const next = resolvePlace(label);
    if (next.label !== placeLabel) {
      setApiResult(null);
      setApiLoading(Boolean(apiBase && !forcedDebugState));
    }
    setPlaceLabel(next.label);
    window.history.replaceState(null, '', `?${placeQuery(next)}`);
  };

  const apiBase = getApiBase();
  const forcedDebugState = parseDebugState(debugParam);
  const place = resolvePlace(placeLabel);

  useEffect(() => {
    if (!apiBase || forcedDebugState !== null) {
      setHealthMode(null);
      return;
    }
    const controller = new AbortController();
    fetchHealth(controller.signal).then((res) => {
      if (!controller.signal.aborted && res.ok) setHealthMode(res.dataMode);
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
    const cacheKey = `curve:${place.lat.toFixed(3)},${place.lng.toFixed(3)}`;
    setApiLoading(true);
    fetchFogCurve(place.lat, place.lng, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      if (result.ok) {
        writeOfflineCache(cacheKey, result);
        setApiResult(result);
      } else if (result.error.code === 'NETWORK_ERROR') {
        const cached = readOfflineCache<Extract<ApiResult<FogCurve>, { ok: true }>>(cacheKey);
        if (cached) {
          setApiResult({
            ...cached.value,
            reading: {
              ...cached.value.reading,
              stale: true,
              note: `Offline cached copy from ${cached.savedAt}. ${cached.value.reading.note ?? ''}`.trim(),
            },
          });
        } else {
          setApiResult(result);
        }
      } else {
        setApiResult(result);
      }
      setApiLoading(false);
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
    if (apiLoading && apiResult === null) activeState = 'loading';
    else if (apiResult && !apiResult.ok) activeState = 'error';
    else if (apiResult?.ok && apiResult.reading.stale) activeState = 'stale';
  } else if (retryCount > 0 && (forcedDebugState === 'error' || forcedDebugState === 'stale')) {
    activeState = 'ready';
  }

  const vm = buildTodayViewModel(activeState, placeLabel, apiBase, apiResult);
  const effectiveDataMode = vm.liveCurve?.dataMode ?? healthMode;

  return (
    <main className="w-full">
      <TodayHero
        placeLabel={vm.fixture.place.label}
        onSelectPlace={choosePlace}
        modeLabel={vm.modeLabel}
        curveSourceLabel={vm.curveSourceLabel}
        curveTimestampLabel={vm.curveTimestampLabel}
        fixtureLabel={vm.fixture.fixtureLabel}
        isSynthetic={vm.isSynthetic}
        decisionEyebrow={vm.decisionEyebrow}
        decisionHeadline={vm.decisionHeadline}
        decisionReason={vm.decisionReason}
        historicalOrStale={Boolean(vm.fixture.decision.historical || vm.liveCurve?.reading.stale)}
        showRefreshPrimary={vm.showRefreshPrimary}
        primaryActionLabel={vm.fixture.primaryAction.label}
        secondaryLinkLabel={vm.fixture.secondaryLink.label}
        onRefresh={handleRefresh}
        liveCurve={vm.liveCurve}
        conditions={vm.conditions}
      />

      <div className={`${pageContainerClass} py-10 sm:py-12`}>
        {activeState === 'loading' ? (
          <div className={reducedMotion ? '' : 'transition-opacity duration-[var(--dur-2)]'}>
            <Skeleton />
          </div>
        ) : (
          <div className={`space-y-12 ${reducedMotion ? '' : 'transition-opacity duration-[var(--dur-3)]'}`}>
            {vm.stateBanner ? (
              <StateBlock
                variant={vm.stateBanner.variant}
                title={vm.stateBanner.title}
                body={vm.stateBanner.body}
              />
            ) : null}

            <div className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12 lg:gap-10">
              <div className="flex flex-col gap-4 lg:col-span-7">
                <div className="flex items-baseline justify-between gap-3">
                  <h2 className="type-h3">Visibility forecast</h2>
                  <Link
                    href={`/curve/?${placeQuery(place)}`}
                    className="type-small font-semibold text-accent underline underline-offset-4 hover:text-accent-soft"
                  >
                    See full forecast &rarr;
                  </Link>
                </div>
                <VisibilityCurve
                  className="flex-1"
                  points={vm.liveCurve ? vm.liveCurve.points : vm.apiError ? [] : vm.fixture.curve.points}
                  fogWindows={vm.liveCurve ? vm.liveCurve.fogWindows : vm.apiError ? [] : vm.fixture.curve.fogWindows}
                  clearsAt={vm.liveCurve ? vm.liveCurve.clearsAt : vm.apiError ? null : vm.fixture.curve.clearsAt}
                  modeLabel={vm.modeLabel}
                  sourceLabel={vm.curveSourceLabel}
                  timestampLabel={vm.curveTimestampLabel}
                  stale={vm.liveCurve ? vm.liveCurve.reading.stale : vm.fixture.curve.stale}
                  errorMessage={vm.apiError ? vm.apiError.message : null}
                />
              </div>

              <WatchPreviewsRail
                key={retryCount}
                apiBase={apiBase}
                dataMode={forcedDebugState ? null : effectiveDataMode}
                place={place}
              />
            </div>

            <SavedWatchesSection apiBase={apiBase} />

            <FrostCard className="space-y-4">
              <section id="sources" aria-label="Sources and provenance" className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="type-h3">Where this data comes from</h2>
                  <Link href={`/sources/?${placeQuery(place)}`} className={btnSecondaryClass}>
                    Check all sources
                  </Link>
                </div>
                <p className="type-small max-w-3xl text-muted">
                  {vm.modeLabel} · {vm.curveSourceLabel} · {vm.curveTimestampLabel}. Foggy re-checks saved watches every ten minutes and saves the latest verdict or wake time for you.
                </p>
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-1">
                  {vm.sourcesFreshness.map((item) => (
                    <span key={item.label} className="type-small text-ink">
                      <strong className="font-semibold">{item.label}:</strong>{' '}
                      <span className="text-muted">{item.time ?? 'Not fetched yet'}</span>
                    </span>
                  ))}
                </div>
              </section>
            </FrostCard>
          </div>
        )}
      </div>
    </main>
  );
}
