import type { FogCurve, VisibilityPoint } from '@foggy/types';
import { StateBlock } from '@/components/StateBlock';

export interface VisibilityCurveProps {
  points: VisibilityPoint[];
  fogWindows?: FogCurve['fogWindows'];
  clearsAt: string | null;
  modeLabel: string;
  sourceLabel: string;
  timestampLabel: string;
  stale?: boolean;
  errorMessage?: string | null;
}

const CHART_WIDTH = 560;
const CHART_HEIGHT = 198;
const PAD_TOP = 16;
const PAD_BOTTOM = 56;
const PAD_LEFT = 30;
const PAD_RIGHT = 92;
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
  if (spanMs <= 0) {
    return PAD_LEFT;
  }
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

/** Render a flat muted-frost visibility curve with uninterpolated gaps and distinct provenance. */
export function VisibilityCurve({
  points,
  fogWindows,
  clearsAt,
  modeLabel,
  sourceLabel,
  timestampLabel,
  stale = false,
  errorMessage = null,
}: VisibilityCurveProps) {
  if (points.length === 0) {
    return (
      <section aria-label="Visibility curve" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="type-label">Forecast visibility (m)</h2>
          <span className="type-data-small">
            {modeLabel} · {sourceLabel} · {timestampLabel}
          </span>
        </div>
        <StateBlock
          variant="error"
          title="No visibility curve data."
          body={
            errorMessage ??
            'Forecast visibility points are unavailable for this place. No curve is drawn.'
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

  const ceiling = Math.max(MAX_METERS, ...parsed.map(pt => pt.meters));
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
    const day = hour === '00:00' ? local.slice(8, 10) + '/' + local.slice(5, 7) : '';
    ticks.push({ ms, day, hour, x: xForTime(ms, minMs, spanMs) });
  }
  const right = CHART_WIDTH - PAD_RIGHT;
  const strokeColor = stale ? 'var(--color-muted)' : 'var(--color-frost)';
  const fillColor = stale ? 'var(--color-skel)' : 'var(--color-frost-tint)';

  return (
    <section aria-label="Visibility curve" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-2">
          <h2 className="type-label">Forecast visibility (m)</h2>
          {clearsAt ? (
            <span className="type-data-small">Clears {formatHour(clearsAt)}</span>
          ) : null}
          {fogWindows?.length === 0 && clearsAt === null ? (
            <span className="type-data-small">No fog windows</span>
          ) : null}
        </div>
        <span className="type-data-small">
          {modeLabel} · {sourceLabel} · {timestampLabel}
        </span>
      </div>

      <div className="border-t border-b border-line py-3">
        <svg
          viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
          role="img"
          aria-label={`Forecast visibility from ${coords[0].label} to ${coords[coords.length - 1].label}`}
          className="block h-auto w-full overflow-visible"
        >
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
                  r="3"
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
                <path d={areaPath} fill={fillColor} />
                <path
                  d={linePath}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth="2"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              </g>
            );
          })}

          {fogWindows?.map(window => {
            const start = Date.parse(window.start);
            const end = Date.parse(window.end);
            if (!Number.isFinite(start) || !Number.isFinite(end) || end < minMs || start > maxMs) return null;
            const left = xForTime(Math.max(start, minMs), minMs, spanMs);
            const right = xForTime(Math.min(end, maxMs), minMs, spanMs);
            return (
              <g key={window.start}>
                <title>{`Fog window ${window.start} to ${window.end}`}</title>
                <rect x={left - 2} y={PAD_TOP} width={right - left + 4}
                  height={baselineY - PAD_TOP} fill="var(--color-accent)" opacity="0.16" />
                <line x1={left} x2={right} y1={PAD_TOP} y2={PAD_TOP}
                  stroke="var(--color-accent)" strokeWidth="5" strokeLinecap="round" />
              </g>
            );
          })}

          {[
            { label: '1,000 m', y: y1000, labelY: Math.min(y1000, y500 - 20) },
            { label: '500 m', y: y500, labelY: y500 },
          ].map(({ label, y, labelY }) => (
            <g key={label} stroke="var(--color-accent)" strokeWidth="2">
              <line x1={PAD_LEFT} x2={right} y1={y} y2={y} strokeDasharray="6 4" />
              <line x1={right} x2={right + 14} y1={y} y2={labelY} />
              <text x={right + 18} y={labelY + 5} stroke="none" fill="var(--color-accent)"
                fontSize="16" fontFamily="var(--font-mono)">{label}</text>
            </g>
          ))}
          {ticks.map(({ ms, x, day, hour }) => (
            <g key={ms} fill="var(--color-muted)">
              <line x1={x} x2={x} y1={baselineY} y2={baselineY + 6} stroke="currentColor" />
              <text x={x} y={baselineY + 26} fontSize="16" fontFamily="var(--font-mono)" textAnchor="middle">
                {hour}
                {day && <tspan x={x} dy="20">{day}</tspan>}
              </text>
            </g>
          ))}
        </svg>

        <p className="type-data-small mt-2">
          {fogWindows?.length ? 'Amber marks forecast fog windows. ' : null}
          Dashed thresholds: 1,000 m fog · 500 m thick fog
          {segments.length > 1 ? ' · Gaps indicate missing hours' : ''}
        </p>
      </div>
    </section>
  );
}
