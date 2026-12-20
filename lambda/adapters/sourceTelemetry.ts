import type { SourceHealth, SourceName } from '../../packages/types/index.ts';

type TrackedSource = Exclude<SourceName, 'fixture'>;

const ALL_SOURCES: readonly TrackedSource[] = [
  'open-meteo',
  'open-meteo-air',
  'cpcb',
  'openaq',
  'railradar',
  'mappls',
  'osrm',
];

interface Entry {
  ok: boolean;
  lastSuccessAt: string | null;
  lastErrorAt: string | null;
  lastErrorCode: string | null;
  latencyMs: number | null;
  calls: number;
  month: string;
}

const currentMonth = (now = Date.now()) => new Date(now + 330 * 60000).toISOString().slice(0, 7);

export function railRadarBudget(): number {
  const raw = process.env.RAILRADAR_MONTHLY_BUDGET?.trim();
  if (raw && /^[1-9]\d{0,5}$/.test(raw)) return Number(raw);
  return 60;
}

const state = new Map<TrackedSource, Entry>();

function entryFor(source: TrackedSource, now = Date.now()): Entry {
  const month = currentMonth(now);
  const existing = state.get(source);
  if (existing && existing.month === month) return existing;
  const fresh: Entry = {
    ok: true,
    lastSuccessAt: null,
    lastErrorAt: null,
    lastErrorCode: null,
    latencyMs: null,
    calls: 0,
    month,
  };
  state.set(source, fresh);
  return fresh;
}

export function recordSourceSuccess(source: TrackedSource, latencyMs: number, countCall = true, now = Date.now()): void {
  const entry = entryFor(source, now);
  entry.ok = true;
  entry.lastSuccessAt = new Date(now).toISOString();
  entry.lastErrorCode = null;
  entry.latencyMs = Math.max(0, Math.round(latencyMs));
  if (countCall) entry.calls += 1;
}

export function recordSourceFailure(
  source: TrackedSource,
  errorCode: string,
  latencyMs: number | null = null,
  countCall = true,
  now = Date.now(),
): void {
  const entry = entryFor(source, now);
  entry.ok = false;
  entry.lastErrorAt = new Date(now).toISOString();
  entry.lastErrorCode = errorCode.slice(0, 64);
  if (latencyMs !== null) entry.latencyMs = Math.max(0, Math.round(latencyMs));
  if (countCall) entry.calls += 1;
}

export function resetSourceTelemetry(): void {
  state.clear();
}

export function snapshotSources(
  mode: 'live' | 'fixtures',
  railOverride?: { callsThisMonth: number; budget: number },
  now = Date.now(),
): SourceHealth[] {
  const budget = railOverride?.budget ?? railRadarBudget();
  return ALL_SOURCES.map((source) => {
    const entry = state.get(source);
    const active = entry && entry.month === currentMonth(now) ? entry : null;
    const isRail = source === 'railradar';
    const callsThisMonth = isRail
      ? Math.max(active?.calls ?? 0, railOverride?.callsThisMonth ?? 0)
      : (active?.calls ?? 0);
    return {
      source,
      ok: active ? active.ok : true,
      lastSuccessAt: active?.lastSuccessAt ?? null,
      lastErrorAt: active?.lastErrorAt ?? null,
      lastErrorCode: active?.lastErrorCode ?? null,
      latencyMs: active?.latencyMs ?? null,
      callsThisMonth,
      budget: isRail ? budget : null,
      mode,
    };
  });
}
