import { getItem, putItem, sendFoggyEmail } from '../core/cache.js';
import { toIstHHmm, toIstIso } from '../core/fogBand.js';
import { emitRequestLog } from '../core/log.js';
import type { WakeHistoryEntry } from '../core/types.js';
import {
  createAdapterContext,
  evaluateDepartureWatch,
  getUserSettings,
  type StoredDepartureWatch,
} from './orchestrator.js';

export interface WakeScheduleEvent {
  type: 'departure_recheck' | 'air_window_reminder';
  watchId?: string;
  deviceId: string;
  reason?: string;
  slotStart?: string;
  slotEnd?: string;
  placeLabel?: string;
  aqi?: number;
}

/**
 * EventBridge Scheduler one-off target for T-90, T-60, wake-time emails, and air-window reminders.
 */
export async function handler(event: WakeScheduleEvent): Promise<{ ok: boolean }> {
  const start = Date.now();
  const sources: { name: 'open-meteo' | 'open-meteo-air' | 'railradar' | 'cpcb' | 'openaq' | 'mappls' | 'osrm' | 'fixture'; ms: number; cached: boolean; ok: boolean }[] = [];
  const ctx = await createAdapterContext({
    onSourceTrace: (entry) => sources.push(entry),
  });

  const settings = await getUserSettings(event.deviceId);

  if (event.type === 'air_window_reminder') {
    if (settings.email) {
      await sendFoggyEmail({
        to: settings.email,
        subject: `Air window in 20 minutes at ${event.placeLabel ?? 'your place'}`,
        bodyText: `Your cleanest 90-minute outdoor window starts at ${event.slotStart ? toIstHHmm(event.slotStart) : 'soon'} (AQI ${event.aqi ?? 'unavailable'}).\n`,
      });
    }
    emitRequestLog({
      route: 'scheduler/air-reminder',
      deviceId: event.deviceId,
      sources,
      durationMs: Date.now() - start,
    });
    return { ok: true };
  }

  if (!event.watchId) return { ok: false };

  const watch = await getItem<StoredDepartureWatch & Record<string, unknown>>(
    `USER#${event.deviceId}`,
    `WATCH#${event.watchId}`
  );
  if (!watch || watch.kind !== 'departure') {
    return { ok: false };
  }

  const evaluated = await evaluateDepartureWatch(
    {
      id: watch.id,
      label: watch.label,
      place: watch.place,
      originPlace: watch.originPlace,
      deadline: watch.deadline,
      mode: watch.mode,
      arrivalBuffer: watch.arrivalBuffer,
      prepMinutes: watch.prepMinutes,
      previousWakeBy: watch.previousWakeBy,
    },
    ctx
  );

  const nowIso = toIstIso(ctx.now);
  const delta = evaluated.deltaMinutes ?? 0;
  const entry: WakeHistoryEntry = {
    checkedAt: nowIso,
    wakeBy: evaluated.wakeBy,
    leaveBy: evaluated.leaveBy,
    deltaMinutes: evaluated.deltaMinutes,
    visibilityMeters: evaluated.visibilityAtDeparture.value,
    note:
      Math.abs(delta) >= settings.wakeChangeThresholdMinutes
        ? `${event.reason ?? 'Re-check'}: moved ${Math.abs(delta)} minutes ${delta < 0 ? 'earlier' : 'later'}`
        : `${event.reason ?? 'Re-check'}: wake time unchanged`,
  };

  await putItem(
    `WATCH#${watch.id}`,
    `STATE#${nowIso}`,
    entry as unknown as Record<string, unknown>,
    30 * 86_400,
    ctx.now
  );

  watch.previousWakeBy = evaluated.wakeBy;
  watch.notifySent = true;
  if (Math.abs(delta) >= settings.wakeChangeThresholdMinutes) {
    watch.unopenedAlert = true;
  }
  watch.updatedAt = nowIso;
  await putItem(`USER#${event.deviceId}`, `WATCH#${watch.id}`, watch as unknown as Record<string, unknown>);

  if (settings.email) {
    await sendFoggyEmail({
      to: settings.email,
      subject: `${watch.label}: wake at ${toIstHHmm(evaluated.wakeBy)}, leave by ${toIstHHmm(evaluated.leaveBy)}`,
      bodyText: [
        `Wake at ${toIstHHmm(evaluated.wakeBy)}. Leave by ${toIstHHmm(evaluated.leaveBy)}.`,
        `${evaluated.travelMinutes} min drive (fog adds ${evaluated.fogExtraMinutes} min), ${evaluated.bufferMinutes} min buffer, ${evaluated.prepMinutes} min prep.`,
        `Visibility at departure: ${evaluated.visibilityAtDeparture.value ?? 'unknown'} m.`,
      ].join('\n'),
    });
  }

  emitRequestLog({
    route: 'scheduler/wake',
    deviceId: event.deviceId,
    sources,
    durationMs: Date.now() - start,
  });

  return { ok: true };
}
