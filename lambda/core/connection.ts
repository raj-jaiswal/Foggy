import { fogBandLabel, fogMultiplier, toIstHHmm, toIstIso } from './fogBand.js';
import { clamp } from './foggyScore.js';
import type { BackupTrain, ConnectionVerdict, FogBand, TrainLeg, Verdict } from './types.js';

export interface ComputeConnectionInput {
  id: string;
  leg1: TrainLeg;
  leg2: TrainLeg;
  interchange: { code: string; name: string };
  walkMinutes: number;
  boardingBuffer: number;
  histAvgDelayAtInterchange: number | null;
  histAvgDelay2: number | null;
  fogBandOnApproach: FogBand;
  backups: BackupTrain[];
  railLastReportAgeMinutes: number | null;
  railStale: boolean;
  weatherStale: boolean;
  fogForecastFlat: boolean;
  now: Date;
}

/** Computes connection probability, verdict, and the wall-clock minute the connection dies. */
export function computeConnectionVerdict(input: ComputeConnectionInput): ConnectionVerdict {
  const {
    id,
    leg1,
    leg2,
    interchange,
    walkMinutes,
    boardingBuffer,
    histAvgDelayAtInterchange,
    histAvgDelay2,
    fogBandOnApproach,
    backups,
    railLastReportAgeMinutes,
    railStale,
    weatherStale,
    fogForecastFlat,
    now,
  } = input;

  const baseDelay1 =
    leg1.delayKnown && leg1.delayMinutes !== null
      ? leg1.delayMinutes
      : (histAvgDelayAtInterchange ?? 12);
  const multiplier = fogMultiplier(fogBandOnApproach);
  const expDelay1 = Math.round(baseDelay1 * multiplier);
  const expDelay2 =
    leg2.delayKnown && leg2.delayMinutes !== null ? leg2.delayMinutes : (histAvgDelay2 ?? 5);

  const schedArr1Ms = new Date(leg1.scheduledArrival).getTime();
  const schedDep2Ms = new Date(leg2.scheduledDeparture).getTime();

  const expectedArr1Ms = schedArr1Ms + expDelay1 * 60_000;
  const impossibleAtMs = schedDep2Ms + expDelay2 * 60_000 - (walkMinutes + boardingBuffer) * 60_000;

  const marginMinutes = Math.round((impossibleAtMs - expectedArr1Ms) / 60_000);
  const sigma = Math.max(6, 0.25 * expDelay1);
  const probability = clamp(Math.round(100 / (1 + Math.exp(-marginMinutes / sigma))), 1, 99);
  const verdict: Verdict = probability >= 80 ? 'safe' : probability >= 55 ? 'tight' : 'blocked';

  const impossibleAt = toIstIso(impossibleAtMs);
  const impossibleHHmm = toIstHHmm(impossibleAtMs);

  let verdictLine: string;
  if (verdict === 'safe') {
    verdictLine = `You'll make it, with ${marginMinutes} minutes spare.`;
  } else if (verdict === 'tight') {
    verdictLine = `Tight. This connection dies at ${impossibleHHmm}.`;
  } else if (backups.length > 0) {
    const primaryBackup = backups[0];
    verdictLine = `This connection dies at ${impossibleHHmm}. Take the ${primaryBackup.trainNumber} at ${toIstHHmm(primaryBackup.departure)}.`;
  } else {
    verdictLine = `This connection dies at ${impossibleHHmm}. No later backup found on this route.`;
  }

  const ageDetail =
    railLastReportAgeMinutes !== null
      ? `updated ${railLastReportAgeMinutes} ${railLastReportAgeMinutes === 1 ? 'minute' : 'minutes'} ago`
      : 'age unavailable';

  const reasons: { label: string; detail: string }[] = [
    {
      label: 'Fog on approach',
      detail: `${fogBandLabel(fogBandOnApproach)} (${multiplier.toFixed(2)}x delay multiplier) into ${interchange.code}.`,
    },
    {
      label: 'Live delay',
      detail:
        leg1.delayKnown && leg1.delayMinutes !== null
          ? `${leg1.delayMinutes} min late, ${ageDetail}.`
          : `No live delay report; using ${baseDelay1} min historical delay.`,
    },
    {
      label: 'Walking and buffer',
      detail: `${walkMinutes} min walk plus ${boardingBuffer} min boarding buffer.`,
    },
  ];

  let confidence: { level: 'high' | 'fair' | 'low'; reason: string };
  if (railStale || weatherStale || !leg1.delayKnown) {
    confidence = {
      level: 'low',
      reason: !leg1.delayKnown
        ? 'Low. Train has no live delay report yet; using historical average.'
        : 'Low. Rail or weather source is served from stale cache.',
    };
  } else if (!fogForecastFlat || (railLastReportAgeMinutes !== null && railLastReportAgeMinutes > 15)) {
    confidence = {
      level: 'fair',
      reason:
        railLastReportAgeMinutes !== null && railLastReportAgeMinutes > 15
          ? `Fair. The fog forecast is ${fogForecastFlat ? 'flat' : 'shifting'}, but the train's last report is ${railLastReportAgeMinutes} minutes old.`
          : 'Fair. Visibility is changing on the approach corridor.',
    };
  } else {
    confidence = {
      level: 'high',
      reason: 'High. Live rail report is fresh and the fog forecast is steady.',
    };
  }

  const enrichedLeg1: TrainLeg = {
    ...leg1,
    expectedArrival: leg1.expectedArrival ?? toIstIso(schedArr1Ms + baseDelay1 * 60_000),
  };

  return {
    id,
    kind: 'connection',
    leg1: enrichedLeg1,
    leg2,
    interchange,
    walkMinutes,
    boardingBuffer,
    marginMinutes,
    probability,
    verdict,
    impossibleAt,
    verdictLine,
    reasons,
    confidence,
    backups,
    fogBandOnApproach,
    computedAt: toIstIso(now),
  };
}
