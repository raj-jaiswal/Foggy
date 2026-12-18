'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Skeleton } from '@/components/Skeleton';
import { FrostCard } from '@/components/winter/FrostCard';
import { PixelLantern } from '@/components/winter/PixelDoodles';
import { btnSecondaryClass } from '@/components/winter/PlayfulControls';
import { pageContainerClass, WinterHeroShell } from '@/components/winter/WinterHeroShell';
import {
  fetchAirWindow,
  fetchConnectionPreview,
  fetchDeparturePreview,
  fetchFogCurve,
} from '@/lib/api';
import { DEPARTURE_SAMPLE_INPUT } from '@/lib/demoInputs';
import { PLACE_OPTIONS } from '@/lib/fixtures';
import { formatIstDateTime } from '@/lib/forecastText';

type Source = { name: string; mode?: string; source?: string; fetched?: string | null };

/** Show provenance without substituting a simulation clock for the last fetch. */
export default function SourcesPage() {
  const [rows, setRows] = useState<Source[] | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const label = new URLSearchParams(window.location.search).get('place');
    const place = PLACE_OPTIONS.find((p) => p.label === label) ?? PLACE_OPTIONS[0];
    Promise.all([
      fetchFogCurve(place.lat, place.lng, signal),
      fetchAirWindow(place.lat, place.lng, undefined, signal),
      fetchConnectionPreview(undefined, signal),
      fetchDeparturePreview(DEPARTURE_SAMPLE_INPUT, signal),
    ]).then(([weather, air, rail, route]) => {
      if (signal.aborted) return;
      setRows([
        {
          name: 'Open-Meteo weather',
          ...(weather.ok && {
            mode: weather.dataMode,
            source: weather.reading?.source,
            fetched: weather.reading?.fetchedAt,
          }),
        },
        {
          name: 'Open-Meteo Air Quality',
          ...(air.ok && {
            mode: air.dataMode,
            source: air.source,
            fetched: air.fetchedAt,
          }),
        },
        {
          name: 'Rail connection',
          ...(rail.ok && { mode: rail.dataMode, source: rail.source }),
        },
        {
          name: 'Departure route',
          ...(route.ok && { mode: route.dataMode, source: route.routeSource }),
        },
      ]);
    });
    return () => controller.abort();
  }, []);

  return (
    <main className="w-full">
      <WinterHeroShell variant="compact" className="space-y-4">
        <Link href="/" className={btnSecondaryClass}>
          <span className="foggy-icon" aria-hidden="true">arrow_back</span>
          <span>Back to Today</span>
        </Link>
        <div className="flex items-start justify-between gap-6">
          <div className="space-y-1.5">
            <h1 className="type-h1">Where Foggy gets its data</h1>
            <p className="type-body max-w-2xl text-ink/85">
              Weather and air numbers come from forecast models; demo mode uses recorded or synthetic examples.
            </p>
          </div>
          <PixelLantern className="hidden h-12 w-12 shrink-0 sm:block" />
        </div>
      </WinterHeroShell>

      <div className={`${pageContainerClass} py-10`}>
        {!rows ? (
          <Skeleton />
        ) : (
          <ul className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {rows.map((row) => (
              <li key={row.name}>
                <FrostCard className="space-y-2.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h2 className="type-h3">{row.name}</h2>
                    <span className="type-small font-medium text-accent">
                      {row.mode === 'live' ? 'Live' : row.mode === 'fixtures' ? 'Demo fixture' : 'Unavailable'}
                    </span>
                  </div>
                  <p className="type-small text-text">Provider: {row.source ?? 'Unavailable'}</p>
                  <p className="type-small text-muted">Last updated: {formatIstDateTime(row.fetched ?? null)}</p>
                </FrostCard>
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}
