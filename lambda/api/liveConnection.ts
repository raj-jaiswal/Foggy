import { providerKey } from '../adapters/providerKey.ts';
import type { ApiResult, ConnectionEvaluation } from '../../packages/types/index.ts';
import { railRadar } from '../adapters/railRadar.ts';
import { evaluateConnection } from '../core/connectionEngine.ts';
import { invalid, leg, validRequest } from './evaluateConnection.ts';

export function liveMargin(result:{marginMinutes:number},interchange:string) {
  const margin = Math.round(result.marginMinutes);
  return {
    marginMinutes:margin,
    verdictLine:`${Math.abs(margin)} min ${margin < 0 ? 'short' : 'spare'} at ${interchange}.`,
  };
}

function unknown(verdictLine:string, reason?:string) {
  return {
    ok:true, dataMode:'live', source:'unavailable', kind:'connection', verdict:'unknown',
    chance:null, score:null, impossibleAt:null, marginMinutes:null, backups:[],
    verdictLine, reason, computedAt:new Date().toISOString(),
  } as const;
}

export async function liveConnection(body:string | undefined, refresh = false): Promise<ApiResult<ConnectionEvaluation>> {
  let request:unknown;
  try {
    request = JSON.parse(body ?? '');
  } catch {
    return invalid('Expected a JSON object.');
  }
  const guidance = 'Supply two real train numbers and the interchange station code.';
  if (!request || typeof request !== 'object' || Array.isArray(request)) return invalid(guidance);
  if ('fixtureCase' in request) delete request.fixtureCase;
  if (!validRequest(request)) return invalid(`${guidance} Include the IST transfer date and whole-minute allowances.`);
  const {train1Id,train2Id,serviceDate,interchange,walkMinutes,boardingBuffer} = request;
  if (![train1Id,train2Id].every(id=>/^[0-9]{5,6}$/.test(id))) return invalid(guidance);
  if (!await providerKey('RAILRADAR_API_KEY')) {
    return unknown(`Trains ${train1Id} and ${train2Id} could not be confirmed. RailRadar is not configured.`);
  }
  const lookup = await railRadar.resolvePair({
    incoming:{id:train1Id}, onward:{id:train2Id}, transferDate:serviceDate, interchange,
    nextDay:false, allowNextDay:true, walkMinutes, boardingBufferMinutes:boardingBuffer,
  },refresh);
  if ('unconfirmed' in lookup) {
    return unknown(`Train ${lookup.unconfirmed} could not be confirmed at ${interchange} for ${serviceDate}.`,lookup.reason);
  }
  const {pair} = lookup;
  const result = evaluateConnection(pair);
  if (result.verdict === 'unknown') return unknown(`Trains ${train1Id} and ${train2Id} could not be confirmed.`,result.reason);
  const {incoming,onward} = pair;
  const labels = ['Timing','Delay','Interchange'];
  return {
    ok:true, dataMode:'live', source:'railradar', provider:'RailRadar', kind:'connection', id:null,
    computedAt:pair.asOf, leg1:leg(incoming,incoming.expectedArrival ?? null,null,'live'),
    leg2:leg(onward,null,onward.expectedDeparture ?? null,'live'),
    interchange:{code:interchange,name:null}, walkMinutes, boardingBuffer, ...liveMargin(result,interchange),
    verdict:result.verdict, impossibleAt:result.impossibleAt,
    score:result.score, scoreLabel:result.label, chance:result.score, chanceSource:'heuristic',
    reasons:result.reasons.map((detail,i)=>({label:labels[i],detail})),
    assumptions:['RailRadar stop predictions with the submitted walk and boarding allowances.'],
    confidence:{level:'unknown',reason:'Uncalibrated model estimate.'}, backups:[],
    fogBandOnApproach:'unknown',
  };
}
