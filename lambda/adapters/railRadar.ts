import { requestSignal, tickBudget } from './tickBudget.ts';
import { providerKey } from './providerKey.ts';
import { istMonth, quotaStore } from '../storage/quotaStore.ts';
import { railRadarBudget, recordSourceFailure, recordSourceSuccess } from './sourceTelemetry.ts';
import { createHash } from 'node:crypto';
import { ist, time } from '../core/railTime.ts';
import type { RailPair } from '../core/railTypes.ts';
import { mapLeg, nextStopPair, parseRun, type Run } from './railRadarParser.ts';
import { RailQuota } from './railQuota.ts';

export type RailJourney = Pick<RailPair,'origin'|'interchange'|'destination'|'transferDate'|
  'walkMinutes'|'boardingBufferMinutes'|'nextDay'|'visibilityMeters'> & {
    incoming: {id:string};
    onward: {id:string};
  };

export interface RailRadarAdapter {
  verifiedPair(request: RailJourney): Promise<RailPair | null>;
}

function validNumber(value: string) {
  return typeof value === 'string' && /^[0-9A-Za-z][0-9A-Za-z _/-]{0,19}$/.test(value) &&
    /[0-9]/.test(value) && !value.startsWith('DEMO-');
}
// Only scheduled interchange times establish a connection. Predictions affect the margin later.
export function checkTimetable(origin:string, arrival:string, onward:{id:string;to:string;scheduledDeparture:string}) {
  const gap=time(onward.scheduledDeparture)-time(arrival);
  return origin===onward.to || !(gap>0 && gap<86400000) ? {unconfirmed:onward.id} : null;
}

type Failure = {reason:string};
const limited = {reason:'RailRadar request limit reached. Try again later.'};
const status = { halted:false };

