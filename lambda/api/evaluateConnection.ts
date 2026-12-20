import type {
  ApiResult, BackupTrain, ConnectionEvaluation, ConnectionEvaluationRequest, TrainLeg,
} from '../../packages/types/index.ts';
import { evaluateConnection } from '../core/connectionEngine.ts';
import { fogBand } from '../core/fogBand.ts';
import { time } from '../core/railTime.ts';
import type { TimedService } from '../core/railTypes.ts';
import { services } from '../fixtures/watchDetails.ts';
import { syntheticRailCases } from '../fixtures/railCases.ts';

export function validRequest(value: unknown): value is ConnectionEvaluationRequest {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const r = value as Record<string, unknown>;
  const keys = ['train1Id','train2Id','serviceDate','interchange','walkMinutes','boardingBuffer','fixtureCase'];
  return Object.keys(r).every(k => keys.includes(k)) &&
    [r.train1Id,r.train2Id].every(id => typeof id === 'string' && /^[A-Z0-9-]{1,32}$/.test(id)) &&
    r.train1Id !== r.train2Id &&
    typeof r.interchange === 'string' && /^[A-Z]{2,5}$/.test(r.interchange) &&
    typeof r.serviceDate === 'string' && Number.isFinite(time(`${r.serviceDate}T00:00+05:30`)) &&
    [r.walkMinutes,r.boardingBuffer].every(n => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 1440) &&
    (r.fixtureCase === undefined || (typeof r.fixtureCase === 'string' && Object.hasOwn(syntheticRailCases,r.fixtureCase)));
}

export function leg(service: TimedService, expectedArrival: string | null, expectedDeparture: string | null,
  source: 'fixture' | 'live' = 'fixture'): TrainLeg {
  return {
    trainNumber: service.id, trainName: null, fromCode: service.from, fromName: null,
    toCode: service.to, toName: null, scheduledDeparture: service.scheduledDeparture,
    scheduledArrival: service.scheduledArrival, expectedArrival, expectedDeparture,
    delayMinutes: service.delayMinutes ?? null, delayKnown: service.delayMinutes != null,
    delaySource: source, platform: service.platform ?? null, platformChangedFrom: null, reliability: 'unknown',
    lastReportAt: service.reportedAt ?? null, positionNote: null,
  };
}

export function invalid(message: string) {
  return {ok:false, error:{code:'BAD_INPUT', message, retryable:false}} as const;
}

/** Validate a read-only request and evaluate only server-owned fixture snapshots. */
export function evaluationResponse(body: string | undefined, dataMode: 'fixtures' | 'live',
  clock = Date.now): ApiResult<Exclude<ConnectionEvaluation,{source:"railradar"}>> {
  let request: unknown;
  try {
    request = JSON.parse(body ?? '');
  } catch {
    return invalid('Expected a JSON object.');
  }
  if (!validRequest(request)) return invalid('Check train IDs, service date, interchange and whole-minute allowances.');
  const unavailable = (reason: string, at: string) => ({
    ok: true, dataMode, source: 'unavailable', kind: 'connection', verdict: 'unknown',
    chance: null, score: null, impossibleAt: null, marginMinutes: null, backups: [],
    verdictLine: reason, computedAt: at,
  } as const);
  if (dataMode === 'live') {
    return unavailable('No verified fresh rail inputs.', new Date(clock()).toISOString());
  }

  const fixtureCase = request.fixtureCase ?? 'safe';
  const snapshot = syntheticRailCases[fixtureCase];
  const serviceChoice = services.find(s => s.id === request.train2Id);
  if (serviceChoice?.cancelled) return invalid('This onward service is cancelled.');
  if (request.train1Id !== snapshot.incoming.id || !serviceChoice ||
      request.interchange !== snapshot.interchange || request.serviceDate !== snapshot.incoming.serviceDate) {
    return invalid('No matching fixture for this ordered pair, interchange and service date.');
  }
  const {walkMinutes, boardingBuffer} = request;
  const onward = request.train2Id === snapshot.onward.id ? snapshot.onward : {
    ...snapshot.onward, ...serviceChoice, delayMinutes:0, reportedAt:snapshot.asOf,
  };
  const pair = {...snapshot, onward, walkMinutes, boardingBufferMinutes: boardingBuffer};
  const result = evaluateConnection(pair);
  if (result.verdict === 'unknown') return unavailable(result.reason, pair.asOf);

  const backups: BackupTrain[] = [];
  const service = pair.backups.find(b => b.id === result.backup?.service &&
    b.scheduledDeparture === result.backup.departure);
  if (service) {
    backups.push({
      trainNumber: service.id, trainName: null, fromCode: service.from, toCode: service.to,
      departure: service.scheduledDeparture, arrival: service.scheduledArrival, platform: null,
      arrivesLaterMinutes: (time(service.scheduledArrival) - time(pair.onward.scheduledArrival)) / 60000,
      note: 'Synthetic timetable. Seat availability unverified.', runningToday: null,
      availability: 'unverified',
    });
  }
  const labels = ['Fog','Delay','Interchange'];
  const margin = result.marginMinutes;
  const cutoffIst = result.impossibleAt.slice(11, 16);
  const verdictLine = result.verdict === 'safe'
    ? `Estimated ${margin} ${margin === 1 ? 'minute' : 'minutes'} spare under these assumptions.`
    : result.verdict === 'tight'
      ? `Tight. Estimated cutoff is ${cutoffIst} IST under these assumptions.`
      : backups[0]
        ? `Estimated cutoff is ${cutoffIst} IST under these assumptions. Synthetic backup ${backups[0].trainNumber} departs at ${backups[0].departure.slice(11, 16)} IST (availability unverified).`
        : `Estimated cutoff is ${cutoffIst} IST under these assumptions. No eligible synthetic backup listed.`;
  return {
    ok:true, dataMode, source:'synthetic fixture', fixtureCase, computedAt:pair.asOf,
    id:null, kind:'connection',
    leg1:leg(pair.incoming,result.expectedArrival,null),
    leg2:leg(pair.onward,null,result.expectedDeparture),
    interchange:{code:pair.interchange,name:null}, walkMinutes, boardingBuffer,
    marginMinutes:margin, impossibleAt:result.impossibleAt,
    score:result.score, chance:result.score, chanceSource:'heuristic', scoreLabel:result.label,
    verdict:result.verdict, verdictLine,
    assumptions:['Fog multiplier applies only to the incoming delay.', 'Walk and boarding times supplied by caller.'],
    reasons:result.reasons.map((detail,i) => ({label:labels[i],detail})),
    backups, fogBandOnApproach:fogBand(pair.visibilityMeters),
    confidence:{level:'unknown',reason:'Synthetic inputs without calibrated delay history.'},
  };
}
