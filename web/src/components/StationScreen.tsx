'use client';

import { Icon } from '@/components/Icon';
import type { ApiResult, StationData, StationSnapshot, OpenAQStation } from '@foggy/types';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { StateBlock } from '@/components/StateBlock';
import { FrostCard, SnowHoverCard } from '@/components/winter/FrostCard';
import { PixelAirBreeze } from '@/components/winter/PixelDoodles';
import { btnSecondaryClass } from '@/components/winter/PlayfulControls';
import { pageContainerClass, WinterHeroShell } from '@/components/winter/WinterHeroShell';
import { fetchStations } from '@/lib/api';
import { stationPlace } from '@/lib/fixtures';
import { formatIstDateTime } from '@/lib/forecastText';

function distanceLabel(meters: number) {
  return meters >= 1000 ? `${(meters / 1000).toFixed(1)} km` : `${Math.round(meters)} m`;
}

function ageMs(station: OpenAQStation | StationSnapshot, now: number) {
  return now - Date.parse('pm25' in station ? station.pm25.time : station.updatedAt);
}

function isStale(station: OpenAQStation | StationSnapshot, now: number) {
  return ageMs(station, now) > 3 * 60 * 60 * 1000;
}

const directory = (query: string) => ({
  href: `/air/?${query}`,
  label: 'All air stations',
});

function StationList({
  stations,
  live,
  city,
}: {
  city: string;
  live: boolean;
  stations: StationSnapshot[];
}) {
  if (!stations.length) {
    return (
      <StateBlock
        variant="empty"
        title="No stations available."
        body={live ? 'CPCB has no station for this city yet.' : 'There are no station readings available for this city.'}
        action={{ href: `/air/window/?${city}`, label: 'Open Air Window' }}
      />
    );
  }
  return (
    <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
      {stations.map((s) => (
        <li key={s.id} className={s.stale ? 'grayscale opacity-65' : ''}>
          <SnowHoverCard
            href={`/air/station/?id=${encodeURIComponent(s.id)}&${city}`}
          >
            <div className="grid grid-cols-[1fr_auto_auto] items-center gap-4">
              <div>
                <h2 className="type-h3">{s.name}</h2>
                <p className="type-small text-muted">
                  {live ? 'CPCB' : 'Synthetic'} &middot; {s.age}
                  {s.stale && <strong> &middot; Stale</strong>}
                </p>
              </div>
              <div className="text-right">
                <p className="type-h2 tabular-nums">{s.aqi}</p>
                <p className="type-small text-muted">{s.band}</p>
              </div>
              <Icon name="forward" className="text-accent transition-transform group-hover:translate-x-1" />
            </div>
          </SnowHoverCard>
        </li>
      ))}
    </ul>
  );
}