export function createRailRadar(quota = new RailQuota(), state = status) {
  const cache = new Map<string,{until:number; run:Run}>();
  const pending = new Map<string,Promise<Run | Failure>>();

  async function context(refresh = false) {
    const key = await providerKey('RAILRADAR_API_KEY');
    if (!key || state.halted) return null;
    const id = createHash('sha256').update(key).digest('hex');
    let budget = 2;

    async function request(number:string, token:string) {
      for (let attempt=0; attempt<2; attempt++) {
        if (tickBudget.getStore()?.aborted || budget <= 0) return {reason:'The connection check ran out of time or attempts.'};
        if (state.halted || !quota.reserve(id,Date.now())) {
          recordSourceFailure('railradar', 'quota_exhausted', null, false);
          return limited;
        }
        budget--;
        const started = Date.now();
        void quotaStore().increment('railradar', istMonth(started)).catch(() => undefined);
        try {
          const res = await fetch(`https://api.railradar.in/v1/trains/${encodeURIComponent(number)}/live`,{
            method:'GET',headers:{Authorization:`Bearer ${token}`},signal:requestSignal(2000),redirect:'manual',
          });
          const elapsed = Date.now() - started;
          if (res.status === 429) state.halted = true;
          quota.observe(id,Date.now(),res.headers);
          if (res.status === 429) {
            recordSourceFailure('railradar', 'http_429', elapsed, true);
            return limited;
          }
          if (state.halted || !quota.available(id,Date.now())) {
            recordSourceFailure('railradar', 'quota_exhausted', elapsed, true);
            return limited;
          }
          if (res.status >= 500 && res.status < 600) {
            recordSourceFailure('railradar', `http_${res.status}`, elapsed, true);
            continue;
          }
          if (res.status !== 200) {
            recordSourceFailure('railradar', `http_${res.status}`, elapsed, true);
            return {reason:res.status === 422 ? 'RailRadar could not provide a running service.' :
              `RailRadar returned HTTP ${res.status}.`};
          }
          const raw = await res.text();
          if (raw.includes(token)) {
            recordSourceFailure('railradar', 'invalid_response', elapsed, true);
            return {reason:'RailRadar returned an invalid response.'};
          }
          const data = JSON.parse(raw);
          const parsed = parseRun(data,number);
          if (parsed) {
            recordSourceSuccess('railradar', elapsed, true);
            return parsed;
          }
          recordSourceFailure('railradar', data?.data?.status === 'cancelled' ? 'cancelled' : 'bad_envelope', elapsed, true);
          return {reason:data?.data?.status === 'cancelled'
            ? 'RailRadar reports this train as cancelled.' : 'RailRadar did not provide a valid live train report.'};
        } catch (error) {
          recordSourceFailure('railradar', 'fetch_error', Date.now() - started, true);
          if (!(error instanceof TypeError || (error instanceof DOMException &&
              ['TimeoutError','AbortError'].includes(error.name)))) return {reason:'RailRadar returned an unreadable report.'};
        }
      }
      return {reason:'RailRadar did not respond successfully within the retry limit.'};
    }

    return async (number:string) => {
      if (state.halted) return limited;
      if (!validNumber(number) || number.includes(key)) return {reason:'Check the train number.'};
      const name = `${id}:${number}`;
      const hit = cache.get(name);
      if (!refresh && hit && hit.until > Date.now()) return quota.available(id,Date.now()) ? hit.run : limited;
      cache.delete(name);
      const active = pending.get(name);
      if (active) return active;
      const load = request(number,key).then(run => {
        if (!('reason' in run) && !state.halted) cache.set(name,{until:Date.now()+180000,run});
        return run;
      }).finally(()=>pending.delete(name));
      pending.set(name,load);
      return load;
    };
  }

  // One lookup context shares the two-attempt budget across both trains.
  async function resolvePair(journey: Omit<RailJourney,'origin'|'destination'> & {
    origin?:string; destination?:string; allowNextDay?:boolean;
  }, refresh = false): Promise<{pair:RailPair} | {unconfirmed:string;reason:string}> {
    const first = journey.incoming.id;
    const second = journey.onward.id;
    let unconfirmed = first;
    const fail = (reason:string) => ({unconfirmed,reason});
    try {
      const load = await context(refresh);
      const {interchange,transferDate,nextDay,allowNextDay,walkMinutes,boardingBufferMinutes,visibilityMeters} = journey;
      const midnight = time(`${transferDate}T00:00+05:30`);
      const codes = [journey.origin,interchange,journey.destination].filter(s=>s !== undefined);
      if (!load) return fail(state.halted ? limited.reason : 'RailRadar is not configured.');
      if (!validNumber(first) || !validNumber(second) || first === second ||
          !Number.isFinite(midnight) || typeof nextDay !== 'boolean' ||
          new Set(codes).size !== codes.length || codes.some(s=>!/^[A-Z]{2,5}$/.test(s)) ||
          [walkMinutes,boardingBufferMinutes].some(n=>!Number.isSafeInteger(n) || n<0 || n>1440)) {
        return fail('Check the train pair, station codes, date and transfer allowances.');
      }
      const a = await load(first);
      if ('reason' in a) return fail(a.reason);
      const origin = journey.origin ?? a.stops[0].stationCode;
      let reason = 'The interchange timing could not be verified.';
      const explain = (message:string) => { reason = message; };
      const incoming = mapLeg(a,origin,interchange,true,Date.now(),explain);
      if (!incoming) return fail(reason);
      const arrivalDate = incoming.scheduledArrival.slice(0,10);
      if (arrivalDate !== transferDate) {
        return fail(`The arrival date (${arrivalDate}) differs from the transfer date (${transferDate}).`);
      }
      unconfirmed = second;
      const b = await load(second);
      if ('reason' in b || state.halted) return fail('reason' in b ? b.reason : limited.reason);
      const now = Date.now();
      if (!mapLeg(a,origin,interchange,true,now,explain)) return {unconfirmed:first,reason};
      const destination = journey.destination ?? b.stops[b.stops.length-1].stationCode;
      const onward = mapLeg(b,interchange,destination,false,now,explain);
      if (!onward) return fail(reason);
      const sameDayDate = ist(midnight).slice(0,10);
      const nextDayDate = ist(midnight + 86400000).slice(0,10);
      const expectedOnwardDate = nextDay ? nextDayDate : sameDayDate;
      let resolvedNextDay = nextDay;
      if (onward.serviceDate !== expectedOnwardDate) {
        if (allowNextDay && !nextDay && onward.serviceDate === nextDayDate) {
          resolvedNextDay = true;
        } else {
          return fail(`The onward service date (${onward.serviceDate}) does not match the transfer date (${transferDate}).`);
        }
      }
      const rejected = checkTimetable(origin,incoming.scheduledArrival,onward);
      if (rejected) return fail(origin === onward.to
        ? 'The onward train returns to the incoming origin.'
        : 'The timetable must allow a transfer after arrival and within 24 hours.');
      return {pair:{asOf:ist(now),origin,interchange,destination,transferDate,nextDay:resolvedNextDay,incoming,onward,
        walkMinutes,boardingBufferMinutes,visibilityMeters,backups:[]}};
    } catch { return fail('The rail lookup could not be completed.'); }
  }

  async function verifiedPair(journey: RailJourney) {
    const result = await resolvePair(journey);
    return 'pair' in result ? result.pair : null;
  }

  async function checkTrain(number:string) {
    try {
      const run = await (await context())?.(number);
      return run && !('reason' in run) && !state.halted ? nextStopPair(run,Date.now()) : null;
    } catch { return null; }
  }

  return {verifiedPair,resolvePair,checkTrain};
}

const defaultBudget = railRadarBudget();
export const railRadar = createRailRadar(
  new RailQuota(undefined, { limit: defaultBudget, reserveCap: Math.max(1, defaultBudget - 4) }),
);
