import type { FogCurve, VisibilityPoint } from '@foggy/types';
import { StateBlock } from '@/components/StateBlock';
import { FrostCard } from '@/components/winter/FrostCard';
import { PixelLantern } from '@/components/winter/PixelDoodles';

export interface VisibilityCurveProps {
  points: VisibilityPoint[];
  fogWindows?: FogCurve['fogWindows'];
  clearsAt: string | null;
  modeLabel: string;
  sourceLabel: string;
  timestampLabel: string;
  stale?: boolean;
  errorMessage?: string | null;
  className?: string;
}

const CHART_WIDTH = 560;
const CHART_HEIGHT = 204;
const PAD_TOP = 18;
const PAD_BOTTOM = 56;
const PAD_LEFT = 30;
const PAD_RIGHT = 94;
const MAX_METERS = 6000;
const HOUR_MS = 3600000;

function formatHour(iso: string): string {
  const match = /T(\d{2}:\d{2})/.exec(iso);
  return match ? match[1] : iso.slice(0, 5);
}

function yForMeters(meters: number, ceiling: number): number {
  const clamped = Math.max(0, Math.min(ceiling, meters));
  const usableHeight = CHART_HEIGHT - PAD_TOP - PAD_BOTTOM;
  return PAD_TOP + usableHeight * (1 - clamped / ceiling);
}

function xForTime(ms: number, minMs: number, spanMs: number): number {
  if (spanMs <= 0) return PAD_LEFT;
  const usableWidth = CHART_WIDTH - PAD_LEFT - PAD_RIGHT;
  return PAD_LEFT + ((ms - minMs) / spanMs) * usableWidth;
}

interface CoordPoint {
  x: number;
  y: number;
  ms: number;
  label: string;
}

function splitSegments(coords: CoordPoint[]): CoordPoint[][] {
  const segments: CoordPoint[][] = [];
  for (const pt of coords) {
    const current = segments[segments.length - 1];
    if (!current || pt.ms - current[current.length - 1].ms !== HOUR_MS) {
      segments.push([pt]);
    } else {
      current.push(pt);
    }
  }
  return segments;
}

