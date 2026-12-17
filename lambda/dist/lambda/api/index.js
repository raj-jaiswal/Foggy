import { sendFoggyEmail, scheduleOneOffWake } from '../core/cache.js';
import { FoggyAppError } from '../core/errors.js';
import { toIstHHmm, toIstIso } from '../core/fogBand.js';
import { emitRequestLog } from '../core/log.js';
import { buildAirStations, buildAirWindow, buildFogCurvePayload, buildSourcesPayload, buildStationDetail, buildTodayPayload, createAdapterContext, createConnectionWatch, createDepartureWatch, DEFAULT_PATNA_PLACE, deleteAllUserData, detectInterchanges, evaluateDepartureWatch, generateIcsForWake, getAlternativesForWatch, getUserSettings, getWatchDetail, listUserWatches, saveUserSettings, searchPlaces, searchRailTrainsOrStations, switchWatchLeg2, } from '../engine/orchestrator.js';
import { renderAndUploadShareCard } from '../engine/share.js';
function jsonResponse(statusCode, body, extraHeaders) {
    return {
        statusCode,
        headers: {
            'content-type': 'application/json; charset=utf-8',
            'cache-control': 'no-store',
            ...extraHeaders,
        },
        body: JSON.stringify(body),
    };
}
function parseBody(raw) {
    if (!raw)
        return {};
    try {
        return JSON.parse(raw);
    }
    catch {
        throw new FoggyAppError('BAD_INPUT', 'Request body must be valid JSON.');
    }
}
function parsePlace(q) {
    const lat = Number(q.lat);
    const lng = Number(q.lng);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
        return {
            lat,
            lng,
            label: q.label?.trim() || `${lat.toFixed(2)}, ${lng.toFixed(2)}`,
        };
    }
    return DEFAULT_PATNA_PLACE;
}
export async function handler(event) {
    const started = Date.now();
    const method = event.requestContext?.http?.method || 'GET';
    const rawPath = event.rawPath || '/';
    const query = event.queryStringParameters ?? {};
    const headers = event.headers ?? {};
    const deviceId = headers['x-foggy-device'] || query.deviceId || 'anonymous-device';
    const demoHeader = headers['x-foggy-demo'] || query.demo;
    const modeOverride = demoHeader === '1' || demoHeader === 'true'
        ? 'fixtures'
        : demoHeader === '0' || demoHeader === 'false'
            ? 'live'
            : undefined;
    const sources = [];
    const ctx = await createAdapterContext({
        modeOverride,
        onSourceTrace: (entry) => sources.push(entry),
    });
    try {
        if (method === 'OPTIONS') {
            return { statusCode: 204, body: '' };
        }
        if (method === 'GET' && rawPath === '/health') {
            const place = parsePlace(query);
            const { fetchOpenMeteoWeather } = await import('../adapters/openMeteo.js');
            const { fetchOpenMeteoAir } = await import('../adapters/openMeteoAir.js');
            const { fetchOsrmRoute } = await import('../adapters/osrm.js');
            const [wx, air, osrm] = await Promise.all([
                fetchOpenMeteoWeather(place, ctx),
                fetchOpenMeteoAir(place, ctx),
                fetchOsrmRoute({ fromLat: 25.5882, fromLng: 85.0442, toLat: place.lat, toLng: place.lng }, ctx),
            ]);
            return jsonResponse(200, {
                ok: true,
                mode: ctx.mode,
                timestamp: toIstIso(ctx.now),
                sources: {
                    openMeteo: wx.reading.value !== null,
                    openMeteoAir: air.reading.value !== null,
                    osrm: osrm.durationSeconds !== null,
                },
            });
        }
        if (method === 'GET' && rawPath === '/today') {
            const settings = await getUserSettings(deviceId);
            const place = query.lat ? parsePlace(query) : (settings.homePlace ?? DEFAULT_PATNA_PLACE);
            const data = await buildTodayPayload(place, deviceId, ctx);
            return jsonResponse(200, { ok: true, ...data });
        }
        if (method === 'GET' && rawPath === '/fog/curve') {
            const place = parsePlace(query);
            const data = await buildFogCurvePayload(place, deviceId, ctx);
            return jsonResponse(200, { ok: true, ...data });
        }
        if (method === 'GET' && rawPath === '/places/search') {
            const places = await searchPlaces(query.q || '', ctx);
            return jsonResponse(200, { ok: true, places });
        }
        if (method === 'GET' && rawPath === '/rail/search') {
            const q = (query.q || '').trim();
            if (q.length < 2) {
                return jsonResponse(200, { ok: true, trains: [], stations: [] });
            }
            const hits = await searchRailTrainsOrStations(q, ctx);
            return jsonResponse(200, { ok: true, ...hits });
        }
        if (method === 'GET' && rawPath === '/rail/interchanges') {
            const train1 = (query.train1 || '').trim();
            const train2 = (query.train2 || '').trim();
            const date = query.date || toIstIso(ctx.now).slice(0, 10);
            if (!train1 || !train2) {
                throw new FoggyAppError('BAD_INPUT', 'Both train1 and train2 are required.');
            }
            const interchanges = await detectInterchanges(train1, train2, date, ctx);
            return jsonResponse(200, { ok: true, interchanges });
        }
        if (method === 'GET' && rawPath === '/watches') {
            const watches = await listUserWatches(deviceId);
            return jsonResponse(200, { ok: true, watches });
        }
        if (method === 'POST' && rawPath === '/watches/connection') {
            const body = parseBody(event.body);
            if (!body.train1Number || !body.train2Number || !body.journeyDate) {
                throw new FoggyAppError('BAD_INPUT', 'train1Number, train2Number, and journeyDate are required.');
            }
            const watch = await createConnectionWatch({
                deviceId,
                train1Number: body.train1Number.trim(),
                train2Number: body.train2Number.trim(),
                journeyDate: body.journeyDate.trim(),
                interchangeCode: body.interchangeCode?.trim(),
                walkMinutes: Number(body.walkMinutes ?? 12),
                boardingBuffer: Number(body.boardingBuffer ?? 12),
            }, ctx);
            return jsonResponse(201, { ok: true, watch });
        }
        if (method === 'POST' && rawPath === '/watches/departure/preview') {
            const body = parseBody(event.body);
            const settings = await getUserSettings(deviceId);
            const plan = await evaluateDepartureWatch({
                id: 'preview',
                label: body.label || 'Morning departure',
                place: body.place ?? DEFAULT_PATNA_PLACE,
                originPlace: body.originPlace ??
                    settings.homePlace ?? { lat: 25.5882, lng: 85.0442, label: 'Danapur, Patna' },
                deadline: body.deadline || toIstIso(ctx.now.getTime() + 12 * 3_600_000),
                mode: body.mode ?? 'car',
                arrivalBuffer: Number(body.arrivalBuffer ?? 10),
                prepMinutes: Number(body.prepMinutes ?? settings.prepMinutes),
                previousWakeBy: null,
            }, ctx);
            return jsonResponse(200, { ok: true, plan });
        }
        if (method === 'POST' && rawPath === '/watches/departure') {
            const body = parseBody(event.body);
            if (!body.label || !body.deadline || !body.place) {
                throw new FoggyAppError('BAD_INPUT', 'label, place, and deadline are required.');
            }
            const settings = await getUserSettings(deviceId);
            const watch = await createDepartureWatch({
                deviceId,
                label: body.label.trim(),
                place: body.place,
                originPlace: body.originPlace ??
                    settings.homePlace ?? { lat: 25.5882, lng: 85.0442, label: 'Danapur, Patna' },
                deadline: body.deadline,
                mode: body.mode ?? 'car',
                arrivalBuffer: Number(body.arrivalBuffer ?? 10),
                prepMinutes: Number(body.prepMinutes ?? settings.prepMinutes),
            }, ctx);
            return jsonResponse(201, { ok: true, watch });
        }
        // Dynamic /watches/:id routes
        const watchMatch = rawPath.match(/^\/watches\/([^/]+?)(?:\/(refresh|alternatives|switch|alert|wake|wake\/send-friend|ics|share))?$/);
        if (watchMatch) {
            const watchId = decodeURIComponent(watchMatch[1]);
            const action = watchMatch[2] || '';
            if (method === 'GET' && !action) {
                const watch = await getWatchDetail(watchId, deviceId, ctx);
                return jsonResponse(200, { ok: true, watch });
            }
            if (method === 'POST' && action === 'refresh') {
                const watch = await getWatchDetail(watchId, deviceId, ctx);
                return jsonResponse(200, { ok: true, watch });
            }
            if (method === 'GET' && action === 'alternatives') {
                const alts = await getAlternativesForWatch(watchId, deviceId, ctx);
                return jsonResponse(200, { ok: true, ...alts });
            }
            if (method === 'POST' && action === 'switch') {
                const body = parseBody(event.body);
                if (!body.trainNumber) {
                    throw new FoggyAppError('BAD_INPUT', 'trainNumber is required.');
                }
                const watch = await switchWatchLeg2(watchId, body.trainNumber, deviceId, ctx);
                return jsonResponse(200, { ok: true, watch });
            }
            if (method === 'POST' && action === 'alert') {
                const body = parseBody(event.body);
                const detail = await getWatchDetail(watchId, deviceId, ctx);
                if (detail.kind === 'connection') {
                    const { getItem, putItem } = await import('../core/cache.js');
                    const stored = await getItem(`USER#${deviceId}`, `WATCH#${watchId}`);
                    if (stored) {
                        stored.notifyOnFlip = Boolean(body.enabled);
                        await putItem(`USER#${deviceId}`, `WATCH#${watchId}`, stored);
                    }
                    detail.notifyOnFlip = Boolean(body.enabled);
                }
                return jsonResponse(200, { ok: true, watch: detail });
            }
            if (method === 'GET' && action === 'wake') {
                const watch = await getWatchDetail(watchId, deviceId, ctx);
                return jsonResponse(200, { ok: true, watch });
            }
            if (method === 'POST' && action === 'wake/send-friend') {
                const body = parseBody(event.body);
                if (!body.email)
                    throw new FoggyAppError('BAD_INPUT', 'Friend email is required.');
                const watch = await getWatchDetail(watchId, deviceId, ctx);
                if (watch.kind !== 'departure') {
                    throw new FoggyAppError('BAD_INPUT', 'Not a departure watch.');
                }
                const sent = await sendFoggyEmail({
                    to: body.email,
                    subject: `${watch.label}: waking at ${toIstHHmm(watch.wakeBy)}`,
                    bodyText: `Wake at ${toIstHHmm(watch.wakeBy)}, leaving for ${watch.place.label} by ${toIstHHmm(watch.leaveBy)}.\n`,
                });
                return jsonResponse(200, { ok: true, sent });
            }
            if (method === 'GET' && action === 'ics') {
                const watch = await getWatchDetail(watchId, deviceId, ctx);
                if (watch.kind !== 'departure') {
                    throw new FoggyAppError('BAD_INPUT', 'ICS is for departure watches.');
                }
                const ics = generateIcsForWake(watch);
                return {
                    statusCode: 200,
                    headers: {
                        'content-type': 'text/calendar; charset=utf-8',
                        'content-disposition': `attachment; filename="foggy-${watch.id}.ics"`,
                    },
                    body: ics,
                };
            }
            if (method === 'POST' && action === 'share') {
                const watch = await getWatchDetail(watchId, deviceId, ctx);
                const res = watch.kind === 'connection'
                    ? await renderAndUploadShareCard({
                        watchId: watch.id,
                        headline: watch.verdictLine,
                        detailLine: `${watch.leg1.trainNumber} TO ${watch.leg2.trainNumber} AT ${watch.interchange.code}`,
                        place: watch.interchange.name,
                        dateLabel: watch.journeyDate,
                        attribution: 'RAILRADAR UNOFFICIAL / OPEN-METEO CC-BY 4.0',
                    })
                    : await renderAndUploadShareCard({
                        watchId: watch.id,
                        headline: `WAKE AT ${toIstHHmm(watch.wakeBy)}`,
                        detailLine: `LEAVE BY ${toIstHHmm(watch.leaveBy)} / ${watch.travelMinutes} MIN DRIVE`,
                        place: watch.place.label,
                        dateLabel: watch.deadline.slice(0, 10),
                        attribution: 'OPEN-METEO CC-BY 4.0 / OSRM',
                    });
                return jsonResponse(200, { ok: true, ...res });
            }
        }
        if (method === 'GET' && rawPath === '/air/stations') {
            const place = parsePlace(query);
            const data = await buildAirStations(place, ctx);
            return jsonResponse(200, { ok: true, ...data });
        }
        if (method === 'GET' && rawPath === '/air/window') {
            const place = parsePlace(query);
            const activity = query.activity === 'batting' || query.activity === 'running'
                ? query.activity
                : 'fielding';
            const duration = Math.min(180, Math.max(30, Number(query.duration || 90)));
            const data = await buildAirWindow(place, activity, duration, ctx);
            return jsonResponse(200, { ok: true, ...data });
        }
        if (method === 'POST' && rawPath === '/air/window/remind') {
            const body = parseBody(event.body);
            if (!body.slotStart) {
                throw new FoggyAppError('BAD_INPUT', 'slotStart is required.');
            }
            const lead = Number(body.leadMinutes ?? 20);
            const fireMs = new Date(body.slotStart).getTime() - lead * 60_000;
            const fireIso = toIstIso(Math.max(ctx.now.getTime() + 60_000, fireMs));
            const scheduled = await scheduleOneOffWake({
                scheduleName: `foggy-air-${deviceId.slice(0, 8)}-${Date.now()}`,
                fireAtIstIso: fireIso,
                payload: {
                    type: 'air_window_reminder',
                    deviceId,
                    placeLabel: body.placeLabel ?? 'your place',
                    slotStart: body.slotStart,
                    slotEnd: body.slotEnd,
                    aqi: body.aqi,
                },
            });
            return jsonResponse(200, {
                ok: true,
                scheduled,
                remindAt: fireIso,
            });
        }
        const stationMatch = rawPath.match(/^\/air\/station\/([^/]+)$/);
        if (method === 'GET' && stationMatch) {
            const stationId = decodeURIComponent(stationMatch[1]);
            const place = parsePlace(query);
            const data = await buildStationDetail(stationId, place, ctx);
            return jsonResponse(200, { ok: true, ...data });
        }
        if (method === 'GET' && rawPath === '/settings') {
            const settings = await getUserSettings(deviceId);
            return jsonResponse(200, { ok: true, settings });
        }
        if (method === 'PUT' && rawPath === '/settings') {
            const body = parseBody(event.body);
            const settings = await saveUserSettings(deviceId, body);
            return jsonResponse(200, { ok: true, settings });
        }
        if (method === 'DELETE' && rawPath === '/settings') {
            await deleteAllUserData(deviceId);
            return jsonResponse(200, { ok: true, deleted: true });
        }
        if (method === 'GET' && rawPath === '/sources') {
            const data = await buildSourcesPayload(ctx);
            return jsonResponse(200, { ok: true, ...data });
        }
        throw new FoggyAppError('NOT_FOUND', `Route ${method} ${rawPath} not found.`);
    }
    catch (err) {
        if (err instanceof FoggyAppError) {
            return jsonResponse(err.httpStatus, err.toApiError());
        }
        const fallback = new FoggyAppError('INTERNAL', 'Unexpected server error while evaluating your morning.');
        return jsonResponse(500, fallback.toApiError());
    }
    finally {
        emitRequestLog({
            route: `${method} ${rawPath}`,
            deviceId,
            sources,
            durationMs: Date.now() - started,
        });
    }
}
