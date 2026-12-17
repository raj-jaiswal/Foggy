import { createHash } from 'node:crypto';
export function hashDeviceId(deviceId) {
    return createHash('sha256').update(deviceId || 'anonymous').digest('hex').slice(0, 12);
}
/** Emits a single structured JSON log line per request with no keys or personal data. */
export function emitRequestLog(entry) {
    const payload = {
        route: entry.route,
        deviceIdHash: hashDeviceId(entry.deviceId),
        sources: entry.sources,
        durationMs: Math.round(entry.durationMs),
    };
    process.stdout.write(`${JSON.stringify(payload)}\n`);
}
