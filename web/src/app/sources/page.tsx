'use client';

import type { SourceHealth, SourcesStatus } from '@foggy/types';
import { Icon } from '@/components/Icon';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Skeleton } from '@/components/Skeleton';
import { FrostCard } from '@/components/winter/FrostCard';
import { PixelLantern } from '@/components/winter/PixelDoodles';
import { btnSecondaryClass } from '@/components/winter/PlayfulControls';
import { pageContainerClass, WinterHeroShell } from '@/components/winter/WinterHeroShell';
import { parsePlace } from '@/lib/place';
import {
  fetchAirWindow,
  fetchDeparturePreview,
  fetchFogCurve,
  fetchHealth,
  fetchSources,
  fetchStations,
} from '@/lib/api';
import { DEPARTURE_SAMPLE_INPUT } from '@/lib/demoInputs';
import { formatIstDateTime } from '@/lib/forecastText';

type Row = {
  id: string;
  name: string;
  badge: string;
  tone: 'safe' | 'ember' | 'blocked' | 'ice';
  provider: string;
  fetched: string | null;
  timeLabel?: string;
  note?: string;
  health?: SourceHealth;
};

const ERROR_TEXT: Record<string, string> = {
  no_records: 'Returned no station records for the queried cities.',
  no_usable_records: 'Station records failed unit or range validation.',
  missing_key: 'API key is not configured on this server.',
  http_status: 'Upstream provider returned an unexpected HTTP status.',
  bad_envelope: 'Upstream provider returned an unreadable payload.',
  timeout: 'Request timed out before a complete response arrived.',
  fetch_error: 'Network error while reaching the upstream provider.',
  quota_exhausted: 'Monthly quota cap reached; requests are paused.',
  http_429: 'Rate limit reached (HTTP 429); lookups paused.',
};

function describeError(code: string | null): string {
  if (!code) return 'Unavailable.';
  return ERROR_TEXT[code] ?? `Last error code: ${code}.`;
}

function statusBadge(h: SourceHealth | undefined, mode: 'live' | 'fixtures', fallback?: string) {
  if (!h) return { badge: mode === 'fixtures' ? 'Demo fixture' : 'Not checked', tone: 'ice' as const };
  if (!h.ok) return { badge: fallback ?? 'Down / Empty', tone: 'blocked' as const };
  if (h.lastSuccessAt) return { badge: 'Live', tone: 'safe' as const };
  return { badge: mode === 'fixtures' ? 'Demo fixture' : 'Idle', tone: 'ice' as const };
}

function QuotaBar({ used, budget, storage, month }: SourcesStatus['railQuota']) {
  const pct = budget > 0 ? Math.min(100, Math.round((used / budget) * 100)) : 0;
  const barTone = pct >= 90 ? 'bg-blocked' : pct >= 70 ? 'bg-ember' : 'bg-safe';
  return (
    <div className="space-y-1.5 pt-1">
      <div className="flex items-baseline justify-between gap-2">
        <span className="type-small font-medium text-ink">
          Monthly quota ({month} IST): {used} / {budget} calls
        </span>
        <span className="type-small text-muted">
          {storage === 'dynamodb' ? 'Shared DynamoDB counter' : 'Local memory counter'}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label="RailRadar monthly call quota"
        aria-valuemin={0}
        aria-valuemax={budget}
        aria-valuenow={used}
        className="h-2.5 w-full overflow-hidden rounded-full bg-bg"
      >
        <div className={`h-full transition-all ${barTone}`} style={{ width: `${pct}%` }} />
      </div>
      <p className="type-small text-muted">
        {budget - used > 0
          ? `${budget - used} calls remaining this month before automatic pause.`
          : 'Monthly budget reached. Live checks are paused to avoid overage.'}
      </p>
    </div>
  );
}

