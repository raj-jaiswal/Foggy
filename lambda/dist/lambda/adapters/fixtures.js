import { toIstIso } from '../core/fogBand.js';
const PROVIDER_TIMEOUT_MS = 4000;
const RETRY_BACKOFF_MS = 300;
async function sleep(ms) {
    await new Promise((r) => setTimeout(r, ms));
}
/**
 * Performs an HTTP fetch with a 4s timeout and one 300ms retry on network/5xx errors.
 * Never throws raw provider errors upward.
 */
export async function fetchWithRetry(url, init) {
    const start = Date.now();
    for (let attempt = 0; attempt < 2; attempt++) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), PROVIDER_TIMEOUT_MS);
        try {
            const res = await fetch(url, { ...init, signal: controller.signal });
            clearTimeout(timer);
            const text = await res.text();
            let json = null;
            try {
                json = text ? JSON.parse(text) : null;
            }
            catch {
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
        }
        catch {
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
export function makeNullReading(source, now, note, stale = true) {
    return {
        value: null,
        source,
        fetchedAt: toIstIso(now),
        validAt: null,
        stale,
        note,
    };
}
export function haversineKm(lat1, lng1, lat2, lng2) {
    const toRad = (deg) => (deg * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a = Math.sin(dLat / 2) ** 2 +
        Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
