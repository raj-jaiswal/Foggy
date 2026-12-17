export interface NumberBigProps {
  value: string;
  unit?: string;
  muted?: boolean;
}

/** Render a Display-sized tabular number with an optional muted unit on the baseline. */
export function NumberBig({ value, unit, muted = false }: NumberBigProps) {
  return (
    <div className="flex items-baseline gap-2">
      <span className={`type-data-display ${muted ? 'text-muted' : 'text-ink'}`}>{value}</span>
      {unit ? <span className="type-small text-muted">{unit}</span> : null}
    </div>
  );
}
