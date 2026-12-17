import React from 'react';
import { formatHHmm } from '@/lib/format';
import type { TrainLeg } from '@/lib/types';

function LegBar({
  leg,
  roleLabel,
}: {
  leg: TrainLeg;
  roleLabel: string;
}) {
  const delay = leg.delayMinutes ?? 0;
  const delayFrac = Math.min(0.45, Math.max(0.05, delay / 120));
  const schedWidth = 1 - delayFrac;

  return (
    <div className="flex flex-col gap-2 py-3">
      <div className="flex items-baseline justify-between gap-2">
        <div className="flex items-baseline gap-2">
          <span className="type-label">{roleLabel}</span>
          <span className="type-data">{leg.trainNumber}</span>
        </div>
        {leg.platform ? (
          <span className="type-small">
            Platform {leg.platform}
            {leg.platformChangedFrom ? ` (was ${leg.platformChangedFrom})` : ''}
          </span>
        ) : null}
      </div>

      <div className="flex items-baseline justify-between gap-2">
        <span className="type-body text-[var(--ink)]">
          {leg.fromCode} to {leg.toCode}
        </span>
        <div className="flex items-baseline gap-2">
          <span className="type-data text-[var(--muted)]">
            {formatHHmm(leg.scheduledArrival)}
          </span>
          {leg.expectedArrival ? (
            <span className="type-data text-[var(--ink)]">
              exp {formatHHmm(leg.expectedArrival)}
            </span>
          ) : null}
        </div>
      </div>

      {/* 2px scheduled bar + 2px --accent-soft delay extension */}
      <div className="flex h-[4px] w-full items-center gap-[2px]">
        <div
          className="h-[2px] bg-[var(--ink)]"
          style={{ width: `${Math.round(schedWidth * 100)}%` }}
        />
        {delay > 0 ? (
          <div
            className="h-[2px] bg-[var(--accent-soft)]"
            style={{ width: `${Math.round(delayFrac * 100)}%` }}
          />
        ) : null}
      </div>
    </div>
  );
}

export function LegTimeline({
  leg1,
  leg2,
  marginMinutes,
  walkMinutes,
  boardingBuffer,
}: {
  leg1: TrainLeg;
  leg2: TrainLeg;
  marginMinutes: number;
  walkMinutes: number;
  boardingBuffer: number;
}) {
  const rawGap = Math.max(
    0,
    Math.round(
      (new Date(leg2.scheduledDeparture).getTime() -
        new Date(leg1.expectedArrival ?? leg1.scheduledArrival).getTime()) /
        60_000
    )
  );

  return (
    <div className="rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)] px-4">
      <LegBar leg={leg1} roleLabel="Leg 1" />

      <div className="flex items-center justify-between border-y border-[var(--line)] py-2 type-small">
        <span className="type-data text-[var(--muted)]">
          {rawGap} min gap | {walkMinutes} min walk | {boardingBuffer} min buffer
        </span>
        <span className="type-data text-[var(--ink)]">
          {marginMinutes >= 0 ? `+${marginMinutes}m` : `${marginMinutes}m`}
        </span>
      </div>

      <LegBar leg={leg2} roleLabel="Leg 2" />
    </div>
  );
}
