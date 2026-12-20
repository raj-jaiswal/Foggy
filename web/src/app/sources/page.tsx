'use client';

import { Icon } from '@/components/Icon';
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
  fetchHealth,
} from '@/lib/api';
import { DEPARTURE_SAMPLE_INPUT } from '@/lib/demoInputs';
import { parsePlace } from '@/lib/place';
import { formatIstDateTime } from '@/lib/forecastText';

type Source = {
  name: string;
  badge?: string;
  source?: string;
  fetched?: string | null;
  timeLabel?: string;
  note?: string;
};

/** Show provenance without substituting a simulation clock for the last fetch. */
export default function SourcesPage() {
  const [rows, setRows] = useState<Source[] | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const place = parsePlace(window.location.search);
    const departure = fetchHealth(signal).then(async health => {
      if (!health.ok || signal.aborted) return null;
      const input = health.dataMode === 'live'
        ? { ...DEPARTURE_SAMPLE_INPUT, routeSource: 'manual' as const, fogExtraMinutes: 0 }
        : DEPARTURE_SAMPLE_INPUT;
      const preview = await fetchDeparturePreview(input, signal);
      return preview.ok ? { source: preview.routeSource, received: new Date().toISOString() } : null;
    });
    Promise.all([
      fetchFogCurve(place.lat, place.lng, signal),
      fetchAirWindow(place.lat, place.lng, undefined, signal),
      fetchConnectionPreview(undefined, signal),
      departure,
    ]).then(([weather, air, rail, route]) => {
      if (signal.aborted) return;
      setRows([
        {
          name: weather.ok && weather.reading.assumed ? 'Simulated visibility' : 'Open-Meteo weather',
          ...(weather.ok && {
            badge: weather.reading.assumed ? 'Synthetic fog demo' : weather.dataMode === 'live' ? 'Live' : 'Demo fixture',
            source: weather.reading?.source,
            fetched: weather.reading?.fetchedAt,
          }),
        },
        {
          name: 'Open-Meteo Air Quality',
          ...(air.ok && {
            badge: !air.fetchedAt ? 'No forecast' : air.dataMode === 'live' ? 'Live' : 'Demo fixture',
            source: air.source,
            fetched: air.fetchedAt,
          }),
        },
        {
          name: 'Rail connection',
          ...(rail.ok && (rail.source === 'unavailable' || rail.verdict === 'cannot confirm'
            ? { badge: 'Idle', note: 'Enter a train pair and interchange to check a connection.' }
            : { badge: 'Demo fixture', source: rail.source, fetched: rail.asOf, timeLabel: 'Example time' })),
        },
        {
          name: 'Departure route',
          ...(route && {
            badge: route.source === 'manual' ? 'Manual' : 'Demo fixture',
            source: route.source === 'manual' ? 'Manual route estimate' : route.source,
            fetched: route.received,
            timeLabel: 'Preview received',
          }),
        },
      ]);
    });
    return () => controller.abort();
  }, []);

  return (
    <main className="w-full">
      <WinterHeroShell variant="compact" className="space-y-4">
        <Link href="/" className={btnSecondaryClass}>
          <Icon name="back" />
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
                    {row.badge && <span className="type-small font-medium text-accent">{row.badge}</span>}
                  </div>
                  {row.source && row.source !== 'unavailable' && (
                    <p className="type-small text-text">Provider: {row.source}</p>
                  )}
                  <p className="type-small text-muted">
                    {row.fetched
                      ? `${row.timeLabel ?? 'Last updated'}: ${formatIstDateTime(row.fetched)}`
                      : row.note ?? (row.source ? 'No update time was reported.' : 'Could not load this source. Try again later.')}
                  </p>
                </FrostCard>
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}
