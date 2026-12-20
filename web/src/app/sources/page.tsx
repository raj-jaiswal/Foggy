'use client';

import { Icon } from '@/components/Icon';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Skeleton } from '@/components/Skeleton';
import { FrostCard } from '@/components/winter/FrostCard';
import { PixelLantern } from '@/components/winter/PixelDoodles';
import { btnSecondaryClass } from '@/components/winter/PlayfulControls';
import { pageContainerClass, WinterHeroShell } from '@/components/winter/WinterHeroShell';
import { parsePlace } from '@/lib/place';
import { fetchAirWindow, fetchDeparturePreview, fetchFogCurve, fetchHealth } from '@/lib/api';
import { DEPARTURE_SAMPLE_INPUT } from '@/lib/demoInputs';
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
      departure,
    ]).then(([weather, air, route]) => {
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
          source: 'RailRadar',
          note: 'Checked live on the connection screen for the train pair you enter.',
        },
        {
          name: 'Departure route',
          source: 'manual entry, Mappls or OSRM driving estimate',
          ...(route && {
            badge: route.source === 'manual' ? 'Manual sample' : 'Demo fixture',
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
        <FrostCard className="mt-5 space-y-2">
          <h2 className="type-h3">Data credits</h2>
          <ul className="type-small space-y-2 text-muted">
            <li>
              <a className="underline" href="https://open-meteo.com/">Open-Meteo</a> supplies weather and air quality forecasts
              under <a className="underline" href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>.
              Foggy uses them to calculate fog and air windows.
            </li>
            <li><a className="underline" href="https://openaq.org/">OpenAQ</a> and its reporting partners supply station readings and hourly pollutant data.</li>
            <li><a className="underline" href="https://railradar.in/">RailRadar</a> supplies train delays, platform reports and arrival and departure estimates.</li>
            <li><a className="underline" href="https://www.data.gov.in/">data.gov.in</a> publishes CPCB station readings.</li>
          </ul>
        </FrostCard>
      </div>
    </main>
  );
}
