import { createHash } from 'node:crypto';
import type { SourceName } from './types.js';

export interface SourceLogEntry {
  name: SourceName;
  ms: number;
  cached: boolean;
  ok: boolean;
}

export interface RequestLog {
  route: string;
  deviceIdHash: string;
  sources: SourceLogEntry[];
  durationMs: number;
}

export function hashDeviceId(deviceId: string): string {
  return createHash('sha256').update(deviceId || 'anonymous').digest('hex').slice(0, 12);
}

/** Emits a single structured JSON log line per request with no keys or personal data. */
export function emitRequestLog(entry: {
  route: string;
  deviceId: string;
  sources: SourceLogEntry[];
  durationMs: number;
}): void {
  const payload: RequestLog = {
    route: entry.route,
    deviceIdHash: hashDeviceId(entry.deviceId),
    sources: entry.sources,
    durationMs: Math.round(entry.durationMs),
  };
  process.stdout.write(`${JSON.stringify(payload)}\n`);
}
