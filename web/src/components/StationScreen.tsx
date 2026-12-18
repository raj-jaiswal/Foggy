'use client';

import type { ApiResult, StationData, StationSnapshot } from '@foggy/types';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { StateBlock } from '@/components/StateBlock';
import { stationPlace } from '@/lib/fixtures';
import { fetchStations } from '@/lib/api';
import { formatIstDateTime } from '@/lib/forecastText';

const airWindow = { href: '/air/window/', label: 'Open Air Window' };
const directory = (city:string) => ({ href: `/air/?city=${encodeURIComponent(city)}`, label: 'All air stations' });

function StationList({ stations, live, city }: { city:string; live:boolean; stations: StationSnapshot[] }) {
  if (!stations.length) return <StateBlock variant="empty" title="No stations available."
    body="There are no station readings in this fixture." action={airWindow} />;
  return (
    <ul className="divide-y divide-line border-y border-line">
      {stations.map(s => (
        <li key={s.id} className={s.stale ? 'grayscale opacity-65' : ''}>
          <Link href={`/air/station/?id=${encodeURIComponent(s.id)}&city=${encodeURIComponent(city)}`}
            className="grid grid-cols-[1fr_auto_auto] items-center gap-3 py-4 focus-visible:outline-accent">
            <div>
              <h2 className="type-h3">{s.name}</h2>
              <p className="type-small text-muted">{live ? 'CPCB' : 'Synthetic'} &middot; {s.age}{s.stale && <strong> &middot; Stale</strong>}</p>
            </div>
            <div className="text-right">
              <p className="type-h2 tabular-nums">{s.aqi}</p>
              <p className="type-small">{s.band}</p>
            </div>
            <span aria-hidden="true" className="text-xl text-accent">&rarr;</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function StationDetail({ station, live, city }: { city:string; live:boolean; station?: StationSnapshot }) {
  if (!station) return <StateBlock variant="error" title="Station not found."
    body="Choose a station from the list." action={directory(city)} />;
  return (
    <>
      <section className="space-y-2 border-b border-line pb-5">
        <h2 className="type-h2">{station.name}</h2>
        <p className="type-data-display">{station.aqi}</p>
        <p className="type-h3">{station.aqi === null ? station.band : `${station.band} \u00b7 ${station.scale} AQI`}</p>
        <p className="type-small">Last update {formatIstDateTime(station.updatedAt)}{live && !station.stale && ` (${station.age})`}</p>
        {station.stale && <p className="type-label text-muted">Stale &middot; {station.age}</p>}
      </section>
      {station.pollutants.length ? (
        <>
          {station.dominant && <p className="type-h3">Dominant pollutant &middot; {station.dominant}</p>}
          <table className="w-full text-left">
            <caption className="type-label pb-3 text-left">{live ? 'CPCB reported readings' : 'Synthetic CPCB sub-indices'}</caption>
            <thead><tr className="type-small"><th scope="col">Pollutant</th>{live && <th scope="col" className="text-right">Min</th>}<th scope="col" className="text-right">{live ? 'Average' : 'Sub-index'}</th>{live && <th scope="col" className="text-right">Max</th>}</tr></thead>
            <tbody className="type-data">
              {station.pollutants.map(p => (
                <tr key={p.name} className="border-t border-line">
                  <th scope="row" className="py-3 font-medium">{p.name}</th>
                   {live && <td className="text-right">{p.min}</td>}
                  <td className="text-right">{p.value}</td>
                  {live && <td className="text-right">{p.max}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : <StateBlock variant="empty" title="No pollutant data." body="This fixture has no pollutant breakdown." />}
    </>
  );
}

export function StationScreen({ detail = false }: { detail?: boolean }) {
  const params = useSearchParams();
  const { cpcbCity: city, label } = stationPlace(params.get('city') || params.get('place'));
  const id = detail ? params.get('id') ?? '' : undefined;
  const [result, setResult] = useState<ApiResult<StationData> | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    setResult(null);
    fetchStations(city, id, controller.signal).then(data => {
      if (!controller.signal.aborted) setResult(data);
    });
    return () => controller.abort();
  }, [city, id]);

  return (
    <main className="mx-auto max-w-xl space-y-5 pb-8">
      <Link href={detail ? directory(city).href : '/'} className="type-small inline-flex min-h-12 items-center underline underline-offset-4">
        {detail ? directory(city).label : 'Back to Today'}
      </Link>
      <h1 className="type-h1">{detail ? 'Station detail' : 'Air stations'}</h1>
      {!result ? <StateBlock variant="loading" title="Loading stations..." body="Checking station data." />
        : !result.ok ? <StateBlock variant="error" title="Could not load stations." body={result.error.message} action={airWindow} />
        : result.source === 'unavailable' ? (
          <StateBlock variant="empty" title={result.message ?? `Station-level data is unavailable for ${city}.`}
            body="Air Window uses a model forecast." action={airWindow} />
        ) : (
          <>
            <p className="type-label text-accent">{result.source === 'CPCB' ? `Live CPCB stations in ${label} via data.gov.in` : <>Synthetic stations and readings &middot; CPCB scale</>}</p>
             {result.source === 'CPCB' && <p className="type-small">The CPCB index requires documented units and 24-hour averages for most pollutants (8 hours for CO and ozone). This feed does not confirm units or averaging periods, so Foggy shows reported values without claiming an AQI.</p>}
            {detail ? <StationDetail city={city} live={result.source === 'CPCB'} station={result.stations[0]} /> : <StationList city={city} live={result.source === 'CPCB'} stations={result.stations} />}
          </>
        )}
    </main>
  );
}
