'use client';

import { Icon } from '@/components/Icon';
import type { ApiResult, FogCurve } from '@foggy/types';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { FogDemoNotice } from '@/components/FogDemoNotice';
import { Skeleton } from '@/components/Skeleton';
import { VisibilityCurve } from '@/components/VisibilityCurve';
import { FrostCard } from '@/components/winter/FrostCard';
import { PixelLantern } from '@/components/winter/PixelDoodles';
import { btnSecondaryClass } from '@/components/winter/PlayfulControls';
import { pageContainerClass, WinterHeroShell } from '@/components/winter/WinterHeroShell';
import { fetchFogCurve } from '@/lib/api';
import { parsePlace } from '@/lib/place';
import { formatIstDateTime } from '@/lib/forecastText';

/** Display only the hourly forecast and event times supplied by the API. */
export default function CurvePage() {
  const [result, setResult] = useState<ApiResult<FogCurve> | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const place = parsePlace(window.location.search);
    fetchFogCurve(place.lat, place.lng, controller.signal).then((data) => {
      if (!controller.signal.aborted) setResult(data);
    });
    return () => controller.abort();
  }, []);

  const curve = result?.ok ? result : null;
  const reading = curve?.reading;
  const windows = curve?.fogWindows;
  const points =
    curve?.points?.filter((p) => Number.isFinite(p?.meters) && Number.isFinite(Date.parse(p.t))) ?? [];

  return (
    <main className="w-full">
      <WinterHeroShell variant="compact" className="space-y-4">
        {reading?.assumed && <FogDemoNotice />}
        <Link href="/" className={btnSecondaryClass}>
          <Icon name="back" />
          <span>Back to Today</span>
        </Link>
        <div className="flex items-center justify-between gap-6">
          <div className="space-y-1">
            <h1 className="type-h1">{points.length === 48 ? '48-hour fog curve' : 'Fog curve'}</h1>
            {curve ? (
              <p className="type-small text-ink/80">
                {curve.place.label} · {points.length} hours with data · IST{reading?.stale ? ' · Older forecast' : ''}
              </p>
            ) : null}
          </div>
          <PixelLantern className="hidden h-12 w-12 shrink-0 sm:block" />
        </div>
      </WinterHeroShell>

      <div className={`${pageContainerClass} py-10`}>
        {!result ? (
          <Skeleton />
        ) : !curve ? (
          <p className="type-body">Could not load the forecast. Check your connection and try again.</p>
        ) : (
          <div className="space-y-8">
            <VisibilityCurve
              points={points}
              fogWindows={windows}
              clearsAt={curve?.clearsAt ?? null}
              modeLabel={reading?.assumed ? 'Synthetic fog demo' : curve?.dataMode === 'live' ? 'Live forecast' : 'Sample forecast'}
              sourceLabel={`${curve.reading.source}${reading?.note ? ` · ${reading.note}` : ''}`}
              timestampLabel={`Updated ${formatIstDateTime(curve.reading.fetchedAt)}`}
              stale={reading?.stale}
              errorMessage={result.ok ? null : result.error.message}
            />

            <dl className="grid grid-cols-1 gap-5 sm:grid-cols-3">
              {(
                [
                  ['Fog clears around', curve?.clearsAt],
                  ['Sunrise', curve?.sunrise],
                  ['Sunset', curve?.sunset],
                ] as const
              ).map(([name, time]) => time && (
                <FrostCard key={name} className="space-y-1.5">
                  <dt className="type-label text-accent">{name}</dt>
                  <dd className="type-data">{formatIstDateTime(time)}</dd>
                </FrostCard>
              ))}
            </dl>

            <FrostCard className="space-y-4">
              <section className="space-y-3">
                <h2 className="type-h2">Fog windows</h2>
                {!curve.clearsAt ? (
                  <p className="type-body text-muted">
                    {windows?.length || (curve.reading.value != null && curve.reading.value < 1000)
                      ? 'The forecast does not give a fog clearance time.'
                      : points.length === 48
                        ? 'No fog expected in the next 48 hours.'
                        : 'No fog expected in the available hours.'}
                  </p>
                ) : null}
                {windows?.length ? (
                  <div className="space-y-3">
                    {windows.map((w) => (
                      <div
                        key={w.start}
                        className="rounded-[var(--radius-sm)] border-l-4 border-ember bg-ember-tint/70 px-4 py-3"
                      >
                        <p className="type-body font-medium text-ink">
                          {formatIstDateTime(w.start)} to {formatIstDateTime(w.end)}
                        </p>
                        <p className="type-small text-muted">
                          Lowest visibility {w.worstMeters} m at{' '}
                          {formatIstDateTime(w.worstAt)}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : null}
              </section>
            </FrostCard>

            <FrostCard>
              <details>
                <summary className="type-h3 cursor-pointer py-1">Hourly visibility breakdown</summary>
                {!points.length && <p className="pt-3 type-body text-muted">No hourly points available.</p>}
                <div className="divide-y divide-line pt-3">
                  {points.map((p) => (
                    <div key={p.t} className="type-data-small flex flex-wrap justify-between gap-2 py-3">
                      <time dateTime={p.t}>{formatIstDateTime(p.t)}</time>
                      <span>{p.meters} m · {p.band.replace('_', ' ')}</span>
                    </div>
                  ))}
                </div>
              </details>
            </FrostCard>
          </div>
        )}
      </div>
    </main>
  );
}
