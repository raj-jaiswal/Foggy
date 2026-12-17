import type { FogCurve, VisibilityPoint } from '@foggy/types';
import { StateBlock } from '@/components/StateBlock';

export interface VisibilityCurveProps {
  points: VisibilityPoint[];
  fogWindows: FogCurve['fogWindows'];
  clearsAt: string | null;
  modeLabel: string;
  sourceLabel: string;
  timestampLabel: string;
  stale?: boolean;
  errorMessage?: string | null;
}

const CHART_WIDTH = 560;
const CHART_HEIGHT = 176;
const PAD_TOP = 16;
const PAD_BOTTOM = 28;
const PAD_LEFT = 4;
const PAD_RIGHT = 4;
const MAX_METERS = 6000;
const HOUR_MS = 3600000;

function formatHour(iso: string): string {
  const match = /T(\d{2}:\d{2})/.exec(iso);
  return match ? match[1] : iso.slice(0, 5);
}

function yForMeters(meters: number): number {
  const clamped = Math.max(0, Math.min(MAX_METERS, meters));
  const usableHeight = CHART_HEIGHT - PAD_TOP - PAD_BOTTOM;
  return PAD_TOP + usableHeight * (1 - clamped / MAX_METERS);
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

  const coords: CoordPoint[] = parsed.map((pt) => ({
    x: xForTime(pt.ms, minMs, spanMs),
    y: yForMeters(pt.meters),
    ms: pt.ms,
    label: pt.label,
  }));

  const segments = splitSegments(coords);
  const baselineY = CHART_HEIGHT - PAD_BOTTOM;
  const y1000 = yForMeters(1000);
  const y500 = yForMeters(500);

  const tickIndices = [
    0,
    Math.floor((coords.length - 1) / 3),
    Math.floor(((coords.length - 1) * 2) / 3),
    coords.length - 1,
  ];
  const uniqueTicks = Array.from(new Set(tickIndices));
  const strokeColor = stale ? 'var(--color-muted)' : 'var(--color-frost)';
  const fillColor = stale ? 'var(--color-skel)' : 'var(--color-frost-tint)';
  const showClearance = fogWindows.length > 0 || clearsAt !== null;

  return (
    <section aria-label="Visibility curve" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-2">
          <h2 className="type-label">Forecast visibility (m)</h2>
          {showClearance && clearsAt ? (
            <span className="type-data-small">Clears {formatHour(clearsAt)}</span>
          ) : null}
          {fogWindows.length === 0 && clearsAt === null ? (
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
          <line
            x1={PAD_LEFT}
            x2={CHART_WIDTH - PAD_RIGHT}
            y1={y1000}
            y2={y1000}
            stroke="var(--color-line)"
            strokeWidth="1"
            strokeDasharray="3 3"
          />
          <line
            x1={PAD_LEFT}
            x2={CHART_WIDTH - PAD_RIGHT}
            y1={y500}
            y2={y500}
            stroke="var(--color-line)"
            strokeWidth="1"
            strokeDasharray="3 3"
          />

          {segments.map((seg) => {
            const first = seg[0];
            const last = seg[seg.length - 1];
            const segKey = `${first.label}-${last.label}`;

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

          {uniqueTicks.map((idx) => {
            const pt = coords[idx];
            const anchor =
              idx === 0 ? 'start' : idx === coords.length - 1 ? 'end' : 'middle';
            return (
              <text
                key={`${pt.label}-${idx}`}
                x={pt.x}
                y={CHART_HEIGHT - 6}
                textAnchor={anchor}
                fill="var(--color-muted)"
                fontSize="11"
                fontFamily="var(--font-mono)"
              >
                {pt.label}
              </text>
            );
          })}
        </svg>

        <p className="type-data-small mt-2">
          Dashed thresholds: 1,000 m fog · 500 m thick fog
          {segments.length > 1 ? ' · Gaps indicate missing hours' : ''}
        </p>
      </div>
    </section>
  );
}
