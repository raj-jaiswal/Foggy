import { time, reportTime } from '../core/railTime.ts';
import type { TimedService } from '../core/railTypes.ts';

function object(value: unknown): value is Record<string,unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function dated(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(reportTime(value));
}

function scheduled(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(time(value));
}

type Stop = Record<string,unknown> & {stationCode:string; sequence:number};

/** Only accept an identified real-time run. Never treat schedules as telemetry. */
export function parseRun(raw: unknown, number: string) {
  if (!object(raw) || raw.success !== true || !object(raw.meta) || !object(raw.data)) return null;
  const d = raw.data;
  if (d.trainNumber !== number || !object(d.train) || d.train.number !== number ||
      typeof d.trainName !== 'string' || typeof d.startDate !== 'string' ||
      !dated(d.lastUpdatedAt) || d.status !== 'running' || d.isLive !== true ||
      d.trackingMode !== 'real-time' || (d.exceptions !== undefined && (!Array.isArray(d.exceptions) || d.exceptions.length)) ||
      !Array.isArray(d.route) || d.route.length < 2) return null;
  const stops: Stop[] = [];
  for (const stop of d.route) {
    if (!object(stop) || typeof stop.stationCode !== 'string' || !/^[A-Z]{2,5}$/.test(stop.stationCode) ||
        typeof stop.stationName !== 'string' || typeof stop.isHalt !== 'boolean' ||
        typeof stop.sequence !== 'number' || !Number.isFinite(stop.sequence) ||
        stop.sequence <= (stops.at(-1)?.sequence ?? 0) || stop.isDiverted ||
        typeof stop.status !== 'string' || !['departed','arrived','at-station','upcoming'].includes(stop.status)) return null;
    stops.push({...stop, stationCode:stop.stationCode, sequence:stop.sequence});
  }
  const first = stops[0];
  if (!scheduled(first.scheduledDeparture) || first.scheduledDeparture.slice(0,10) !== d.startDate) return null;
  return {number, reportedAt:d.lastUpdatedAt, stops};
}

export type Run = NonNullable<ReturnType<typeof parseRun>>;

function unique(run: Run, code: string) {
  const matches = run.stops.filter(s => s.stationCode === code);
  return matches.length === 1 && matches[0].isHalt ? matches[0] : null;
}

function prediction(stop: Stop, arrival: boolean) {
  const expected = arrival ? stop.actualArrival : stop.actualDeparture;
  const delay = arrival ? stop.delayArrival : stop.delayDeparture;
  const schedule = arrival ? stop.scheduledArrival : stop.scheduledDeparture;
  if (!scheduled(schedule) || !dated(expected) || typeof delay !== 'number' ||
      !Number.isSafeInteger(delay) || delay < 0 || delay > 1440 ||
      Math.abs(Date.parse(expected) - time(schedule) - delay * 60000) >= 60000) return null;
  return {expected,delay};
}

export function mapLeg(run: Run, from: string, to: string, incoming: boolean, now: number,
  explain?: (reason:string)=>void): TimedService | null {
  const reject = (reason:string) => { explain?.(reason); return null; };
  const start = unique(run,from);
  const end = unique(run,to);
  const stop = incoming ? end : start;
  const age = now - Date.parse(run.reportedAt);
  if (!start || !end || !stop) return reject('The route does not show a unique halt at both stations.');
  if (start.sequence >= end.sequence) return reject('The stations are in the wrong order for this train.');
  if (age < 0 || age > 360000) return reject(age < 0 ? 'The report is future-dated.' : 'The last report is over six minutes old.');
  if (stop.status !== 'upcoming') return reject('The interchange is no longer an upcoming stop.');
  if (stop.provenance !== 'predicted') return reject('The interchange time is not a prediction.');
  if (typeof stop.platform !== 'string' || !stop.platform.trim()) return reject('The interchange platform is missing.');
  if (!scheduled(start.scheduledDeparture) || !scheduled(end.scheduledArrival) ||
      time(start.scheduledDeparture) >= time(end.scheduledArrival)) return reject('The scheduled times are missing or inconsistent.');
  const target = prediction(stop,incoming);
  if (!target) return reject(`The ${incoming ? 'arrival' : 'departure'} prediction is missing or inconsistent.`);
  if (Date.parse(target.expected) < now) return reject('The predicted time has already passed.');
  return {
    id:run.number, from, to, serviceDate:start.scheduledDeparture.slice(0,10),
    scheduledDeparture:start.scheduledDeparture, scheduledArrival:end.scheduledArrival,
    cancelled:false, infeasible:false, reportedAt:run.reportedAt,
    delayMinutes:target.delay, platform:stop.platform,
    ...(incoming ? {expectedArrival:target.expected} : {expectedDeparture:target.expected}),
  };
}

/** A single train can supply a stop's timing pair, never a two-train connection. */
export function nextStopPair(run: Run, now: number) {
  const stop = run.stops.find(s => s.isHalt && s.status === 'upcoming');
  if (!stop) return null;
  const incoming = mapLeg(run,run.stops[0].stationCode,stop.stationCode,true,now);
  const onward = mapLeg(run,stop.stationCode,run.stops[run.stops.length-1].stationCode,false,now);
  if (!incoming || !onward || Date.parse(incoming.expectedArrival ?? '') > Date.parse(onward.expectedDeparture ?? '')) return null;
  return {train:run.number, interchange:stop.stationCode, platform:incoming.platform, reportedAt:run.reportedAt,
    expectedArrival:incoming.expectedArrival, expectedDeparture:onward.expectedDeparture,
    arrivalDelayMinutes:incoming.delayMinutes, departureDelayMinutes:onward.delayMinutes};
}
