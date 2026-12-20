import { requestSignal, tickBudget } from './tickBudget.ts';
import { providerKey } from './providerKey.ts';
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

const status = { halted:false };

export function createRailRadar(quota = new RailQuota(), state = status) {
  const cache = new Map<string,{until:number; run:Run}>();
  const pending = new Map<string,Promise<Run | null>>();

  async function context(refresh = false) {
    const key = await providerKey('RAILRADAR_API_KEY');
    if (!key || state.halted) return null;
    const id = createHash('sha256').update(key).digest('hex');
    let budget = 2;

    async function request(number:string, token:string) {
      for (let attempt=0; attempt<2; attempt++) {
        if (tickBudget.getStore()?.aborted || state.halted || budget <= 0 || !quota.reserve(id,Date.now())) return null;
        budget--;
        try {
          const res = await fetch(`https://api.railradar.in/v1/trains/${encodeURIComponent(number)}/live`,{
            method:'GET',headers:{Authorization:`Bearer ${token}`},signal:requestSignal(2000),redirect:'manual',
          });
          if (res.status === 429) state.halted = true;
          quota.observe(id,Date.now(),res.headers);
          if (state.halted || !quota.available(id,Date.now())) return null;
          if (res.status >= 500 && res.status < 600) continue;
          if (res.status !== 200) return null;
          const raw = await res.text();
          if (raw.includes(token)) return null;
          return parseRun(JSON.parse(raw),number);
        } catch (error) {
          if (!(error instanceof TypeError || (error instanceof DOMException &&
              ['TimeoutError','AbortError'].includes(error.name)))) return null;
        }
      }
      return null;
    }

    return async (number:string) => {
      if (state.halted || !validNumber(number) || number.includes(key)) return null;
      const name = `${id}:${number}`;
      const hit = cache.get(name);
      if (!refresh && hit && hit.until > Date.now()) return quota.available(id,Date.now()) ? hit.run : null;
      cache.delete(name);
      const active = pending.get(name);
      if (active) return active;
      const load = request(number,key).then(run => {
        if (run && !state.halted) cache.set(name,{until:Date.now()+180000,run});
        return run;
      }).finally(()=>pending.delete(name));
      pending.set(name,load);
      return load;
    };
  }

  // One lookup context shares the two-attempt budget across both trains.
  async function resolvePair(journey: Omit<RailJourney,'origin'|'destination'> & {
    origin?:string; destination?:string;
  }, refresh = false): Promise<{pair:RailPair} | {unconfirmed:string}> {
    const first = journey.incoming.id;
    const second = journey.onward.id;
    let unconfirmed = first;
    try {
      const load = await context(refresh);
      const {interchange,transferDate,nextDay,walkMinutes,boardingBufferMinutes,visibilityMeters} = journey;
      const midnight = time(`${transferDate}T00:00+05:30`);
      const codes = [journey.origin,interchange,journey.destination].filter(s=>s !== undefined);
      if (!load || !validNumber(first) || !validNumber(second) || first === second ||
          !Number.isFinite(midnight) || typeof nextDay !== 'boolean' ||
          new Set(codes).size !== codes.length || codes.some(s=>!/^[A-Z]{2,5}$/.test(s)) ||
          [walkMinutes,boardingBufferMinutes].some(n=>!Number.isSafeInteger(n) || n<0 || n>1440)) {
        return {unconfirmed};
      }
      const a = await load(first);
      if (!a) return {unconfirmed};
      const origin = journey.origin ?? a.stops[0].stationCode;
      const incoming = mapLeg(a,origin,interchange,true,Date.now());
      if (!incoming || incoming.scheduledArrival.slice(0,10) !== transferDate) return {unconfirmed};
      unconfirmed = second;
      const b = await load(second);
      if (!b || state.halted) return {unconfirmed};
      const now = Date.now();
      if (!mapLeg(a,origin,interchange,true,now)) return {unconfirmed:first};
      const destination = journey.destination ?? b.stops[b.stops.length-1].stationCode;
      const onward = mapLeg(b,interchange,destination,false,now);
      if (!onward || onward.serviceDate !== ist(midnight + (nextDay ? 86400000 : 0)).slice(0,10)) return {unconfirmed};
      const rejected = checkTimetable(origin,incoming.scheduledArrival,onward);
      if (rejected) return rejected;
      return {pair:{asOf:ist(now),origin,interchange,destination,transferDate,nextDay,incoming,onward,
        walkMinutes,boardingBufferMinutes,visibilityMeters,backups:[]}};
    } catch { return {unconfirmed}; }
  }

  async function verifiedPair(journey: RailJourney) {
    const result = await resolvePair(journey);
    return 'pair' in result ? result.pair : null;
  }

  async function checkTrain(number:string) {
    try {
      const run = await (await context())?.(number);
      return run && !state.halted ? nextStopPair(run,Date.now()) : null;
    } catch { return null; }
  }

  return {verifiedPair,resolvePair,checkTrain};
}

export const railRadar = createRailRadar();
