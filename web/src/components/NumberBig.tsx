export interface NumberBigProps {
  value: string;
  unit?: string;
  muted?: boolean;
}

/** Render a bold Unbounded tabular metric with an optional unit label. */
export function NumberBig({ value, unit, muted = false }: NumberBigProps) {
  return (
    <div className="flex flex-wrap items-baseline gap-2">
      <span className={`type-data-display ${muted ? 'text-muted' : 'text-ink'}`}>{value}</span>
      {unit ? <span className="type-small text-muted">{unit}</span> : null}
    </div>
  );
}
