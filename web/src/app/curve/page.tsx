'use client';

import type { ApiResult, FogCurve } from '@foggy/types';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Skeleton } from '@/components/Skeleton';
import { VisibilityCurve } from '@/components/VisibilityCurve';
import { fetchFogCurve } from '@/lib/api';
import { PLACE_OPTIONS } from '@/lib/fixtures';
import { formatIstDateTime } from '@/lib/forecastText';

/** Display only the hourly forecast and event times supplied by the API. */
export default function CurvePage() {
  const [result, setResult] = useState<ApiResult<FogCurve> | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const label = new URLSearchParams(window.location.search).get('place');
    const place = PLACE_OPTIONS.find(p => p.label === label) ?? PLACE_OPTIONS[0];
    fetchFogCurve(place.lat, place.lng, controller.signal).then(data => {
      if (!controller.signal.aborted) setResult(data);
    });
    return () => controller.abort();
  }, []);

  const curve = result?.ok ? result : null;
  const reading = curve?.reading;
  const windows = curve?.fogWindows;
  const points = curve?.points?.filter(p => Number.isFinite(p?.meters) && Number.isFinite(Date.parse(p.t))) ?? [];
  return (
    <main className="space-y-6 py-4">
      <Link href="/" className="type-small inline-flex min-h-11 items-center underline underline-offset-4">Back to Today</Link>
      <h1 className="type-h1">48-hour fog curve</h1>
      {!result ? <Skeleton /> : (
        <>
          <p className="type-label">{curve?.place?.label ?? 'unavailable'} · IST{reading?.stale ? ' · Stale forecast' : ''}</p>
          <VisibilityCurve
            points={points}
            fogWindows={windows}
            clearsAt={curve?.clearsAt ?? null}
            modeLabel={`Mode: ${curve?.dataMode ?? 'unavailable'}`}
            sourceLabel={`Source: ${reading?.source ?? 'unavailable'}${reading?.note ? ' · ' + reading.note : ''}`}
            timestampLabel={`Fetched ${formatIstDateTime(reading?.fetchedAt ?? null)}`}
            stale={reading?.stale}
            errorMessage={result.ok ? null : result.error.message}
          />
          <dl className="divide-y divide-line border-y border-line">
            {([['Clears at',curve?.clearsAt],['Sunrise',curve?.sunrise],['Sunset',curve?.sunset]] as const)
              .map(([name, time]) => (
                <div key={name} className="flex flex-wrap items-baseline justify-between gap-2 py-3">
                  <dt className="type-label">{name}</dt>
                  <dd className="type-data-small">{formatIstDateTime(time ?? null)}</dd>
                </div>
              ))}
          </dl>
          <section className="space-y-3">
            <h2 className="type-h2">Fog windows</h2>
            {!windows ? <p>unavailable</p> : windows.length === 0 ? <p>No fog windows reported.</p> :
              windows.map(w => (
                <div key={w.start} className="border-l-2 border-accent pl-3">
                  <p className="type-body">{formatIstDateTime(w.start)} to {formatIstDateTime(w.end)}</p>
                  <p className="type-small">Lowest visibility {w.worstMeters == null ? 'unavailable' : `${w.worstMeters} m`} at {formatIstDateTime(w.worstAt)}</p>
                </div>
              ))}
          </section>
          <details className="border-t border-line">
            <summary className="type-body cursor-pointer py-4">Hourly visibility</summary>
            {!points.length && <p>unavailable</p>}
            {points.map(p => (
              <div key={p.t} className="type-data-small flex flex-wrap justify-between gap-2 border-t border-line py-3">
                <time dateTime={p.t}>{formatIstDateTime(p.t)}</time>
                <span>{p.meters} m · {p.band?.replace('_', ' ') ?? 'unavailable'}</span>
              </div>
            ))}
          </details>
        </>
      )}
    </main>
  );
}
