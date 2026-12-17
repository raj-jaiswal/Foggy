import Link from 'next/link';
import React from 'react';
import { formatMeters } from '@/lib/format';
import { NumberBig } from './NumberBig';

export function FogDial({
  score,
  band,
  visibilityMeters,
  visibilityStale,
}: {
  score: number;
  band: string;
  visibilityMeters: number | null;
  visibilityStale?: boolean;
}) {
  return (
    <div className="flex items-end justify-between gap-4">
      <NumberBig value={score} subLabel={band} />
      <Link
        href="/curve"
        className="flex min-h-[44px] flex-col items-end justify-end pb-1 text-right"
      >
        <span className="type-label">Visibility</span>
        <span
          className={`type-data ${
            visibilityStale ? 'text-[var(--muted)]' : 'text-[var(--ink)]'
          }`}
        >
          {formatMeters(visibilityMeters)}
        </span>
      </Link>
    </div>
  );
}
