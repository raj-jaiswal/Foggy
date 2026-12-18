'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Skeleton } from '@/components/Skeleton';
import { fetchAirWindow, fetchConnectionPreview, fetchDeparturePreview, fetchFogCurve } from '@/lib/api';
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
    const place = PLACE_OPTIONS.find(p => p.label === label) ?? PLACE_OPTIONS[0];
    Promise.all([
      fetchFogCurve(place.lat, place.lng, signal),
      fetchAirWindow(place.lat, place.lng, undefined, signal),
      fetchConnectionPreview(undefined, signal),
      fetchDeparturePreview(DEPARTURE_SAMPLE_INPUT, signal),
    ]).then(([weather, air, rail, route]) => {
      if (signal.aborted) return;
      setRows([
        { name: 'Open-Meteo weather', ...(weather.ok && {
          mode: weather.dataMode, source: weather.reading?.source, fetched: weather.reading?.fetchedAt,
        }) },
        { name: 'Open-Meteo Air Quality', ...(air.ok && {
          mode: air.dataMode, source: air.source, fetched: air.fetchedAt,
        }) },
        { name: 'Rail connection', ...(rail.ok && { mode: rail.dataMode, source: rail.source }) },
        { name: 'Departure route', ...(route.ok && { mode: route.dataMode, source: route.routeSource }) },
      ]);
    });
    return () => controller.abort();
  }, []);

  return (
    <main className="space-y-6 py-4">
      <Link href="/" className="type-small inline-flex min-h-11 items-center underline underline-offset-4">Back to Today</Link>
      <h1 className="type-h1">Sources and provenance</h1>
      <p className="type-body">Weather and air values are model forecasts. A fixture is a recorded or synthetic example.</p>
      {!rows ? <Skeleton /> : (
        <ul className="divide-y divide-line border-y border-line">
          {rows.map(row => (
            <li key={row.name} className="space-y-2 py-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="type-h3">{row.name}</h2>
                <span className="type-label rounded-full bg-frost-tint px-3 py-1">{row.mode ?? 'unavailable'}</span>
              </div>
              <p className="type-small">Source: {row.source ?? 'unavailable'}</p>
              <p className="type-data-small">Last fetch: {formatIstDateTime(row.fetched ?? null)}</p>
              <p className="type-small text-muted">Calls: not tracked yet</p>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
