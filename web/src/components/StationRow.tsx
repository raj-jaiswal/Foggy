import Link from 'next/link';
import React from 'react';
import { formatAgeMinutes } from '@/lib/format';
import type { AirStation } from '@/lib/types';

export function StationRow({ station }: { station: AirStation }) {
  const stale = !station.includedInRanking;
  const ageText = formatAgeMinutes(station.ageMinutes);
  const aqiVal = station.aqi.value;

  return (
    <Link
      href={`/air/station/${encodeURIComponent(station.id)}`}
      className="flex min-h-[64px] w-full items-center justify-between gap-3 border-b border-[var(--line)] py-3 active:bg-[var(--skel)]"
    >
      <div className="flex min-w-0 flex-col gap-1">
        <span className="type-h3 truncate">{station.name}</span>
        <div className="flex flex-wrap items-center gap-2">
          <span className="type-small">{station.city}</span>
          {station.dominantPollutant && !stale ? (
            <span className="rounded-[var(--radius-sm)] border border-[var(--line)] px-1 py-0.5 type-label text-[var(--ink)]">
              {station.dominantPollutant}
            </span>
          ) : null}
          {stale ? (
            <span className="type-small">not counted in today&apos;s ranking</span>
          ) : null}
        </div>
      </div>

      <div className="flex shrink-0 flex-col items-end gap-1 text-right">
        <div className="flex items-baseline gap-2">
          <span className={`type-data ${stale ? 'text-[var(--muted)]' : 'text-[var(--ink)]'}`}>
            {aqiVal !== null ? aqiVal : '--'}
          </span>
          {!stale && aqiVal !== null ? (
            <span className="type-small text-[var(--ink)]">{station.band}</span>
          ) : null}
        </div>
        <span className="type-data text-[var(--muted)]">
          {station.distanceKm} km, {ageText}
        </span>
      </div>
    </Link>
  );
}
