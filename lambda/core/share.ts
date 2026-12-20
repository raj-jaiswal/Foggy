import { createHash, randomBytes } from 'node:crypto';
import type { SavedWatch, ShareSnapshot } from '../../packages/types/index.ts';
import { PLACE_OPTIONS } from '../../packages/types/places.ts';

export const lifetime = 7 * 86400;
export const perMinute = 10;
export const maxBytes = 2 * 1024 * 1024;
export const newToken = () => randomBytes(32).toString('base64url');

export function shareHash(token: unknown) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token) ||
      Buffer.from(token,'base64url').toString('base64url') !== token) return null;
  return createHash('sha256').update(token).digest('hex');
}

// Station labels from the RailRadar sample route and its endpoints.
const stations = new Map([
  ['DDU','Pt. Deen Dayal Upadhyaya Jn'], ['PNBE','Patna'], ['NDLS','New Delhi'],
  ['ARA','Ara'], ['BXR','Buxar'],
]);

// Never forward free-form verdict text, which may mention backup train numbers.
export function snapshotFor(watch: SavedWatch): ShareSnapshot {
  if (watch.kind === 'connection') {
    const { verdict, marginMinutes, chance, dataMode } = watch.verdict;
    const label = {safe:'Safe', tight:'Tight', blocked:'Blocked', unknown:'Cannot confirm'}[verdict];
    return {
      kind:'connection', chance:verdict === 'unknown' ? null : chance,
      verdictLine:verdict === 'unknown' ? label :
        `${label} · ${Math.abs(marginMinutes)} min ${marginMinutes < 0 ? 'short' : 'spare'}`,
      placeLabel:watch.verdict.interchange.name || stations.get(watch.verdict.interchange.code)
        || stations.get(watch.verdict.leg2.toCode) || watch.verdict.leg2.toName || 'Place unavailable',
      date:watch.inputs.serviceDate,
      attribution:dataMode === 'fixtures' ? 'Foggy · Synthetic model estimate' : 'Foggy · RailRadar model estimate',
    };
  }
  const { inputs, plan } = watch;
  const demo = plan.dataMode === 'fixtures';
  const known = inputs.routeSource && PLACE_OPTIONS.find(p =>
    p.lat === inputs.destLat && p.lng === inputs.destLng);
  return {
    kind:'wake', chance:null, verdictLine:'Wake up', wakeTime:plan.wakeBy.slice(11,16),
    placeLabel:known?.cpcbCity ?? (demo ? 'Patna' : 'India'),
    date:plan.wakeBy.slice(0,10),
    attribution:demo ? 'Foggy · Synthetic wake plan' : 'Foggy · Open-Meteo forecast',
  };
}
