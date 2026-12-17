import { toIstIso } from '../core/fogBand.js';
import type { Reading, SourceHealth, SourceName } from '../core/types.js';

export interface AdapterSecrets {
  railRadarKey: string;
  dataGovKey: string;
  openAqKey: string;
  mapplsKey: string;
}

export interface AdapterContext {
  mode: 'live' | 'fixtures';
  now: Date;
  secrets: AdapterSecrets;
  cacheGet<T>(
    pk: string,
    sk: string,
    freshWithinMs: number
  ): Promise<{ value: T; fetchedAt: string; stale: boolean } | null>;
  cacheSet<T>(
    pk: string,
    sk: string,
    value: T,
    ttlSeconds: number | null
  ): Promise<void>;
  readFixture<T>(filename: string, source: SourceName): Promise<T | null>;
  recordFixture(source: SourceName, url: string, body: unknown): Promise<void>;
  emitMetric(input: {
    source: SourceName;
    latencyMs: number;
    ok: boolean;
    railQuotaUsed?: number;
  }): Promise<void>;
  recordHealth(
    health: Partial<SourceHealth> & { source: SourceName }
  ): Promise<void>;
  reserveRailQuota(): Promise<{ allowed: boolean; used: number; limit: number }>;
  getRailQuotaUsed(): Promise<{ used: number; limit: number }>;
  onSourceTrace?: (entry: {
    name: SourceName;
    ms: number;
    cached: boolean;
    ok: boolean;
  }) => void;
}

export interface HttpResponse {
  ok: boolean;
  status: number;
  json: unknown;
  latencyMs: number;
}

const PROVIDER_TIMEOUT_MS = 4000;
const RETRY_BACKOFF_MS = 300;

async function sleep(ms: number): Promise<void> {
  await new Promise((r) => setTimeout(r, ms));
}

/**
 * Performs an HTTP fetch with a 4s timeout and one 300ms retry on network/5xx errors.
 * Never throws raw provider errors upward.
 */
export async function fetchWithRetry(
  url: string,
  init?: RequestInit
): Promise<HttpResponse> {
  const start = Date.now();
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), PROVIDER_TIMEOUT_MS);
    try {
      const res = await fetch(url, { ...init, signal: controller.signal });
      clearTimeout(timer);
      const text = await res.text();
      let json: unknown = null;
      try {
        json = text ? JSON.parse(text) : null;
      } catch {
        json = { rawText: text.slice(0, 200) };
      }
      if (res.status >= 500 && attempt === 0) {
        await sleep(RETRY_BACKOFF_MS);
        continue;
      }
      return {
        ok: res.ok,
        status: res.status,
        json,
        latencyMs: Date.now() - start,
      };
    } catch {
      clearTimeout(timer);
      if (attempt === 0) {
        await sleep(RETRY_BACKOFF_MS);
        continue;
      }
      return {
        ok: false,
        status: 504,
        json: { error: { code: 'SOURCE_TIMEOUT', message: 'Upstream timed out' } },
        latencyMs: Date.now() - start,
      };
    }
  }
  return {
    ok: false,
    status: 504,
    json: null,
    latencyMs: Date.now() - start,
  };
}

export function makeNullReading<T>(
  source: SourceName,
  now: Date,
  note: string,
  stale = true
): Reading<T> {
  return {
    value: null,
    source,
    fetchedAt: toIstIso(now),
    validAt: null,
    stale,
    note,
  };
}

export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
