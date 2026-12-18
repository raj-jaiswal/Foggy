'use client';

import type { ApiResult, StationData, StationSnapshot } from '@foggy/types';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { StateBlock } from '@/components/StateBlock';
import { fetchStations } from '@/lib/api';
import { formatIstDateTime } from '@/lib/forecastText';

const airWindow = { href: '/air/window/', label: 'Open Air Window' };
const directory = { href: '/air/', label: 'All air stations' };

function StationList({ stations }: { stations: StationSnapshot[] }) {
  if (!stations.length) return <StateBlock variant="empty" title="No stations available."
    body="There are no station readings in this fixture." action={airWindow} />;
  return (
    <ul className="divide-y divide-line border-y border-line">
      {stations.map(s => (
        <li key={s.id} className={s.stale ? 'grayscale opacity-65' : ''}>
          <Link href={`/air/station/?id=${encodeURIComponent(s.id)}`}
            className="grid grid-cols-[1fr_auto_auto] items-center gap-3 py-4 focus-visible:outline-accent">
            <div>
              <h2 className="type-h3">{s.name}</h2>
              <p className="type-small text-muted">Synthetic &middot; {s.age}{s.stale && <strong> &middot; Stale</strong>}</p>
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

function StationDetail({ station }: { station?: StationSnapshot }) {
  if (!station) return <StateBlock variant="error" title="Station not found."
    body="Choose a station from the list." action={directory} />;
  return (
    <>
      <section className="space-y-2 border-b border-line pb-5">
        <h2 className="type-h2">{station.name}</h2>
        <p className="type-data-display">{station.aqi}</p>
        <p className="type-h3">{station.band} &middot; {station.scale} AQI</p>
        <p className="type-small">Last update {formatIstDateTime(station.updatedAt)}</p>
        {station.stale && <p className="type-label text-muted">Stale &middot; {station.age}</p>}
      </section>
      {station.pollutants.length ? (
        <>
          <p className="type-h3">Dominant pollutant &middot; {station.dominant}</p>
          <table className="w-full text-left">
            <caption className="type-label pb-3 text-left">Synthetic CPCB sub-indices</caption>
            <thead><tr className="type-small"><th scope="col">Pollutant</th><th scope="col" className="text-right">Sub-index</th></tr></thead>
            <tbody className="type-data">
              {station.pollutants.map(p => (
                <tr key={p.name} className="border-t border-line">
                  <th scope="row" className="py-3 font-medium">{p.name}</th>
                  <td className="text-right">{p.value}</td>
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
  const id = detail ? params.get('id') ?? '' : undefined;
  const [result, setResult] = useState<ApiResult<StationData> | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    setResult(null);
    fetchStations(id, controller.signal).then(data => {
      if (!controller.signal.aborted) setResult(data);
    });
    return () => controller.abort();
  }, [id]);

  return (
    <main className="mx-auto max-w-xl space-y-5 pb-8">
      <Link href={detail ? directory.href : '/'} className="type-small inline-flex min-h-12 items-center underline underline-offset-4">
        {detail ? directory.label : 'Back to Today'}
      </Link>
      <h1 className="type-h1">{detail ? 'Station detail' : 'Air stations'}</h1>
      {!result ? <StateBlock variant="loading" title="Loading stations..." body="Checking station data." />
        : !result.ok ? <StateBlock variant="error" title="Could not load stations." body={result.error.message} action={airWindow} />
        : result.dataMode === 'live' || result.source === 'unavailable' ? (
          <StateBlock variant="empty" title="Station-level data is unavailable."
            body="Air Window uses a model forecast." action={airWindow} />
        ) : (
          <>
            <p className="type-label text-accent">Synthetic stations and readings &middot; CPCB scale</p>
            {detail ? <StationDetail station={result.stations[0]} /> : <StationList stations={result.stations} />}
          </>
        )}
    </main>
  );
}