/** Show real per-source health, CPCB outage status, latency, calls, and quota bar. */
export default function SourcesPage() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [quota, setQuota] = useState<SourcesStatus['railQuota'] | null>(null);
  const [cpcbNote, setCpcbNote] = useState<string>('');

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const place = parsePlace(window.location.search);

    const departure = fetchHealth(signal).then(async (health) => {
      if (!health.ok || signal.aborted) return null;
      const input = health.dataMode === 'live'
        ? { ...DEPARTURE_SAMPLE_INPUT, routeSource: 'manual' as const, fogExtraMinutes: 0 }
        : DEPARTURE_SAMPLE_INPUT;
      const preview = await fetchDeparturePreview(input, signal);
      return preview.ok ? { source: preview.routeSource, received: new Date().toISOString() } : null;
    });

    Promise.all([
      fetchFogCurve(place.lat, place.lng, signal),
      fetchAirWindow(place.lat, place.lng, undefined, signal),
      fetchStations(place.cpcbCity, undefined, signal, String(place.lat), String(place.lng)),
      departure,
    ]).then(async ([weather, air, stations, route]) => {
      if (signal.aborted) return;
      const sourcesRes = await fetchSources(signal);
      if (signal.aborted) return;

      const mode = sourcesRes.ok ? sourcesRes.dataMode : weather.ok ? weather.dataMode : 'fixtures';
      const byName = new Map(
        (sourcesRes.ok ? sourcesRes.sources : []).map((s) => [s.source, s]),
      );
      if (sourcesRes.ok) setQuota(sourcesRes.railQuota);

      const cpcbHealth = byName.get('cpcb');
      const openaqHealth = byName.get('openaq');
      const servingOpenAq = stations.ok && stations.source === 'openaq';
      const cpcbEmpty = mode === 'live' && (
        (cpcbHealth && !cpcbHealth.ok) ||
        (stations.ok && (stations.source === 'openaq' || stations.source === 'unavailable'))
      );
      if (cpcbEmpty) {
        const reason = cpcbHealth?.lastErrorCode ?? (stations.ok ? stations.reason ?? 'no_records' : 'unavailable');
        setCpcbNote(
          servingOpenAq
            ? `CPCB feed is empty or unavailable (${reason}). ${place.label} is currently served by OpenAQ.`
            : `CPCB feed is empty or unavailable (${reason}).`,
        );
      } else {
        setCpcbNote('');
      }

      const weatherHealth = byName.get('open-meteo');
      const airHealth = byName.get('open-meteo-air');
      const railHealth = byName.get('railradar');
      const mapplsHealth = byName.get('mappls');
      const osrmHealth = byName.get('osrm');

      const makeRow = (
        id: string,
        name: string,
        provider: string,
        health: SourceHealth | undefined,
        extra: Partial<Row> = {},
      ): Row => {
        const st = statusBadge(health, mode, extra.badge);
        return {
          id,
          name,
          provider,
          health,
          badge: extra.badge ?? st.badge,
          tone: extra.tone ?? st.tone,
          fetched: extra.fetched ?? health?.lastSuccessAt ?? null,
          timeLabel: extra.timeLabel,
          note: extra.note,
        };
      };

      setRows([
        makeRow('railradar', 'Rail connections', 'RailRadar', railHealth, {
          badge: railHealth && !railHealth.ok ? 'Paused / Error' : railHealth?.lastSuccessAt ? 'Live' : 'On demand',
          tone: railHealth && !railHealth.ok ? 'blocked' : railHealth?.lastSuccessAt ? 'safe' : 'ice',
          note: 'Checked only when you submit a live train pair. Opening this page never spends RailRadar quota.',
        }),
        makeRow('cpcb', 'CPCB station feed', 'data.gov.in (CPCB)', cpcbHealth, {
          badge: cpcbEmpty ? 'Down / Empty' : cpcbHealth?.lastSuccessAt ? 'Live' : mode === 'fixtures' ? 'Demo fixture' : 'Not checked',
          tone: cpcbEmpty ? 'blocked' : cpcbHealth?.lastSuccessAt ? 'safe' : 'ice',
          note: cpcbEmpty
            ? `${describeError(cpcbHealth?.lastErrorCode ?? (stations.ok ? stations.reason ?? 'no_records' : null))}${servingOpenAq ? ' OpenAQ fallback is active.' : ''}`
            : mode === 'fixtures' ? 'Demo mode serves synthetic Patna stations.' : undefined,
        }),
        makeRow('openaq', 'OpenAQ station fallback', 'OpenAQ v3', openaqHealth, {
          badge: servingOpenAq ? 'Serving fallback' : openaqHealth && !openaqHealth.ok ? 'Error' : openaqHealth?.lastSuccessAt ? 'Live' : mode === 'fixtures' ? 'Demo fixture' : 'Standby',
          tone: servingOpenAq ? 'ember' : openaqHealth && !openaqHealth.ok ? 'blocked' : openaqHealth?.lastSuccessAt ? 'safe' : 'ice',
          note: servingOpenAq ? `Currently serving nearby station readings for ${place.label} while CPCB has no records.` : undefined,
        }),
        makeRow('open-meteo', weather.ok && weather.reading.assumed ? 'Simulated visibility' : 'Open-Meteo weather', 'open-meteo', weatherHealth, {
          badge: weather.ok && weather.reading.assumed ? 'Synthetic fog demo' : weather.ok && weather.dataMode === 'live' ? 'Live' : 'Demo fixture',
          tone: weather.ok && weather.reading.assumed ? 'ember' : weather.ok && weather.dataMode === 'live' ? 'safe' : 'ice',
          fetched: weather.ok ? weather.reading.fetchedAt : weatherHealth?.lastSuccessAt ?? null,
        }),
        makeRow('open-meteo-air', 'Open-Meteo Air Quality', air.ok ? air.source : 'open-meteo-air', airHealth, {
          badge: air.ok && !air.fetchedAt ? 'No forecast' : air.ok && air.dataMode === 'live' ? 'Live' : 'Demo fixture',
          tone: air.ok && !air.fetchedAt ? 'ember' : air.ok && air.dataMode === 'live' ? 'safe' : 'ice',
          fetched: air.ok ? air.fetchedAt : airHealth?.lastSuccessAt ?? null,
        }),
        makeRow('routes', 'Departure routes', 'Manual entry, Mappls or OSRM', mapplsHealth?.lastSuccessAt ? mapplsHealth : osrmHealth, {
          badge: route?.source === 'manual' ? 'Manual sample' : mode === 'fixtures' ? 'Demo fixture' : 'On demand',
          tone: 'ice',
          fetched: route?.received ?? null,
          timeLabel: 'Preview received',
          note: 'Mappls resolves once when saved; OSRM re-queries on scheduled checks.',
        }),
      ]);
    });
    return () => controller.abort();
  }, []);

  return (
    <main className="w-full">
      <WinterHeroShell variant="compact" className="space-y-4">
        <Link href="/" className={btnSecondaryClass}>
          <Icon name="back" />
          <span>Back to Today</span>
        </Link>
        <div className="flex items-start justify-between gap-6">
          <div className="space-y-1.5">
            <h1 className="type-h1">Where Foggy gets its data</h1>
            <p className="type-body max-w-2xl text-ink/85">
              Live status, latency, call counts, and RailRadar quota across every upstream source.
            </p>
          </div>
          <PixelLantern className="hidden h-12 w-12 shrink-0 sm:block" />
        </div>
      </WinterHeroShell>

      <div className={`${pageContainerClass} space-y-5 py-10`}>
        {cpcbNote && (
          <FrostCard tone="ember" className="space-y-1">
            <p className="type-label text-ember-ink">Feed status alert</p>
            <p className="type-body text-ink">{cpcbNote}</p>
          </FrostCard>
        )}

        {!rows ? (
          <Skeleton />
        ) : (
          <ul className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {rows.map((row) => (
              <li key={row.id}>
                <FrostCard tone={row.tone} className="space-y-2.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h2 className="type-h3">{row.name}</h2>
                    <span className={`type-small font-semibold ${row.tone === 'blocked' ? 'text-blocked' : row.tone === 'safe' ? 'text-safe' : 'text-accent'}`}>
                      {row.badge}
                    </span>
                  </div>
                  <p className="type-small text-text">Provider: {row.provider}</p>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 type-small text-muted">
                    <span>Latency: {row.health?.latencyMs !== null && row.health?.latencyMs !== undefined ? `${row.health.latencyMs} ms` : '—'}</span>
                    <span>Calls this month: {row.health?.callsThisMonth ?? 0}</span>
                  </div>
                  {row.id === 'railradar' && quota && <QuotaBar {...quota} />}
                  <p className="type-small text-muted">
                    {row.fetched
                      ? `${row.timeLabel ?? 'Last updated'}: ${formatIstDateTime(row.fetched)}`
                      : row.health?.lastErrorAt
                        ? `Last error: ${formatIstDateTime(row.health.lastErrorAt)} (${row.health.lastErrorCode ?? 'unknown'})`
                        : 'No update time reported yet.'}
                  </p>
                  {row.note && <p className="type-small text-muted">{row.note}</p>}
                </FrostCard>
              </li>
            ))}
          </ul>
        )}
        <FrostCard className="space-y-2">
          <h2 className="type-h3">Data credits &amp; engine notes</h2>
          <ul className="type-small space-y-2 text-muted">
            <li>
              <a className="underline" href="https://open-meteo.com/">Open-Meteo</a> supplies weather and air quality forecasts
              under <a className="underline" href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>.
            </li>
            <li><a className="underline" href="https://openaq.org/">OpenAQ</a> and its reporting partners supply station readings and hourly pollutant data.</li>
            <li><a className="underline" href="https://railradar.in/">RailRadar</a> supplies train delays, platform reports and arrival/departure predictions.</li>
            <li><a className="underline" href="https://www.data.gov.in/">data.gov.in</a> publishes CPCB station readings.</li>
            <li>All verdicts, margins, wake arithmetic, and rankings are computed by pure deterministic rules in <code>lambda/core/</code>. No LLM or Bedrock calls are used.</li>
          </ul>
        </FrostCard>
      </div>
    </main>
  );
}
