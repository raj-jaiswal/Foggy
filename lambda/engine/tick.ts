import {
  isQuietHours,
  putItem,
  queryByPrefix,
  sendFoggyEmail,
} from '../core/cache.js';
import { toIstHHmm, toIstIso } from '../core/fogBand.js';
import { emitRequestLog } from '../core/log.js';
import type { WakeHistoryEntry } from '../core/types.js';
import {
  createAdapterContext,
  evaluateConnectionWatch,
  evaluateDepartureWatch,
  getUserSettings,
  type StoredWatch,
} from './orchestrator.js';

/**
 * EventBridge 10-minute scheduled refresh across active watches.
 * Refreshes caches, checks thresholds, and triggers SES emails outside quiet hours.
 */
export async function handler(): Promise<{ processed: number }> {
  const start = Date.now();
  const sources: { name: 'open-meteo' | 'open-meteo-air' | 'railradar' | 'cpcb' | 'openaq' | 'mappls' | 'osrm' | 'fixture'; ms: number; cached: boolean; ok: boolean }[] = [];
  const ctx = await createAdapterContext({
    onSourceTrace: (entry) => sources.push(entry),
  });

  const activeItems = await queryByPrefix<{
    deviceId: string;
    watchId: string;
    kind: 'connection' | 'departure';
  } & Record<string, unknown>>('ACTIVE_WATCHES', 'WATCH#');

  let processed = 0;

  for (const ref of activeItems) {
    const settings = await getUserSettings(ref.deviceId);
    const quiet = isQuietHours(ctx.now, settings.quietHoursStart, settings.quietHoursEnd);
    const watch = await queryByPrefix<StoredWatch & Record<string, unknown>>(
      `USER#${ref.deviceId}`,
      `WATCH#${ref.watchId}`
    ).then((rows) => rows[0]);

    if (!watch) continue;
    processed++;

    if (watch.kind === 'connection') {
      const prevProb = watch.lastVerdict?.probability ?? 100;
      const updated = await evaluateConnectionWatch(watch, ctx);
      watch.lastVerdict = updated;
      watch.delayHistory = updated.delayTrendMinutes;
      watch.updatedAt = toIstIso(ctx.now);
      await putItem(`USER#${ref.deviceId}`, `WATCH#${watch.id}`, watch as unknown as Record<string, unknown>);

      if (
        watch.notifyOnFlip &&
        !quiet &&
        settings.email &&
        prevProb >= 55 &&
        updated.probability < 55
      ) {
        await sendFoggyEmail({
          to: settings.email,
          subject: `Connection alert: ${updated.leg1.trainNumber} to ${updated.leg2.trainNumber}`,
          bodyText: `${updated.verdictLine}\nInterchange: ${updated.interchange.code}\nProbability: ${updated.probability}%\n`,
        });
      }
    } else if (watch.kind === 'departure') {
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
      const deltaAbs = Math.abs(evaluated.deltaMinutes ?? 0);
      if (deltaAbs >= settings.wakeChangeThresholdMinutes) {
        const nowIso = toIstIso(ctx.now);
        const entry: WakeHistoryEntry = {
          checkedAt: nowIso,
          wakeBy: evaluated.wakeBy,
          leaveBy: evaluated.leaveBy,
          deltaMinutes: evaluated.deltaMinutes,
          visibilityMeters: evaluated.visibilityAtDeparture.value,
          note: `Updated ${toIstHHmm(nowIso)}. Wake time moved ${deltaAbs} minutes ${
            (evaluated.deltaMinutes ?? 0) < 0 ? 'earlier' : 'later'
          }.`,
        };
        await putItem(
          `WATCH#${watch.id}`,
          `STATE#${nowIso}`,
          entry as unknown as Record<string, unknown>,
          30 * 86_400,
          ctx.now
        );
        watch.previousWakeBy = evaluated.wakeBy;
        watch.unopenedAlert = true;
        watch.updatedAt = nowIso;
        await putItem(`USER#${ref.deviceId}`, `WATCH#${watch.id}`, watch as unknown as Record<string, unknown>);

        if (!quiet && settings.email) {
          await sendFoggyEmail({
            to: settings.email,
            subject: `Wake updated for ${watch.label}: ${toIstHHmm(evaluated.wakeBy)}`,
            bodyText: `Wake at ${toIstHHmm(evaluated.wakeBy)}, leave by ${toIstHHmm(evaluated.leaveBy)}.\n${entry.note}\n`,
          });
        }
      }
    }
  }

  emitRequestLog({
    route: 'eventbridge/tick',
    deviceId: 'scheduler',
    sources,
    durationMs: Date.now() - start,
  });

  return { processed };
}
