import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { computeAirWindow } from '../core/airWindow.js';
import { computeIndianAqi, computeSubIndex } from '../core/aqi.js';
import { computeConnectionVerdict } from '../core/connection.js';
import { fogMultiplier, toIstHHmm, visibilityToFogBand } from '../core/fogBand.js';
import { computeFoggyScore } from '../core/foggyScore.js';
import { InMemoryQuotaStore, reserveRailRadarCall } from '../core/quota.js';
import { computeWakePlan } from '../core/wake.js';
function makeLeg(overrides) {
    return {
        trainNumber: '12309',
        trainName: 'Rajendra Nagar Rajdhani',
        fromCode: 'PNBE',
        fromName: 'Patna Jn',
        toCode: 'DDU',
        toName: 'Pt. DD Upadhyaya Jn',
        scheduledDeparture: '2026-12-17T19:10:00+05:30',
        scheduledArrival: '2026-12-17T22:15:00+05:30',
        expectedArrival: '2026-12-17T22:25:00+05:30',
        delayMinutes: 10,
        delayKnown: true,
        platform: '4',
        platformChangedFrom: null,
        reliability: 'solid',
        lastReportAt: '2026-12-17T21:55:00+05:30',
        positionNote: '14 km before DDU',
        ...overrides,
    };
}
describe('visibilityToFogBand boundaries', () => {
    it('maps exact IMD boundary values accurately', () => {
        assert.equal(visibilityToFogBand(5000), 'clear');
        assert.equal(fogMultiplier('clear'), 1.0);
        assert.equal(visibilityToFogBand(4999), 'mist');
        assert.equal(visibilityToFogBand(1000), 'mist');
        assert.equal(fogMultiplier('mist'), 1.1);
        assert.equal(visibilityToFogBand(999), 'fog');
        assert.equal(visibilityToFogBand(500), 'fog');
        assert.equal(fogMultiplier('fog'), 1.3);
        assert.equal(visibilityToFogBand(499), 'moderate');
        assert.equal(visibilityToFogBand(200), 'moderate');
        assert.equal(fogMultiplier('moderate'), 1.5);
        assert.equal(visibilityToFogBand(199), 'dense');
        assert.equal(visibilityToFogBand(50), 'dense');
        assert.equal(fogMultiplier('dense'), 1.75);
        assert.equal(visibilityToFogBand(49), 'very_dense');
        assert.equal(fogMultiplier('very_dense'), 2.0);
    });
});
describe('computeFoggyScore', () => {
    it('computes bands and handles null AQI and calm wind penalty', () => {
        const clear = computeFoggyScore({ visibilityMeters: 6000, aqi: 40, windKph: 6 });
        assert.equal(clear.score, 100);
        assert.equal(clear.band, 'Clear run');
        const calmHazy = computeFoggyScore({ visibilityMeters: 2500, aqi: 180, windKph: 1.2 });
        // 100 - 12 (mist) - 10 (aqi<=200) - 8 (calm) = 70
        assert.equal(calmHazy.score, 70);
        assert.equal(calmHazy.band, 'Hazy');
        const denseShutIn = computeFoggyScore({ visibilityMeters: 40, aqi: 420, windKph: 0.5 });
        // 100 - 80 - 34 - 8 = -22 -> clamped to 0
        assert.equal(denseShutIn.score, 0);
        assert.equal(denseShutIn.band, 'Shut in');
        const nullAqi = computeFoggyScore({ visibilityMeters: 700, aqi: null, windKph: 4 });
        // 100 - 28 - 0 - 0 = 72
        assert.equal(nullAqi.score, 72);
    });
});
describe('computeConnectionVerdict', () => {
    const now = new Date('2026-12-17T21:58:00+05:30');
    it('returns safe verdict when margin is comfortably positive', () => {
        const res = computeConnectionVerdict({
            id: 'w1',
            leg1: makeLeg({ delayMinutes: 5, scheduledArrival: '2026-12-17T06:00:00+05:30' }),
            leg2: makeLeg({
                trainNumber: '22456',
                scheduledDeparture: '2026-12-17T07:10:00+05:30',
                scheduledArrival: '2026-12-17T11:30:00+05:30',
                delayMinutes: 0,
                delayKnown: true,
            }),
            interchange: { code: 'DDU', name: 'Pt. DD Upadhyaya Jn' },
            walkMinutes: 12,
            boardingBuffer: 12,
            histAvgDelayAtInterchange: 15,
            histAvgDelay2: 5,
            fogBandOnApproach: 'clear',
            backups: [],
            railLastReportAgeMinutes: 4,
            railStale: false,
            weatherStale: false,
            fogForecastFlat: true,
            now,
        });
        assert.equal(res.verdict, 'safe');
        assert.ok(res.probability >= 80);
        assert.match(res.verdictLine, /You'll make it, with \d+ minutes spare\./);
        assert.equal(res.reasons.length, 3);
    });
    it('returns tight verdict when probability is between 55 and 79', () => {
        const res = computeConnectionVerdict({
            id: 'w2',
            leg1: makeLeg({ delayMinutes: 20, scheduledArrival: '2026-12-17T06:30:00+05:30' }),
            leg2: makeLeg({
                trainNumber: '22456',
                scheduledDeparture: '2026-12-17T07:20:00+05:30',
                scheduledArrival: '2026-12-17T11:30:00+05:30',
                delayMinutes: 0,
                delayKnown: true,
            }),
            interchange: { code: 'DDU', name: 'Pt. DD Upadhyaya Jn' },
            walkMinutes: 12,
            boardingBuffer: 12,
            histAvgDelayAtInterchange: 20,
            histAvgDelay2: 5,
            fogBandOnApproach: 'clear',
            backups: [],
            railLastReportAgeMinutes: 5,
            railStale: false,
            weatherStale: false,
            fogForecastFlat: true,
            now,
        });
        assert.equal(res.verdict, 'tight');
        assert.ok(res.probability >= 55 && res.probability < 80);
        assert.equal(res.verdictLine, 'Tight. This connection dies at 06:56.');
    });
    it('returns blocked verdict with backup train when delay blows the margin', () => {
        const res = computeConnectionVerdict({
            id: 'w3',
            leg1: makeLeg({ delayMinutes: 40, scheduledArrival: '2026-12-17T06:30:00+05:30' }),
            leg2: makeLeg({
                trainNumber: '22456',
                scheduledDeparture: '2026-12-17T07:20:00+05:30',
                scheduledArrival: '2026-12-17T11:30:00+05:30',
                delayMinutes: 0,
                delayKnown: true,
            }),
            interchange: { code: 'DDU', name: 'Pt. DD Upadhyaya Jn' },
            walkMinutes: 12,
            boardingBuffer: 12,
            histAvgDelayAtInterchange: 20,
            histAvgDelay2: 5,
            fogBandOnApproach: 'moderate',
            backups: [
                {
                    trainNumber: '12393',
                    trainName: 'Sampoorna Kranti Exp',
                    departure: '2026-12-17T08:15:00+05:30',
                    arrival: '2026-12-17T12:40:00+05:30',
                    platform: '3',
                    arrivesLaterMinutes: 70,
                    note: 'same station, no change',
                },
            ],
            railLastReportAgeMinutes: 6,
            railStale: false,
            weatherStale: false,
            fogForecastFlat: false,
            now,
        });
        assert.equal(res.verdict, 'blocked');
        assert.ok(res.probability < 55);
        assert.equal(res.verdictLine, 'This connection dies at 06:56. Take the 12393 at 08:15.');
    });
    it('computes impossibleAt accurately across a midnight boundary', () => {
        const res = computeConnectionVerdict({
            id: 'w-midnight',
            leg1: makeLeg({
                scheduledArrival: '2026-12-17T23:30:00+05:30',
                delayMinutes: 10,
            }),
            leg2: makeLeg({
                trainNumber: '12423',
                scheduledDeparture: '2026-12-18T00:15:00+05:30',
                scheduledArrival: '2026-12-18T06:30:00+05:30',
                delayMinutes: 0,
                delayKnown: true,
            }),
            interchange: { code: 'DDU', name: 'Pt. DD Upadhyaya Jn' },
            walkMinutes: 12,
            boardingBuffer: 12,
            histAvgDelayAtInterchange: 10,
            histAvgDelay2: 0,
            fogBandOnApproach: 'clear',
            backups: [],
            railLastReportAgeMinutes: 2,
            railStale: false,
            weatherStale: false,
            fogForecastFlat: true,
            now,
        });
        // 00:15 on Dec 18 minus 24 minutes = 23:51 on Dec 17
        assert.equal(res.impossibleAt, '2026-12-17T23:51:00+05:30');
        assert.equal(toIstHHmm(res.impossibleAt), '23:51');
    });
});
describe('computeWakePlan', () => {
    it('moves wake time earlier when fog thickens and preserves exact arithmetic', () => {
        const now = new Date('2026-12-18T04:00:00+05:30');
        const clearWake = computeWakePlan({
            id: 'dep-1',
            label: 'Paper 2, 09:00',
            place: { lat: 25.6127, lng: 85.1376, label: 'Gandhi Maidan, Patna' },
            deadline: '2026-12-18T09:00:00+05:30',
            mode: 'car',
            osrmDurationSeconds: 1800, // 30 min base
            osrmFetchedAt: '2026-12-18T03:50:00+05:30',
            osrmStale: false,
            visibilityAtDeparture: {
                value: 6000,
                source: 'open-meteo',
                fetchedAt: '2026-12-18T03:50:00+05:30',
                validAt: '2026-12-18T08:00:00+05:30',
                stale: false,
            },
            hourlyPoints: [],
            clearsAt: '09:40',
            arrivalBuffer: 15,
            prepMinutes: 45,
            previousWakeBy: null,
            now,
        });
        // 09:00 - 30 - 15 - 45 = 07:30
        assert.equal(toIstHHmm(clearWake.leaveBy), '08:15');
        assert.equal(toIstHHmm(clearWake.wakeBy), '07:30');
        const denseFogWake = computeWakePlan({
            id: 'dep-1',
            label: 'Paper 2, 09:00',
            place: { lat: 25.6127, lng: 85.1376, label: 'Gandhi Maidan, Patna' },
            deadline: '2026-12-18T09:00:00+05:30',
            mode: 'car',
            osrmDurationSeconds: 1800,
            osrmFetchedAt: '2026-12-18T03:50:00+05:30',
            osrmStale: false,
            visibilityAtDeparture: {
                value: 150, // dense fog => 1.75x => 53 min
                source: 'open-meteo',
                fetchedAt: '2026-12-18T03:50:00+05:30',
                validAt: '2026-12-18T08:00:00+05:30',
                stale: false,
            },
            hourlyPoints: [],
            clearsAt: '09:40',
            arrivalBuffer: 15,
            prepMinutes: 45,
            previousWakeBy: clearWake.wakeBy,
            now,
        });
        assert.equal(denseFogWake.travelMinutes, 53);
        assert.equal(denseFogWake.fogExtraMinutes, 23);
        assert.equal(denseFogWake.deltaMinutes, -23);
        assert.equal(toIstHHmm(denseFogWake.wakeBy), '07:07');
    });
});
describe('CPCB Indian AQI breakpoints', () => {
    it('computes sub-indices at both ends of every band for PM2.5 and CO', () => {
        assert.equal(computeSubIndex('PM2.5', 0), 0);
        assert.equal(computeSubIndex('PM2.5', 30), 50);
        assert.equal(computeSubIndex('PM2.5', 31), 51);
        assert.equal(computeSubIndex('PM2.5', 60), 100);
        assert.equal(computeSubIndex('PM2.5', 61), 101);
        assert.equal(computeSubIndex('PM2.5', 90), 200);
        assert.equal(computeSubIndex('PM2.5', 91), 201);
        assert.equal(computeSubIndex('PM2.5', 120), 300);
        assert.equal(computeSubIndex('PM2.5', 121), 301);
        assert.equal(computeSubIndex('PM2.5', 250), 400);
        assert.equal(computeSubIndex('CO', 1), 50);
        assert.equal(computeSubIndex('CO', 2), 100);
        assert.equal(computeSubIndex('CO', 10), 200);
        assert.equal(computeSubIndex('CO', 17), 300);
        assert.equal(computeSubIndex('CO', 34), 400);
    });
    it('requires at least 3 pollutants including PM2.5 or PM10', () => {
        const tooFew = computeIndianAqi([
            { id: 'PM2.5', avg: 118 },
            { id: 'NO2', avg: 45 },
        ]);
        assert.equal(tooFew.aqi, null);
        assert.equal(tooFew.note, 'not enough pollutants');
        const noParticulate = computeIndianAqi([
            { id: 'NO2', avg: 45 },
            { id: 'SO2', avg: 20 },
            { id: 'CO', avg: 1.5 },
        ]);
        assert.equal(noParticulate.aqi, null);
        assert.equal(noParticulate.note, 'not enough pollutants');
        const valid = computeIndianAqi([
            { id: 'PM2.5', avg: 118 }, // ~293
            { id: 'PM10', avg: 192 }, // ~161
            { id: 'NO2', avg: 55 }, // ~68
        ]);
        assert.equal(valid.dominantPollutant, 'PM2.5');
        assert.equal(valid.band, 'Poor');
        assert.ok(valid.aqi !== null && valid.aqi > 250);
    });
});
describe('computeAirWindow and RailRadar quota guard', () => {
    it('excludes stale stations (>3h) from ranking while keeping them visible', () => {
        const now = new Date('2026-12-17T08:00:00+05:30');
        const stations = [
            {
                id: 'st-stale',
                name: 'Muradpur, Patna',
                city: 'Patna',
                lat: 25.62,
                lng: 85.15,
                distanceKm: 2.1,
                aqi: { value: 95, source: 'cpcb', fetchedAt: now.toISOString(), validAt: null, stale: true },
                aqiScale: 'CPCB',
                band: 'Satisfactory',
                dominantPollutant: 'PM2.5',
                pollutants: [],
                lastUpdate: '2026-12-17T04:00:00+05:30',
                ageMinutes: 240,
                includedInRanking: true,
            },
            {
                id: 'st-fresh',
                name: 'Danapur, Patna',
                city: 'Patna',
                lat: 25.63,
                lng: 85.05,
                distanceKm: 4.0,
                aqi: { value: 168, source: 'cpcb', fetchedAt: now.toISOString(), validAt: null, stale: false },
                aqiScale: 'CPCB',
                band: 'Moderate',
                dominantPollutant: 'PM2.5',
                pollutants: [],
                lastUpdate: '2026-12-17T07:48:00+05:30',
                ageMinutes: 12,
                includedInRanking: true,
            },
        ];
        const windowRes = computeAirWindow({
            place: { lat: 25.61, lng: 85.13, label: 'Patna' },
            durationMinutes: 90,
            activity: 'fielding',
            stations,
            hourlySeries: [
                { t: '2026-12-17T09:00:00+05:30', usAqi: 180, visibilityMeters: 900, windKph: 4 },
                { t: '2026-12-17T11:00:00+05:30', usAqi: 140, visibilityMeters: 2500, windKph: 9 },
            ],
            now,
        });
        assert.equal(windowRes.stations[0].includedInRanking, false);
        assert.equal(windowRes.stations[1].includedInRanking, true);
        assert.equal(windowRes.slots.length, 3);
        assert.match(windowRes.caveat, /Based on 2 stations within 8 km, 1 fresh\./);
    });
    it('blocks RailRadar calls once the 460 monthly guard is reached', async () => {
        const now = new Date('2026-12-17T08:00:00+05:30');
        const store = new InMemoryQuotaStore({ 'QUOTA#RAILRADAR#2026-12': 459 });
        const okCall = await reserveRailRadarCall(store, now);
        assert.equal(okCall.allowed, true);
        assert.equal(okCall.used, 460);
        const blockedCall = await reserveRailRadarCall(store, now);
        assert.equal(blockedCall.allowed, false);
        assert.equal(blockedCall.used, 460);
    });
});
