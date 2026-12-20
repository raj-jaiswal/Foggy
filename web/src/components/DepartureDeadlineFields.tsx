'use client';

import { winterInputClass } from '@/components/winter/PlayfulControls';

export interface DepartureDeadlineFieldsProps {
  label: string;
  date: string;
  time: string;
  onLabelChange: (value: string) => void;
  onDateChange: (value: string) => void;
  onTimeChange: (value: string) => void;
  hint: string;
}

/** Combine an IST date and HH:mm time into an explicit +05:30 ISO timestamp. */
export function buildIstDeadline(date: string, time: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const iso = `${date}T${time}:00+05:30`;
  return Number.isFinite(Date.parse(iso)) ? iso : null;
}

export function DepartureDeadlineFields({
  label,
  date,
  time,
  onLabelChange,
  onDateChange,
  onTimeChange,
  hint,
}: DepartureDeadlineFieldsProps) {
  return (
    <div className="space-y-4 rounded-[var(--radius-sm)] border border-line bg-bg/70 p-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <label className="block space-y-1.5 sm:col-span-3">
          <span className="type-label block">Trip label <span className="text-muted">(optional)</span></span>
          <input
            type="text"
            maxLength={80}
            value={label}
            onChange={(e) => onLabelChange(e.target.value)}
            placeholder="e.g. Morning train to Patna Jn"
            className={winterInputClass}
          />
        </label>
        <label className="block space-y-1.5 sm:col-span-2">
          <span className="type-label block">Arrival date (IST)</span>
          <input
            type="date"
            required
            value={date}
            onChange={(e) => onDateChange(e.target.value)}
            className={winterInputClass}
          />
        </label>
        <label className="block space-y-1.5">
          <span className="type-label block">Arrival time (IST)</span>
          <input
            type="time"
            required
            value={time}
            onChange={(e) => onTimeChange(e.target.value)}
            className={winterInputClass}
          />
        </label>
      </div>
      <p className="type-small text-muted">{hint}</p>
    </div>
  );
}