function StationDetail({
  station,
  live,
  city,
}: {
  city: string;
  live: boolean;
  station?: StationSnapshot;
}) {
  if (!station) {
    return (
      <StateBlock
        variant="error"
        title="Station not found."
        body="Choose a station from the list."
        action={directory(city)}
      />
    );
  }
  return (
    <div className="space-y-6">
      <FrostCard className="space-y-2">
        <h2 className="type-h2">{station.name}</h2>
        <p className="type-data-display">{station.aqi}</p>
        <p className="type-h3">
          {station.aqi === null ? station.band : `${station.band} · ${station.scale} AQI`}
        </p>
        <p className="type-small text-muted">
          Last update {formatIstDateTime(station.updatedAt)}
          {live && !station.stale && ` (${station.age})`}
        </p>
        {station.stale && <p className="type-small font-medium text-ember-ink">Stale &middot; {station.age}</p>}
      </FrostCard>
      {station.pollutants.length ? (
        <FrostCard className="space-y-4">
          {station.dominant && <p className="type-h3">Dominant pollutant &middot; {station.dominant}</p>}
          <table className="w-full text-left">
            <caption className="type-label pb-3 text-left">
              {live ? 'CPCB reported readings' : 'Synthetic CPCB sub-indices'}
            </caption>
            <thead>
              <tr className="type-small text-muted">
                <th scope="col">Pollutant</th>
                {live && <th scope="col" className="text-right">Min</th>}
                <th scope="col" className="text-right">{live ? 'Average' : 'Sub-index'}</th>
                {live && <th scope="col" className="text-right">Max</th>}
              </tr>
            </thead>
            <tbody className="type-data">
              {station.pollutants.map((p) => (
                <tr key={p.name} className="border-t border-line">
                  <th scope="row" className="py-3 font-medium">{p.name}</th>
                  {live && <td className="text-right">{p.min}</td>}
                  <td className="text-right">{p.value}</td>
                  {live && <td className="text-right">{p.max}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </FrostCard>
      ) : (
        <StateBlock
          variant="empty"
          title="No pollutant data."
          body="This station didn't include a pollutant breakdown."
        />
      )}
    </div>
  );
}

function OpenAQReadings({ stations, detail, query, now }: {
  now: number;
  stations: OpenAQStation[];
  detail: boolean;
  query: string;
}) {
  return (
    <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
      {stations.map((station) => {
        const { pm25, provider, owner } = station;
        const stale = isStale(station, now);
        const content = (
          <div className="space-y-2">
            <h2 className="type-h3">{station.name}</h2>
            {stale && <strong className="type-small text-ember-ink">Stale reading</strong>}
            <p className="type-small text-muted">OpenAQ, reported by {provider}, {owner}</p>
            <p className="type-data">PM2.5 {pm25.value} {pm25.unit}</p>
            <p className="type-small text-muted">
              Measured {formatIstDateTime(pm25.time)} &middot; {Math.max(0, Math.floor(ageMs(station, now) / 60000))} min ago
              {' '}&middot; {distanceLabel(station.distanceMeters)} away
            </p>
          </div>
        );
        return (
          <li key={station.id}>
            {detail ? <FrostCard>{content}</FrostCard> : (
              <SnowHoverCard href={`/air/station/?id=${encodeURIComponent(station.id)}&${query}`}>
                {content}
              </SnowHoverCard>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function StationScreen({ detail = false }: { detail?: boolean }) {
  const params = useSearchParams();
  const { cpcbCity: city, label } = stationPlace(params.get('city') || params.get('place'));
  const lat = params.get('lat');
  const lng = params.get('lng');
  const query = new URLSearchParams(lat && lng ? { city, lat, lng } : { city }).toString();
  const context = new URLSearchParams(query);
  context.set('place', label);
  const airWindow = { href: `/air/window/?${context}`, label: 'Open Air Window' };
  const id = detail ? params.get('id') ?? '' : undefined;
  const [loaded, setLoaded] = useState<{ key: string; data: ApiResult<StationData>; now: number }>();
  const key = JSON.stringify([query, id]);
  const result = loaded?.key === key ? loaded.data : null;
  useEffect(() => {
    const controller = new AbortController();
    setLoaded(undefined);
    fetchStations(city, id, controller.signal, lat, lng).then((data) => {
      if (!controller.signal.aborted) setLoaded({ key, data, now: Date.now() });
    });
    return () => controller.abort();
  }, [city, id, lat, lng, key]);

  const now = loaded?.now ?? 0;
  const recent = (s: OpenAQStation | StationSnapshot) => ageMs(s, now) <= 7 * 24 * 60 * 60 * 1000;
  const visible = result?.ok ? result.stations.filter(recent) : [];
  const older = detail ? 0 : visible.filter(s => isStale(s, now)).length;
  const readings = (stale: boolean) => {
    if (!result?.ok) return null;
    const include = (s: OpenAQStation | StationSnapshot) => recent(s) && (detail || isStale(s, now) === stale);
    if (result.source === 'openaq') {
      return <OpenAQReadings stations={result.stations.filter(include)} detail={detail} query={query} now={now} />;
    }
    const stations = result.stations.filter(include).map(s => ({ ...s, stale: isStale(s, now) }));
    return detail
      ? <StationDetail city={query} live={result.source === 'CPCB'} station={stations[0]} />
      : <StationList city={query} live={result.source === 'CPCB'} stations={stations} />;
  };

  return (
    <main className="w-full">
      <WinterHeroShell variant="compact" className="space-y-4">
        <Link href={detail ? directory(query).href : `/?${context}`} className={btnSecondaryClass}>
          <Icon name="back" />
          <span>{detail ? directory(query).label : 'Back to Today'}</span>
        </Link>
        <div className="flex items-center justify-between gap-6">
          <div className="space-y-1">
            {result && <h1 className="type-h1">{detail ? 'Station details' : `Air stations in ${label}`}</h1>}
            {result?.ok && result.source !== 'unavailable' ? (
              <p className="type-small text-ink/80">
                {result.source === 'openaq'
                  ? 'Nearby PM2.5 readings via OpenAQ'
                  : result.source === 'CPCB'
                  ? `CPCB stations in ${label} via data.gov.in`
                  : 'Sample stations and readings · CPCB scale'}
              </p>
            ) : null}
          </div>
          <PixelAirBreeze className="hidden h-12 w-14 shrink-0 sm:block" />
        </div>
      </WinterHeroShell>

      <div className={`${pageContainerClass} py-10`}>
        {!result ? (
          <section aria-busy="true" aria-label="Air stations" className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {[0, 1, 2, 3].map(row => (
              <div key={row} className="h-24 rounded-[var(--radius-card)] bg-skel" />
            ))}
          </section>
        ) : !result.ok ? (
          <StateBlock variant="error" title="Could not load stations." body={result.error.message} action={airWindow} />
        ) : result.source === 'unavailable' ? (
          <StateBlock
            variant="empty"
            title={result.message ?? `Station-level data is unavailable for ${city}.`}
            body="Air Window uses a model forecast instead."
            action={airWindow}
          />
        ) : (
          <div className="space-y-6">
            {result.source === 'CPCB' && (
              <p className="type-small max-w-3xl text-muted">
                The CPCB index requires documented units and 24-hour averages for most pollutants
                (8 hours for CO and ozone). This feed doesn&apos;t confirm units or averaging periods,
                so Foggy shows reported values without claiming an AQI.
              </p>
            )}
            {!visible.length ? (
              <StateBlock variant="empty" title="No readings in the past seven days." body="Check another station or city." action={detail ? directory(query) : airWindow} />
            ) : older > 0 && older === visible.length ? (
              <p className="type-body">Only stale readings are available for {label}. No recent station data.</p>
            ) : readings(false)}
            {older > 0 && (
              <details className="space-y-4">
                <summary className="type-small cursor-pointer text-muted">Stale readings ({older})</summary>
                {readings(true)}
              </details>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
