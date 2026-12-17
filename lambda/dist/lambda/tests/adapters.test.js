import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import { fetchCpcbStations, parseCpcbTimestampIst } from '../adapters/cpcb.js';
import { fetchOpenMeteoWeather } from '../adapters/openMeteo.js';
import { fetchTrainLive } from '../adapters/railRadar.js';
import { InMemoryQuotaStore, reserveRailRadarCall } from '../core/quota.js';
import { renderSharePng } from '../engine/share.js';
const FIXTURES_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../../../fixtures');
function makeFixtureCtx(overrides) {
    const mem = new Map();
    const quota = new InMemoryQuotaStore();
    const now = new Date('2026-12-17T19:13:00+05:30');
    return {
        mode: 'fixtures',
        now,
        secrets: { railRadarKey: '', dataGovKey: '', openAqKey: '', mapplsKey: '' },
        async cacheGet(pk, sk) {
            const hit = mem.get(`${pk}::${sk}`);
            return hit ? { value: hit.value, fetchedAt: hit.fetchedAt, stale: false } : null;
        },
        async cacheSet(pk, sk, value) {
            mem.set(`${pk}::${sk}`, { value, fetchedAt: now.toISOString() });
        },
        async readFixture(filename) {
            const raw = await readFile(resolve(FIXTURES_DIR, filename), 'utf8');
            return JSON.parse(raw);
        },
        async recordFixture() { },
        async emitMetric() { },
        async recordHealth() { },
        async reserveRailQuota() {
            return reserveRailRadarCall(quota, now);
        },
        async getRailQuotaUsed() {
            return { used: 0, limit: 500 };
        },
        ...overrides,
    };
}
describe('Adapters in fixture mode', () => {
    it('parses Open-Meteo 48h visibility curve, fog windows, and clearsAt', async () => {
        const ctx = makeFixtureCtx();
        const res = await fetchOpenMeteoWeather({ lat: 25.5941, lng: 85.1376, label: 'Patna' }, ctx);
        assert.ok(res.curve);
        assert.equal(res.curve.points.length, 48);
        assert.ok(res.curve.fogWindows.length >= 1);
        assert.equal(res.curve.clearsAt, '09:00');
        assert.equal(res.reading.source, 'fixture');
    });
    it('parses CPCB DD-MM-YYYY HH:mm:ss timestamps, computes Indian AQI, and excludes stale >3h stations', async () => {
        assert.equal(parseCpcbTimestampIst('17-12-2026 15:00:00'), '2026-12-17T15:00:00+05:30');
        const ctx = makeFixtureCtx();
        const res = await fetchCpcbStations({ lat: 25.6127, lng: 85.1376 }, ctx);
        assert.ok(res.stations.length >= 4);
        const danapur = res.stations.find((s) => s.name.includes('Danapur'));
        assert.ok(danapur);
        assert.equal(danapur.includedInRanking, true);
        assert.equal(danapur.dominantPollutant, 'PM2.5');
        assert.equal(danapur.aqiScale, 'CPCB');
        const muradpur = res.stations.find((s) => s.name.includes('Muradpur'));
        assert.ok(muradpur);
        assert.equal(muradpur.includedInRanking, false);
        assert.ok((muradpur.ageMinutes ?? 0) > 180);
        const annex = res.stations.find((s) => s.name.includes('Annex'));
        assert.ok(annex);
        assert.equal(annex.aqi.value, null);
        assert.equal(annex.aqi.note, 'not enough pollutants');
    });
    it('loads RailRadar live fixture data with train number and platform change', async () => {
        const ctx = makeFixtureCtx();
        const res = await fetchTrainLive('12309', '2026-12-17', ctx);
        assert.ok(res.data);
        assert.equal(res.data.trainNumber, '12309');
        assert.equal(res.data.delayMinutes, 38);
        const ddu = res.data.route.find((r) => r.stationCode === 'DDU');
        assert.equal(ddu?.platform, '4');
        assert.equal(ddu?.platformChangedFrom, '2');
    });
    it('renders a valid 1080x1350 PNG share card', () => {
        const buf = renderSharePng({
            headline: 'THIS CONNECTION DIES AT 22:53.',
            detailLine: '12309 TO 12393 AT DDU',
            place: 'MUGHALSARAI DDU',
            dateLabel: '2026-12-17',
            attribution: 'RAILRADAR UNOFFICIAL / OPEN-METEO CC-BY 4.0',
        });
        assert.equal(buf[0], 137);
        assert.equal(buf[1], 80);
        assert.equal(buf[2], 78);
        assert.equal(buf[3], 71);
        assert.ok(buf.length > 5000);
    });
});