/** Render a spacious winter visibility curve with uninterpolated gaps and amber fog bands. */
export function VisibilityCurve({
  points,
  fogWindows,
  clearsAt,
  modeLabel,
  sourceLabel,
  timestampLabel,
  stale = false,
  errorMessage = null,
  className = '',
}: VisibilityCurveProps) {
  if (points.length === 0) {
    return (
      <section aria-label="Visibility curve" className="space-y-4">
        <div className="space-y-1">
          <h2 className="type-h2">Visibility over the next 48 hours</h2>
          <p className="type-small text-muted">
            {modeLabel} · {sourceLabel} · {timestampLabel}
          </p>
        </div>
        <StateBlock
          variant="error"
          title="Visibility curve unavailable right now"
          body={
            errorMessage ??
            'We could not load visibility points for this place, so no chart is drawn.'
          }
        />
      </section>
    );
  }

  const parsed = points.map((pt) => ({
    ms: Date.parse(pt.t),
    meters: pt.meters,
    label: formatHour(pt.t),
  }));

  const minMs = parsed[0].ms;
  const maxMs = parsed[parsed.length - 1].ms;
  const spanMs = maxMs - minMs;

  const ceiling = Math.max(MAX_METERS, ...parsed.map((pt) => pt.meters));
  const coords: CoordPoint[] = parsed.map((pt) => ({
    x: xForTime(pt.ms, minMs, spanMs),
    y: yForMeters(pt.meters, ceiling),
    ms: pt.ms,
    label: pt.label,
  }));

  const segments = splitSegments(coords);
  const baselineY = CHART_HEIGHT - PAD_BOTTOM;
  const y1000 = yForMeters(1000, ceiling);
  const y500 = yForMeters(500, ceiling);

  const step = 12 * HOUR_MS;
  const offset = 5.5 * HOUR_MS;
  const ticks = [];
  for (let ms = Math.ceil((minMs + offset) / step) * step - offset; ms <= maxMs; ms += step) {
    const local = new Date(ms + offset).toISOString();
    const hour = local.slice(11, 16);
    const day = hour === '00:00' ? `${local.slice(8, 10)}/${local.slice(5, 7)}` : '';
    ticks.push({ ms, day, hour, x: xForTime(ms, minMs, spanMs) });
  }
  const right = CHART_WIDTH - PAD_RIGHT;
  const strokeColor = stale ? 'var(--color-muted)' : 'var(--color-accent-soft)';

  return (
    <FrostCard className={`flex flex-col justify-between space-y-5 ${className}`}>
      <section aria-label="Visibility curve" className="flex flex-1 flex-col justify-between space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <PixelLantern className="h-7 w-7" />
            <div>
              <h2 className="type-h3">Visibility forecast</h2>
              <p className="type-small text-muted">
                {clearsAt
                  ? `Fog expected to clear around ${formatHour(clearsAt)} IST`
                  : fogWindows?.length === 0
                    ? 'Clear skies ahead — no fog windows expected'
                    : `${modeLabel} · ${sourceLabel}`}
              </p>
            </div>
          </div>
          <p className="type-small text-muted">{timestampLabel}</p>
        </div>

        <div className="rounded-[var(--radius-sm)] border border-line/70 bg-bg/65 p-4">
          <svg
            viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
            role="img"
            aria-label={`Forecast visibility from ${coords[0].label} to ${coords[coords.length - 1].label}`}
            className="block h-auto w-full overflow-visible"
          >
            <defs>
              <linearGradient id="foggyFrostFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={stale ? '#9CA3AF' : '#2784D5'} stopOpacity="0.34" />
                <stop offset="100%" stopColor={stale ? '#E5E7EB' : '#B0DBF8'} stopOpacity="0.06" />
              </linearGradient>
            </defs>

            {segments.map((seg) => {
              const first = seg[0];
              const last = seg[seg.length - 1];
              const segKey = `${first.ms}-${last.ms}`;

              if (seg.length === 1) {
                return (
                  <circle
                    key={segKey}
                    cx={first.x}
                    cy={first.y}
                    r="3.5"
                    fill={strokeColor}
                  />
                );
              }

              const linePath = seg
                .map(
                  (pt, idx) =>
                    `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`,
                )
                .join(' ');
              const areaPath = `${linePath} L ${last.x.toFixed(1)} ${baselineY.toFixed(1)} L ${first.x.toFixed(1)} ${baselineY.toFixed(1)} Z`;

              return (
                <g key={segKey}>
                  <path d={areaPath} fill="url(#foggyFrostFill)" />
                  <path
                    d={linePath}
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth="2.5"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                </g>
              );
            })}

            {fogWindows?.map((window) => {
              const start = Date.parse(window.start);
              const end = Date.parse(window.end);
              if (!Number.isFinite(start) || !Number.isFinite(end) || end < minMs || start > maxMs) {
                return null;
              }
              const left = xForTime(Math.max(start, minMs), minMs, spanMs);
              const winRight = xForTime(Math.min(end, maxMs), minMs, spanMs);
              return (
                <g key={window.start}>
                  <title>{`Fog window ${window.start} to ${window.end}`}</title>
                  <rect
                    x={left - 2}
                    y={PAD_TOP}
                    width={winRight - left + 4}
                    height={baselineY - PAD_TOP}
                    fill="var(--color-ember)"
                    opacity="0.18"
                    rx="4"
                  />
                  <line
                    x1={left}
                    x2={winRight}
                    y1={PAD_TOP}
                    y2={PAD_TOP}
                    stroke="var(--color-ember-ink)"
                    strokeWidth="4.5"
                    strokeLinecap="round"
                  />
                </g>
              );
            })}

            {[
              { label: '1,000 m', y: y1000, labelY: Math.min(y1000, y500 - 20) },
              { label: '500 m', y: y500, labelY: y500 },
            ].map(({ label, y, labelY }) => (
              <g key={label} stroke="var(--color-ember-ink)" strokeWidth="1.75">
                <line x1={PAD_LEFT} x2={right} y1={y} y2={y} strokeDasharray="6 4" />
                <line x1={right} x2={right + 14} y1={y} y2={labelY} />
                <text
                  x={right + 18}
                  y={labelY + 5}
                  stroke="none"
                  fill="var(--color-ember-ink)"
                  fontSize="15"
                  fontFamily="var(--font-mono)"
                  fontWeight="600"
                >
                  {label}
                </text>
              </g>
            ))}

            {ticks.map(({ ms, x, day, hour }) => (
              <g key={ms} fill="var(--color-muted)">
                <line x1={x} x2={x} y1={baselineY} y2={baselineY + 6} stroke="currentColor" />
                <text
                  x={x}
                  y={baselineY + 26}
                  fontSize="15"
                  fontFamily="var(--font-mono)"
                  textAnchor="middle"
                >
                  {hour}
                  {day && (
                    <tspan x={x} dy="19">
                      {day}
                    </tspan>
                  )}
                </text>
              </g>
            ))}
          </svg>

          <p className="type-small mt-3 text-muted">
            {fogWindows?.length ? 'Amber bands mark fog windows. ' : null}
            Dashed lines show 1,000 m fog and 500 m thick fog.
            {segments.length > 1 ? ' Gaps indicate missing forecast hours.' : ''}
          </p>
        </div>
      </section>
    </FrostCard>
  );
}
