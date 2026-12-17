import { fogBandLabel, fogMultiplier, toIstIso, visibilityToFogBand } from './fogBand.js';
import type { Reading, VisibilityPoint, WakePlan } from './types.js';

const MODE_MULTIPLIER: Record<'two-wheeler' | 'car' | 'auto', number> = {
  'two-wheeler': 0.85,
  car: 1.0,
  auto: 1.15,
};

export interface ComputeWakeInput {
  id: string;
  label: string;
  place: { lat: number; lng: number; label: string };
  deadline: string; // ISO
  mode: 'two-wheeler' | 'car' | 'auto';
  osrmDurationSeconds: number;
  osrmFetchedAt: string;
  osrmStale: boolean;
  visibilityAtDeparture: Reading<number>;
  hourlyPoints: VisibilityPoint[];
  clearsAt: string | null;
  arrivalBuffer: number;
  parkAndWalk?: number;
  prepMinutes: number;
  previousWakeBy: string | null;
  now: Date;
}

/** Computes leave-by and wake-by times from OSRM free-flow duration, mode, and fog visibility. */
export function computeWakePlan(input: ComputeWakeInput): WakePlan {
  const {
    id,
    label,
    place,
    deadline,
    mode,
    osrmDurationSeconds,
    osrmFetchedAt,
    osrmStale,
    visibilityAtDeparture,
    hourlyPoints,
    clearsAt,
    arrivalBuffer,
    parkAndWalk = 0,
    prepMinutes,
    previousWakeBy,
    now,
  } = input;

  const modeMult = MODE_MULTIPLIER[mode];
  const baseDriveMinutes = Math.round((osrmDurationSeconds / 60) * modeMult);
  const visMeters = visibilityAtDeparture.value;
  const fogBand = visMeters !== null ? visibilityToFogBand(visMeters) : 'clear';
  const fogMult = fogMultiplier(fogBand);

  const travelMinutes = Math.round((osrmDurationSeconds / 60) * modeMult * fogMult);
  const fogExtraMinutes = travelMinutes - baseDriveMinutes;

  const deadlineMs = new Date(deadline).getTime();
  const totalBufferMinutes = arrivalBuffer + parkAndWalk;
  const leaveByMs = deadlineMs - (travelMinutes + totalBufferMinutes) * 60_000;
  const wakeByMs = leaveByMs - prepMinutes * 60_000;

  const leaveBy = toIstIso(leaveByMs);
  const wakeBy = toIstIso(wakeByMs);
  const deltaMinutes = previousWakeBy
    ? Math.round((wakeByMs - new Date(previousWakeBy).getTime()) / 60_000)
    : null;

  const hoursAway = (leaveByMs - now.getTime()) / 3_600_000;
  const travelAgeHours = (now.getTime() - new Date(osrmFetchedAt).getTime()) / 3_600_000;
  const travelFresh = !osrmStale && travelAgeHours <= 24;

  // Check if visibility is flat across 3 consecutive hours around departure
  let flatVisibility = false;
  if (hourlyPoints.length >= 3) {
    let closestIdx = 0;
    let bestDiff = Infinity;
    for (let i = 0; i < hourlyPoints.length; i++) {
      const diff = Math.abs(new Date(hourlyPoints[i].t).getTime() - leaveByMs);
      if (diff < bestDiff) {
        bestDiff = diff;
        closestIdx = i;
      }
    }
    const start = Math.max(0, closestIdx - 1);
    const end = Math.min(hourlyPoints.length - 1, start + 2);
    const slice = hourlyPoints.slice(start, end + 1);
    if (slice.length >= 3) {
      const bands = new Set(slice.map((p) => p.band));
      flatVisibility = bands.size === 1;
    }
  }

  let confidence: { level: 'high' | 'fair' | 'low'; reason: string };
  if (visibilityAtDeparture.stale || visMeters === null || !travelFresh || hoursAway > 12) {
    confidence = {
      level: 'low',
      reason:
        hoursAway > 12
          ? 'Low. Departure is more than 12 hours away; re-check at T-90.'
          : 'Low. Weather or route estimate is from stale cache.',
    };
  } else if (flatVisibility && travelFresh) {
    confidence = {
      level: 'high',
      reason: 'High. Visibility is steady across the departure hour and route time is fresh.',
    };
  } else {
    confidence = {
      level: 'fair',
      reason: 'Fair. Visibility changes near your departure hour.',
    };
  }

  const reasons: { label: string; detail: string }[] = [
    {
      label: 'Drive',
      detail: `${baseDriveMinutes} min free-flow ${mode} drive`,
    },
    {
      label: 'Fog',
      detail:
        visMeters !== null
          ? `fog adds ${fogExtraMinutes} min (${Math.round(visMeters)} m, ${fogBandLabel(fogBand).toLowerCase()})`
          : 'fog forecast unavailable, 0 min added',
    },
    {
      label: 'Buffer',
      detail: `${totalBufferMinutes} min arrival buffer plus ${prepMinutes} min prep`,
    },
  ];

  return {
    id,
    kind: 'departure',
    label,
    place,
    deadline,
    mode,
    travelMinutes,
    fogExtraMinutes,
    bufferMinutes: totalBufferMinutes,
    prepMinutes,
    leaveBy,
    wakeBy,
    previousWakeBy,
    deltaMinutes,
    visibilityAtDeparture,
    clearsAt,
    confidence,
    reasons,
    computedAt: toIstIso(now),
  };
}
