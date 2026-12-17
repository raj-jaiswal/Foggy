import { createHash } from 'node:crypto';
import { toIstIso } from '../core/fogBand.js';
import { fetchWithRetry, haversineKm, makeNullReading } from './fixtures.js';
const TRAVEL_FRESH_MS = 24 * 3_600_000;
const TRAVEL_TTL_SEC = 6 * 3600;
export async function fetchOsrmRoute(input, ctx) {
    const hashInput = `${input.fromLat.toFixed(3)},${input.fromLng.toFixed(3)}->${input.toLat.toFixed(3)},${input.toLng.toFixed(3)}`;
    const hash = createHash('sha1').update(hashInput).digest('hex').slice(0, 12);
    const pk = `CACHE#ROUTE#${hash}`;
    const sk = 'ROUTE';
    if (ctx.mode === 'fixtures') {
        const fixture = await ctx.readFixture('osrm-route.json', 'osrm');
        if (fixture?.routes?.[0]) {
            const r = fixture.routes[0];
            ctx.onSourceTrace?.({ name: 'osrm', ms: 2, cached: true, ok: true });
            return {
                durationSeconds: Math.round(r.duration),
                distanceMeters: Math.round(r.distance),
                reading: {
                    value: Math.round(r.duration),
                    source: 'fixture',
                    fetchedAt: toIstIso(ctx.now),
                    validAt: toIstIso(ctx.now),
                    stale: false,
                },
            };
        }
    }
    const cached = await ctx.cacheGet(pk, sk, TRAVEL_FRESH_MS);
    if (cached && !cached.stale && cached.value.routes?.[0]) {
        const r = cached.value.routes[0];
        ctx.onSourceTrace?.({ name: 'osrm', ms: 3, cached: true, ok: true });
        return {
            durationSeconds: Math.round(r.duration),
            distanceMeters: Math.round(r.distance),
            reading: {
                value: Math.round(r.duration),
                source: 'osrm',
                fetchedAt: cached.fetchedAt,
                validAt: cached.fetchedAt,
                stale: false,
            },
        };
    }
    // OSRM uses longitude first!
    const url = `https://router.project-osrm.org/route/v1/driving/` +
        `${input.fromLng},${input.fromLat};${input.toLng},${input.toLat}?overview=false&alternatives=true`;
    const res = await fetchWithRetry(url);
    const body = res.json;
    if (res.ok && body?.routes?.[0]) {
        const r = body.routes[0];
        const nowIso = toIstIso(ctx.now);
        await ctx.cacheSet(pk, sk, body, TRAVEL_TTL_SEC);
        await ctx.recordFixture('osrm', url, body);
        await ctx.emitMetric({ source: 'osrm', latencyMs: res.latencyMs, ok: true });
        await ctx.recordHealth({
            source: 'osrm',
            ok: true,
            lastSuccessAt: nowIso,
            latencyMs: res.latencyMs,
            mode: 'live',
        });
        ctx.onSourceTrace?.({ name: 'osrm', ms: res.latencyMs, cached: false, ok: true });
        return {
            durationSeconds: Math.round(r.duration),
            distanceMeters: Math.round(r.distance),
            reading: {
                value: Math.round(r.duration),
                source: 'osrm',
                fetchedAt: nowIso,
                validAt: nowIso,
                stale: false,
            },
        };
    }
    await ctx.emitMetric({ source: 'osrm', latencyMs: res.latencyMs, ok: false });
    await ctx.recordHealth({
        source: 'osrm',
        ok: false,
        lastErrorAt: toIstIso(ctx.now),
        lastErrorCode: `HTTP_${res.status}`,
        latencyMs: res.latencyMs,
        mode: 'live',
    });
    ctx.onSourceTrace?.({ name: 'osrm', ms: res.latencyMs, cached: false, ok: false });
    if (cached?.value.routes?.[0]) {
        const r = cached.value.routes[0];
        return {
            durationSeconds: Math.round(r.duration),
            distanceMeters: Math.round(r.distance),
            reading: {
                value: Math.round(r.duration),
                source: 'osrm',
                fetchedAt: cached.fetchedAt,
                validAt: cached.fetchedAt,
                stale: true,
            },
        };
    }
    // Straight-line free-flow fallback only if OSRM and cache both fail, clearly marked stale
    const distKm = Math.max(1, haversineKm(input.fromLat, input.fromLng, input.toLat, input.toLng));
    const estSec = Math.round((distKm * 1.3 / 28) * 3600);
    return {
        durationSeconds: estSec,
        distanceMeters: Math.round(distKm * 1300),
        reading: makeNullReading('osrm', ctx.now, 'OSRM unavailable, estimated from distance', true),
    };
}
