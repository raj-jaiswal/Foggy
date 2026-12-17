import type { RailPair } from '../core/railTypes.ts';

const pair: RailPair = {
  asOf: '2026-12-18T07:50+05:30',
  origin: 'PRYJ', interchange: 'DDU', destination: 'PNBE',
  transferDate: '2026-12-18', nextDay: false,
  walkMinutes: 8, boardingBufferMinutes: 4,
  incoming: {
    id: 'DEMO-IN', from: 'PRYJ', to: 'DDU', serviceDate: '2026-12-18',
    scheduledDeparture: '2026-12-18T05:30+05:30',
    scheduledArrival: '2026-12-18T08:00+05:30',
    reportedAt: '2026-12-18T07:48+05:30', delayMinutes: 10,
    cancelled: false, infeasible: false,
  },
  onward: {
    id: 'DEMO-OUT', from: 'DDU', to: 'PNBE', serviceDate: '2026-12-18',
    scheduledDeparture: '2026-12-18T08:29+05:30',
    scheduledArrival: '2026-12-18T12:00+05:30',
    reportedAt: '2026-12-18T07:49+05:30', delayMinutes: 2,
    cancelled: false, infeasible: false,
  },
  backups: [{
    id: 'DEMO-B', from: 'DDU', to: 'PNBE', serviceDate: '2026-12-18',
    scheduledDeparture: '2026-12-18T09:00+05:30',
    scheduledArrival: '2026-12-18T13:00+05:30',
    cancelled: false, infeasible: false,
  }],
};

export const syntheticRailCases = {
  safe: { ...pair, visibilityMeters: 5000 },
  tight: { ...pair, visibilityMeters: 600 },
  blocked: { ...pair, visibilityMeters: 40 },
} satisfies Record<string, RailPair>;
