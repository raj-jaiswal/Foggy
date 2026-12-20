import type { ConnectionWatch, DepartureWatchInput, SavedWatch, WatchResponse } from '../../packages/types/index.ts';
import type { WatchStore } from '../storage/watchStore.ts';
import { coordinates, osrmMinutes } from '../adapters/osrm.ts';
import { liveForecast } from '../adapters/openMeteo.ts';
import { defaults } from '../core/settings.ts';
import { calculateWake } from '../core/wake.ts';
import { departureFixture } from '../fixtures/departure.ts';
import { evaluationResponse } from './evaluateConnection.ts';
import { liveConnection } from './liveConnection.ts';

export async function departurePlan(inputs:DepartureWatchInput, ms:number, mode:'fixtures'|'live',settings=defaults) {
  let routeSeconds:number|undefined;
  if (inputs.routeSource) {
    if (inputs.routeId !== inputs.routeSource) return null;
    const pair = inputs.routeSource === 'osrm' ? coordinates(inputs) : null;
    const minutes = inputs.routeSource === 'osrm' ? pair && await osrmMinutes(pair) : inputs.routeMinutes;
    if (!minutes || !Number.isSafeInteger(minutes) || minutes <= 0) return null;
    routeSeconds = minutes * 60;
  }
  if (mode === 'fixtures') {
    const forecast = departureFixture(ms);
    if (routeSeconds !== undefined) {
      forecast.routeId = inputs.routeId;
      forecast.freeFlowSeconds = routeSeconds;
    }
    return calculateWake(inputs,forecast,undefined,settings);
  }
  if (!inputs.routeSource || !routeSeconds) return null;
  const {destLat:lat,destLng:lng} = inputs;
  if (typeof lat !== 'number' || !Number.isFinite(lat) || Math.abs(lat)>90 ||
      typeof lng !== 'number' || !Number.isFinite(lng) || Math.abs(lng)>180) return null;
  const curve = await liveForecast({lat,lng,label:'Destination'},false);
  if (!curve) return null;
  return calculateWake(inputs,{
    routeId:inputs.routeId, freeFlowSeconds:routeSeconds, asOf:new Date(ms).toISOString(),
    hours:curve.points.map(({t,meters})=>({validAt:t,meters})),
  },{
    source:'open-meteo', dataMode:'live', fetchedAt:curve.reading.fetchedAt,
    note:'Open-Meteo hourly visibility forecast at the destination in metres.',
  },settings);
}

function failure(status:number,code:string,message:string,retryAfterSeconds?:number) {
  return {status,result:{ok:false,error:{code,message,retryable:status===429 || status===409,retryAfterSeconds}} as const};
}

function cooldown(watch:SavedWatch,now:number) {
  if (!watch.lastRecheckedAt) return;
  const remaining = Math.ceil((Date.parse(watch.lastRecheckedAt)+180000-now)/1000);
  if (remaining>0) return failure(429,'RECHECK_COOLDOWN',`Re-check available in ${remaining} seconds.`,remaining);
}

function replacement(body?:string) {
  try {
    const value = JSON.parse(body ?? '');
    if (Object.keys(value).length === 1 && typeof value.train2Id === 'string') return value.train2Id.trim();
  } catch { return null; }
  return null;
}

async function refreshConnection(watch:ConnectionWatch,train:string,at:string,switching:boolean) {
  const inputs = {...watch.inputs,train2Id:train};
  const body = JSON.stringify(inputs);
  const old = watch.verdict;
  const result = old.dataMode === 'live' ? await liveConnection(body,!switching) : evaluationResponse(body,'fixtures');
  if (!result.ok) return result.error.message;
  if (result.source === 'unavailable' || result.verdict === 'unknown') return result.verdictLine;
  if (result.leg2.toCode !== old.leg2.toCode) return 'The onward service does not reach the saved destination.';
  if (switching && result.marginMinutes < 0) return 'The replacement leaves too early for this transfer.';
  const changed = switching || result.verdict !== old.verdict || result.marginMinutes !== old.marginMinutes;
  const updated:ConnectionWatch = {...watch,inputs,verdict:{...result,id:watch.id}};
  if (changed) updated.history = [...(watch.history ?? []),{
    at,action:switching ? 'switch' : 'recheck',fromService:watch.inputs.train2Id,toService:train,
    previousVerdict:old.verdict,newVerdict:result.verdict,previousMargin:old.marginMinutes,newMargin:result.marginMinutes,
  }];
  return updated;
}

export async function watchAction(store:WatchStore,partition:string,watch:SavedWatch,switching:boolean,body?:string):
  Promise<{status:number;result:WatchResponse}> {
  const now = Date.now();
  const at = new Date(now).toISOString();
  const mode = watch.kind === 'connection' ? watch.verdict.dataMode : watch.plan.dataMode;
  const conflict = async () => {
    const current = await store.read(partition,watch.id);
    if (!current) return failure(404,'NOT_FOUND','Watch not found.');
    return (!switching && cooldown(current,Date.now())) || failure(409,'WATCH_CHANGED','Watch changed. Reopen it and try again.');
  };
  let before = watch;
  let train = '';
  if (switching) {
    if (watch.kind !== 'connection') return failure(400,'BAD_INPUT','Only connection watches can switch services.');
    train = replacement(body) ?? '';
    if (!train || train === watch.inputs.train2Id) return failure(400,'BAD_INPUT','Supply a different onward train2Id.');
  } else {
    const blocked = cooldown(watch,now);
    if (blocked) return blocked;
    // Claim the interval before spending quota. Failed attempts also consume the interval.
    before = {...watch,lastRecheckedAt:at,lastRecheckMessage:'Re-check not yet confirmed.'};
    if (!await store.replace(partition,watch,before)) return conflict();
  }

  let updated:SavedWatch | string;
  if (watch.kind === 'connection') {
    updated = await refreshConnection(watch,switching ? train : watch.inputs.train2Id,at,switching);
  } else {
    const plan = await departurePlan(watch.inputs,now,mode,await store.readSettings(partition));
    if (!plan) updated = 'No supported route or forecast for the saved deadline.';
    else {
      updated = {...watch,plan};
      if (plan.wakeBy !== watch.plan.wakeBy) updated.history = [...(watch.history ?? []),{
        at,action:'recheck',previousWake:watch.plan.wakeBy,newWake:plan.wakeBy,
      }];
    }
  }
  if (typeof updated === 'string') {
    if (!switching && !await store.replace(partition,before,{...before,lastRecheckMessage:updated})) return conflict();
    return failure(422,'CANNOT_EVALUATE',updated);
  }
  const changed = updated.history !== watch.history;
  const message = switching ? `Switched to ${train}.` : changed ? 'Re-check changed the plan.' : 'Nothing moved.';
  if (!switching) {
    updated.lastRecheckedAt = at;
    updated.lastRecheckMessage = message;
  }
  if (!await store.replace(partition,before,updated)) return conflict();
  return {status:200,result:{ok:true,dataMode:mode,storageMode:store.mode,watch:updated,changed,message}};
}
