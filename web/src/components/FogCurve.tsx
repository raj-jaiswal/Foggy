'use client';

import React from 'react';
import { formatHHmm } from '@/lib/format';
import type { FogCurve, WatchKind } from '@/lib/types';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function aqiStripColor(aqi: number): string {
  if (aqi <= 100) return 'rgba(47, 111, 78, 0.4)';
  if (aqi <= 200) return 'rgba(240, 163, 58, 0.4)';
  return 'rgba(163, 32, 32, 0.4)';
}

export function FogCurveChart({
  curve,
  airHourly,
  watchMarkers,
  showDewSpread = false,
  nowIso,
}: {
  curve: FogCurve;
  airHourly?: {
    t: string;
    aqi: number;
    aqiScale: 'US';
    dewSpreadC: number | null;
  }[];
  watchMarkers?: { time: string; label: string; kind: WatchKind }[];
  showDewSpread?: boolean;
  nowIso?: string;
}) {
  const points = curve.points;
  const width = 640;
  const height = 220;
  const padLeft = 8;
  const padRight = 8;
  const padTop = 16;
  const padBottom = 24;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxVis = 8500;
  const toX = (idx: number) =>
    points.length <= 1
      ? padLeft
      : padLeft + (idx / (points.length - 1)) * plotW;

  // Non-linear clamp keeps 0..2000m legible while showing up to 8500m
  const toY = (meters: number) => {
    const capped = clamp(meters, 0, maxVis);
    const ratio = capped <= 2000 ? (capped / 2000) * 0.6 : 0.6 + ((capped - 2000) / 6500) * 0.4;
    return padTop + plotH * (1 - ratio);
  };

  const y1000 = toY(1000);
  const y500 = toY(500);

  const lineCoords = points.map((pt, i) => ({
    x: toX(i),
    y: toY(pt.meters),
    pt,
  }));

  const linePath = lineCoords
    .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ');

  const areaPath =
    lineCoords.length > 0
      ? `${linePath} L ${lineCoords[lineCoords.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${lineCoords[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
      : '';

  // Optional dew-point spread hairline (T - Td <= 2C highlights condensation risk)
  const dewPath =
    showDewSpread && airHourly && airHourly.length === points.length
      ? airHourly
          .map((a, i) => {
            const spread = clamp(a.dewSpreadC ?? 4, 0, 10);
            const y = padTop + plotH * (1 - spread / 10);
            return `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${y.toFixed(1)}`;
          })
          .join(' ')
      : '';

  // Find "now" dot
  const targetNow = nowIso ? new Date(nowIso).getTime() : Date.now();
  let nowIdx = 0;
  let minDiff = Infinity;
  for (let i = 0; i < points.length; i++) {
    const diff = Math.abs(new Date(points[i].t).getTime() - targetNow);
    if (diff < minDiff) {
      minDiff = diff;
      nowIdx = i;
    }
  }
  const nowCoord = lineCoords[nowIdx] ?? null;

  // Six evenly spaced x-axis labels
  const xTickIndices =
    points.length >= 6
      ? [0, 9, 18, 27, 36, points.length - 1].filter((i) => i < points.length)
      : points.map((_, i) => i);

  // Map watch markers onto x coordinates
  const markerCoords = (watchMarkers ?? [])
    .map((m) => {
      const mMs = new Date(m.time).getTime();
      if (points.length === 0 || Number.isNaN(mMs)) return null;
      const t0 = new Date(points[0].t).getTime();
      const tLast = new Date(points[points.length - 1].t).getTime();
      if (mMs < t0 || mMs > tLast) return null;
      const frac = (mMs - t0) / Math.max(1, tLast - t0);
      return {
        x: padLeft + frac * plotW,
        label: m.label,
      };
    })
    .filter((v): v is { x: number; label: string } => v !== null);

  return (
    <div className="flex flex-col gap-2">
      <div className="w-full rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)] p-3">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-[220px] w-full overflow-visible"
          role="img"
          aria-label="48-hour visibility curve in metres"
        >
          {/* Fog window shading (< 1000 m) */}
          {curve.fogWindows.map((w, idx) => {
            if (points.length === 0) return null;
            const t0 = new Date(points[0].t).getTime();
            const tLast = new Date(points[points.length - 1].t).getTime();
            const x1 = padLeft + clamp((new Date(w.start).getTime() - t0) / Math.max(1, tLast - t0), 0, 1) * plotW;
            const x2 = padLeft + clamp((new Date(w.end).getTime() - t0) / Math.max(1, tLast - t0), 0, 1) * plotW;
            return (
              <rect
                key={`${w.start}-${idx}`}
                x={x1}
                y={padTop}
                width={Math.max(4, x2 - x1)}
                height={plotH}
                fill="var(--accent-soft)"
                fillOpacity={0.07}
              />
            );
          })}

          {/* 1000 m fog threshold */}
          <line
            x1={padLeft}
            y1={y1000}
            x2={width - padRight}
            y2={y1000}
            stroke="var(--line)"
            strokeWidth={1}
          />
          <text
            x={padLeft + 4}
            y={y1000 - 4}
            fill="var(--muted)"
            fontSize="11"
            fontFamily="var(--font-instrument)"
          >
            1,000 m fog
          </text>

          {/* 500 m thick fog threshold */}
          <line
            x1={padLeft}
            y1={y500}
            x2={width - padRight}
            y2={y500}
            stroke="var(--line)"
            strokeWidth={1}
            strokeDasharray="3 3"
          />
          <text
            x={padLeft + 4}
            y={y500 - 4}
            fill="var(--muted)"
            fontSize="11"
            fontFamily="var(--font-instrument)"
          >
            500 m thick
          </text>

          {/* Area fill */}
          {areaPath ? (
            <path d={areaPath} fill="var(--accent-soft)" fillOpacity={0.12} />
          ) : null}

          {/* Visibility line */}
          {linePath ? (
            <path
              d={linePath}
              fill="none"
              stroke="var(--ink)"
              strokeWidth={1.5}
              strokeLinejoin="round"
            />
          ) : null}

          {/* Optional dew-point spread line */}
          {dewPath ? (
            <path
              d={dewPath}
              fill="none"
              stroke="var(--muted)"
              strokeWidth={1}
              strokeDasharray="4 3"
            />
          ) : null}

          {/* Watch vertical markers */}
          {markerCoords.map((m, idx) => (
            <g key={`${m.label}-${idx}`}>
              <line
                x1={m.x}
                y1={padTop}
                x2={m.x}
                y2={padTop + plotH}
                stroke="var(--accent)"
                strokeWidth={1}
              />
              <text
                x={m.x + 12}
                y={padTop + 6}
                fill="var(--accent)"
                fontSize="11"
                fontWeight="600"
                fontFamily="var(--font-instrument)"
                transform={`rotate(90 ${m.x + 12} ${padTop + 6})`}
              >
                {m.label.toUpperCase()}
              </text>
            </g>
          ))}

          {/* Current hour dot */}
          {nowCoord ? (
            <g>
              <circle cx={nowCoord.x} cy={nowCoord.y} r={4} fill="var(--ink)" />
              <circle cx={nowCoord.x} cy={nowCoord.y} r={2} fill="var(--surface)" />
            </g>
          ) : null}

          {/* X-axis 6 hour labels */}
          {xTickIndices.map((idx) => (
            <text
              key={idx}
              x={toX(idx)}
              y={height - 4}
              textAnchor={idx === 0 ? 'start' : idx === points.length - 1 ? 'end' : 'middle'}
              fill="var(--muted)"
              fontSize="12"
              fontFamily="var(--font-plex-mono)"
            >
              {formatHHmm(points[idx].t)}
            </text>
          ))}
        </svg>
      </div>

      {/* Hourly US AQI strip (12px tall) */}
      {airHourly && airHourly.length > 0 ? (
        <div className="flex flex-col gap-1">
          <div className="flex h-[12px] w-full overflow-hidden rounded-[var(--radius-sm)] border border-[var(--line)]">
            {airHourly.map((pt, idx) => (
              <div
                key={`${pt.t}-${idx}`}
                className="flex-1"
                style={{ backgroundColor: aqiStripColor(pt.aqi) }}
                title={`${formatHHmm(pt.t)} US AQI ${pt.aqi}`}
              />
            ))}
          </div>
          <span className="type-small">
            Hourly US AQI strip (Open-Meteo model): green under 100, amber 101 to 200, red over 200.
          </span>
        </div>
      ) : null}
    </div>
  );
}
