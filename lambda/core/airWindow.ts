import type { AirForecastHour, RankedAirWindow } from '../../packages/types/index.ts';

const minute = 60000;
const hour = 60 * minute;

function ist(ms: number) {
  return `${new Date(ms + 330 * minute).toISOString().slice(0, 23)}+05:30`;
}

/** Rank starts at now and each IST half-hour within the next 12 hours, allowing overlap. */
export function rankAirWindows(hours: AirForecastHour[], duration: number, now: number): RankedAirWindow[] {
  if (!Number.isInteger(duration) || duration < 1 || duration > 720 || !Number.isFinite(now)) return [];
  const byTime = new Map<number, AirForecastHour>();
  for (const sample of hours) {
    const time = Date.parse(sample.validAt);
    if (byTime.has(time)) return [];
    byTime.set(time, sample);
  }

  const candidates: RankedAirWindow[] = [];
  const length = duration * minute;
  const step = hour / 2;
  for (let start = now; start + length <= now + 12 * hour; start = (Math.floor(start / step) + 1) * step) {
    const end = start + length;
    let cursor = start;
    let weighted = 0;
    const contributions: RankedAirWindow['contributions'] = [];
    while (cursor < end) {
      // IST hours begin at UTC :30. Treat each forecast as constant on [validAt, validAt + 1h).
      const base = Math.floor((cursor + step) / hour) * hour - step;
      const sample = byTime.get(base);
      if (!sample || !Number.isFinite(sample.pm25) || sample.pm25 < 0) break;
      const age = now - Date.parse(sample.fetchedAt);
      if (!Number.isFinite(age) || age < 0 || age > 90 * minute) break;
      const overlap = Math.min(end, base + hour) - cursor;
      weighted += sample.pm25 * overlap;
      contributions.push({validAt: sample.validAt, pm25: sample.pm25, minutes: overlap / minute});
      cursor += overlap;
    }
    if (cursor === end) {
      candidates.push({start: ist(start), end: ist(end), averagePm25: weighted / length, contributions});
    }
  }
  // Sort before display rounding. Stable sort retains earlier starts on ties.
  return candidates.sort((a,b) => a.averagePm25 - b.averagePm25).slice(0,3)
    .map(slot => ({...slot, averagePm25: Number(slot.averagePm25.toFixed(2))}));
}
