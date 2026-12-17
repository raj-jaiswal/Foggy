import React from 'react';
import { formatHHmm } from '@/lib/format';
import type { AirSlot } from '@/lib/types';

export function SlotRow({
  slot,
  best = false,
}: {
  slot: AirSlot;
  best?: boolean;
}) {
  return (
    <div
      className={`flex flex-col gap-1 border-b border-[var(--line)] px-4 py-3 ${
        best ? 'bg-[var(--accent-tint)]' : 'bg-[var(--surface)]'
      }`}
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="type-data">
          {formatHHmm(slot.start)} to {formatHHmm(slot.end)}
        </span>
        <span className="type-small">
          {slot.aqiScale === 'US' ? 'US AQI' : 'AQI'} {slot.aqi}, wind {slot.windKph} km/h
        </span>
      </div>
      <p className="type-body">{slot.reason}</p>
    </div>
  );
}
