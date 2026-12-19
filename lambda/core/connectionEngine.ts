import { fogEffect } from './fogBand.ts';
import { ist, reportTime, time } from './railTime.ts';
import type { RailPair, Service, TimedService } from './railTypes.ts';

const minute = 60000;
const day = 1440 * minute;
const label = 'Uncalibrated model estimate. No guarantee.';

function abstain(reason: string) {
  return { verdict: 'unknown', score: null, impossibleAt: null, reason, backup: null } as const;
}

// A fixture service represents the directed segment between the two named stops.
// Its service date is the scheduled boarding date at the segment origin.
function validLeg(leg: Service, from: string, to: string) {
  if (!leg?.id?.trim() || leg.cancelled !== false || leg.infeasible !== false ||
      leg.from !== from || leg.to !== to) return false;
  const start = time(leg.scheduledDeparture);
  const end = time(leg.scheduledArrival);
  return end > start && leg.serviceDate === leg.scheduledDeparture.slice(0, 10);
}

function fresh(leg: TimedService, clock: number) {
  const age = clock - reportTime(leg.reportedAt);
  return age >= 0 && age <= 6 * minute;
}

function validMinutes(n: number) {
  return Number.isSafeInteger(n) && n >= 0 && n <= 1440;
}

/** Convert a minute margin and adjusted delay to the brief's bounded heuristic score. */
export function estimate(margin: number, expectedDelay: number) {
  const sigma = Math.max(6, 0.25 * expectedDelay);
  const score = Math.min(99, Math.max(1, Math.round(100 / (1 + Math.exp(-margin / sigma)))));
  const verdict = score >= 80 ? 'safe' as const : score >= 55 ? 'tight' as const : 'blocked' as const;
  return { sigma, score, verdict };
}

/** Evaluate a normalized pair against its explicit clock without changing the preview contract. */
export function evaluateConnection(pair: RailPair | null) {
  if (!pair) return abstain('No verified rail inputs.');
  const { origin, interchange, destination, incoming, onward, transferDate,
    walkMinutes, boardingBufferMinutes } = pair;
  const stations = [origin, interchange, destination];
  if (stations.some(s => !s || !/^[A-Z]{2,5}$/.test(s)) || new Set(stations).size !== 3 ||
      !validLeg(incoming, origin, interchange) || !validLeg(onward, interchange, destination) ||
      incoming.id === onward.id) return abstain('Invalid service direction or interchange.');

  const clock = reportTime(pair.asOf);
  const arrival = time(incoming.scheduledArrival);
  const departure = time(onward.scheduledDeparture);
  const midnight = time(`${transferDate}T00:00+05:30`);
  if (!Number.isFinite(clock) || !Number.isFinite(midnight) || typeof pair.nextDay !== 'boolean' ||
      incoming.scheduledArrival.slice(0,10) !== transferDate ||
      onward.serviceDate !== ist(midnight + (pair.nextDay ? day : 0)).slice(0,10) ||
      departure <= arrival || departure - arrival >= day) return abstain('Invalid transfer dates.');

  const fog = fogEffect(pair.visibilityMeters);

  if (!validMinutes(walkMinutes) || !validMinutes(boardingBufferMinutes)) {
    return abstain('Missing or invalid transfer allowance.');
  }
  for (const leg of [incoming, onward]) {
    if ((leg.reportedAt !== undefined || leg.delayMinutes != null) && !fresh(leg, clock)) {
      return abstain('Missing, stale or future-dated rail report.');
    }
  }
  const delay = incoming.delayMinutes ?? pair.historyMeanMinutes;
  const outbound = onward.delayMinutes ?? 0;
  if (delay === undefined || !Number.isFinite(delay) || delay < 0 || delay > 1440 ||
      !validMinutes(outbound)) return abstain('Missing incoming delay and history, or invalid delay.');

  // A provider's stop predictions already include its delay estimate.
  const predicted = incoming.expectedArrival !== undefined || onward.expectedDeparture !== undefined;
  if (predicted && (incoming.delayMinutes == null || onward.delayMinutes == null ||
      !Number.isFinite(reportTime(incoming.expectedArrival)) || !Number.isFinite(reportTime(onward.expectedDeparture)))) {
    return abstain('Incomplete interchange predictions.');
  }
  if (!predicted && fog.multiplier === null) return abstain('Approach visibility unknown.');
  const expectedIncomingDelay = predicted ? delay : Math.round(delay * (fog.multiplier ?? 1));
  const expectedArrival = predicted ? reportTime(incoming.expectedArrival) : arrival + expectedIncomingDelay * minute;
  const expectedDeparture = predicted ? reportTime(onward.expectedDeparture) : departure + outbound * minute;
  if (expectedArrival < clock || expectedDeparture < clock) return abstain('Transfer has passed.');
  const allowance = walkMinutes + boardingBufferMinutes;
  const cutoff = expectedDeparture - allowance * minute;
  const marginMinutes = (cutoff - expectedArrival) / minute;
  const model = estimate(predicted ? Math.round(marginMinutes) : marginMinutes, expectedIncomingDelay);
  const backup = model.verdict !== 'safe' && pair.backups?.find(b =>
    validLeg(b, interchange, destination) && b.id !== incoming.id && b.id !== onward.id &&
    b.serviceDate === onward.serviceDate &&
    time(b.scheduledDeparture) > Math.max(cutoff, expectedDeparture, expectedArrival + allowance * minute));
  const delaySource = incoming.delayMinutes == null ? 'history mean' : 'reported delay';
  const onwardReason = onward.delayMinutes == null ? 'unknown, assumed on time' : `${outbound} min`;
  return {
    ...model, label, expectedIncomingDelay, expectedArrival: ist(expectedArrival),
    expectedDeparture: ist(expectedDeparture), marginMinutes, impossibleAt: ist(cutoff),
    reasons: [
      predicted ? 'Provider predictions used directly without a fog adjustment.'
        : `${fog.band} at ${pair.visibilityMeters} m, assumed multiplier ${fog.multiplier}.`,
      predicted ? `Incoming delay ${delay} min. Onward delay ${onwardReason}.`
        : `Incoming ${delaySource} ${delay} min adjusted to ${expectedIncomingDelay} min. Onward delay ${onwardReason}.`,
      `${interchange}: ${walkMinutes} min walk plus ${boardingBufferMinutes} min boarding buffer.`,
    ],
    backup: backup ? { service: backup.id, from: backup.from, to: backup.to,
      departure: backup.scheduledDeparture, availability: 'unverified' } : null,
  };
}
