'use client';

import Link from 'next/link';
import React, { useCallback, useEffect, useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { FogDial } from '@/components/FogDial';
import { ProgressButton, SearchExpandField } from '@/components/MotionControls';
import { Rule } from '@/components/Rule';
import { Skeleton, SkeletonHandoff } from '@/components/Skeleton';
import { StateBlock } from '@/components/StateBlock';
import { fetchPlaces, fetchToday, getActivePlace } from '@/lib/api';
import { setHomePlace } from '@/lib/device';
import { formatHHmm } from '@/lib/format';
import { useDebugState } from '@/lib/motion';
import type { PlaceOption, TodayPayload, Verdict } from '@/lib/types';

function verdictBarColor(verdict: Verdict): string {
  if (verdict === 'safe') return 'var(--safe)';
  if (verdict === 'blocked') return 'var(--blocked)';
  return 'var(--accent)';
}

export default function TodayPage() {
  const debugState = useDebugState();
  const [place, setPlace] = useState<PlaceOption>(() => getActivePlace());
  const [payload, setPayload] = useState<TodayPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [staleNote, setStaleNote] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);

  const load = useCallback(async (targetPlace: PlaceOption) => {
    setLoading(true);
    setErrorMsg(null);
    setStaleNote(null);
    try {
      const res = await fetchToday(targetPlace);
      setPayload(res.data);
      if (res.meta.staleFromBrowserCache && res.meta.cachedAt) {
        setStaleNote(`Cached data from ${formatHHmm(res.meta.cachedAt)}. Network unavailable.`);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Weather and rail feeds did not answer.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(place);
  }, [load, place]);

  function handleSelectPlace(next: PlaceOption) {
    setHomePlace(next);
    setPlace(next);
    setPickerOpen(false);
  }

  function handleUseCurrentLocation() {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((pos) => {
      const next: PlaceOption = {
        lat: Number(pos.coords.latitude.toFixed(4)),
        lng: Number(pos.coords.longitude.toFixed(4)),
        label: 'Current location',
      };
      handleSelectPlace(next);
    });
  }

  const effectiveError = debugState === 'error';
  const effectiveLoading = debugState === 'loading' || (loading && !payload);
  const effectiveEmpty = debugState === 'empty' || (!loading && payload && payload.watches.length === 0);
  const effectiveStale = debugState === 'stale' || Boolean(staleNote) || Boolean(payload?.visibility.stale);
  const effectivePartial = debugState === 'partial';

  return (
    <div className="flex min-h-screen flex-col pb-8">
      <AppBar
        title={payload?.place.label ?? place.label}
        onTitleClick={() => setPickerOpen((v) => !v)}
        showChevron
        rightHref="/settings"
        rightIcon="settings"
        rightLabel="Settings"
        demoMode={payload?.demoMode}
      />

      {pickerOpen ? (
        <div className="border-b border-[var(--line)] bg-[var(--surface)] p-4">
          <div className="flex flex-col gap-3">
            <SearchExpandField
              label="Place"
              placeholder="Search Patna, Gandhi Maidan, DDU"
              valueText={place.label}
              onSearch={async (q) => (await fetchPlaces(q)).data.places}
              onSelect={handleSelectPlace}
              getKey={(item) => `${item.lat},${item.lng}-${item.label}`}
              renderRow={(item) => ({ title: item.label, subtitle: item.subtitle })}
            />
            <button
              type="button"
              onClick={handleUseCurrentLocation}
              className="flex min-h-[44px] items-center gap-2 rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)] px-3 type-small font-semibold text-[var(--ink)]"
            >
              <span className="material-symbols-rounded" aria-hidden="true">
                my_location
              </span>
              Use my current location
            </button>
          </div>
        </div>
      ) : null}

      <main className="flex flex-1 flex-col gap-6 px-4 pt-6">
        {effectiveError ? (
          <StateBlock
            variant="error"
            title="Could not load today's fog feeds"
            body={errorMsg || 'Open-Meteo and RailRadar did not respond. Retry to fetch again.'}
            action={{ label: 'Retry', onClick: () => load(place) }}
          />
        ) : null}

        {effectiveStale ? (
          <StateBlock
            variant="stale"
            title="Showing last known reading"
            body={staleNote || 'Visibility reading is older than 90 minutes.'}
            action={{ label: 'Refresh', onClick: () => load(place) }}
          />
        ) : null}

        {effectivePartial ? (
          <StateBlock
            variant="partial"
            title="Rail data paused, quota"
            body="Weather and air readings are current; live rail polling is paused."
          />
        ) : null}

        {!effectiveError ? (
          <SkeletonHandoff
            loading={effectiveLoading}
            minHeight={136}
            skeleton={
              <div className="flex flex-col gap-3">
                <div className="flex items-end justify-between">
                  <Skeleton height={46} width={96} />
                  <Skeleton height={36} width={88} />
                </div>
                <Skeleton height={24} width="90%" />
                <Skeleton height={24} width="60%" />
              </div>
            }
          >
            {payload ? (
              <section className="flex flex-col gap-4">
                <FogDial
                  score={payload.score}
                  band={payload.scoreBand}
                  visibilityMeters={payload.visibility.value}
                  visibilityStale={effectiveStale}
                />
                <h2 className="type-h2 line-clamp-2">{payload.briefing}</h2>
                <div className="flex flex-wrap items-center justify-between gap-2 type-small">
                  <span>
                    Sunrise {formatHHmm(payload.sunrise)} | Sunset {formatHHmm(payload.sunset)}
                  </span>
                  <Link href="/curve" className="font-semibold text-[var(--accent)]">
                    48h curve
                  </Link>
                </div>
              </section>
            ) : null}
          </SkeletonHandoff>
        ) : null}

        <Rule />

        {effectiveEmpty ? (
          <section className="flex flex-col gap-4">
            <StateBlock
              variant="empty"
              title="Three questions Foggy can answer before you leave the house."
              body="Pick one below to run a check with live or recorded data."
            />
            <div className="grid grid-cols-1 gap-3">
              <Link
                href="/watch/connection/new"
                className="flex min-h-[64px] flex-col justify-center rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)] px-4 py-3"
              >
                <span className="type-h3">Connection</span>
                <span className="type-small">12309 to 12393 at DDU, 12 min walk</span>
              </Link>
              <Link
                href="/watch/departure/new"
                className="flex min-h-[64px] flex-col justify-center rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)] px-4 py-3"
              >
                <span className="type-h3">Departure</span>
                <span className="type-small">Paper 2 at 09:00 at Gandhi Maidan</span>
              </Link>
              <Link
                href="/air/window"
                className="flex min-h-[64px] flex-col justify-center rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)] px-4 py-3"
              >
                <span className="type-h3">Air window</span>
                <span className="type-small">90 minutes of fielding near Danapur</span>
              </Link>
            </div>
          </section>
        ) : payload && !effectiveError ? (
          <section className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="type-label">Today&apos;s watches</span>
              <ProgressButton
                label="Refresh"
                outcomeLabel="Updated"
                variant="secondary"
                className="min-h-[44px] px-3 py-1 type-small"
                onAction={async () => {
                  await load(place);
                  return true;
                }}
              />
            </div>

            <div className="divide-y divide-[var(--line)] border-y border-[var(--line)] bg-[var(--surface)]">
              {payload.watches.slice(0, 3).map((w) => (
                <Link
                  key={w.id}
                  href={w.routePath}
                  className="flex min-h-[64px] items-center justify-between gap-3 pr-4 active:bg-[var(--skel)]"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className="h-[64px] w-[4px] shrink-0"
                      style={{ backgroundColor: verdictBarColor(w.verdict) }}
                      aria-hidden="true"
                    />
                    <div className="flex min-w-0 flex-col">
                      <span className="type-h3 truncate">{w.title}</span>
                      <span className="type-small truncate">{w.subtitle}</span>
                    </div>
                  </div>
                  <span
                    className="type-data shrink-0"
                    style={{
                      color:
                        w.verdict === 'safe'
                          ? 'var(--safe)'
                          : w.verdict === 'blocked'
                            ? 'var(--blocked)'
                            : 'var(--accent)',
                    }}
                  >
                    {w.verdictLabel}
                  </span>
                </Link>
              ))}
            </div>

            {payload.nextRisk ? (
              <p className="type-small text-[var(--ink)]">{payload.nextRisk}</p>
            ) : null}
          </section>
        ) : null}

        <section className="grid grid-cols-3 gap-2 pt-2">
          <Link
            href="/watch/connection/new"
            className="flex min-h-[48px] items-center justify-center rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)] px-2 text-center type-body font-semibold text-[var(--ink)] active:bg-[var(--skel)]"
          >
            Connection
          </Link>
          <Link
            href="/watch/departure/new"
            className="flex min-h-[48px] items-center justify-center rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)] px-2 text-center type-body font-semibold text-[var(--ink)] active:bg-[var(--skel)]"
          >
            Departure
          </Link>
          <Link
            href="/air"
            className="flex min-h-[48px] items-center justify-center rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)] px-2 text-center type-body font-semibold text-[var(--ink)] active:bg-[var(--skel)]"
          >
            Air window
          </Link>
        </section>

        {payload ? (
          <footer className="flex flex-wrap items-center justify-between gap-2 pt-2 type-small">
            <div className="flex flex-wrap items-center gap-2">
              <Link href="/sources" className="underline decoration-[var(--line)]">
                Weather {payload.freshness.weather ?? '--'}
              </Link>
              <span>|</span>
              <Link href="/sources" className="underline decoration-[var(--line)]">
                Air {payload.freshness.air ?? '--'}
              </Link>
              <span>|</span>
              <Link href="/sources" className="underline decoration-[var(--line)]">
                Rail {payload.freshness.rail ?? '--'}
              </Link>
            </div>
            <Link href="/watch/new" className="font-semibold text-[var(--accent)]">
              All watches
            </Link>
          </footer>
        ) : null}
      </main>
    </div>
  );
}
