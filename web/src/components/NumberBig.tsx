import React from 'react';

export function NumberBig({
  value,
  unit,
  subLabel,
  muted = false,
}: {
  value: string | number;
  unit?: string;
  subLabel?: string;
  muted?: boolean;
}) {
  return (
    <div className="flex flex-col items-start">
      <div className="flex items-baseline gap-2">
        <span
          className={`type-display-mono ${muted ? 'text-[var(--muted)]' : 'text-[var(--ink)]'}`}
        >
          {value}
        </span>
        {unit ? <span className="type-small text-[var(--muted)]">{unit}</span> : null}
      </div>
      {subLabel ? (
        <span className="type-small mt-1 text-[var(--muted)]">{subLabel}</span>
      ) : null}
    </div>
  );
}
