import type { ConnectionEvaluationRequest, DepartureInput } from '@foggy/types';

/** Shared sample inputs for Departure preview so Today and /departure/ cannot drift. */
export const DEPARTURE_SAMPLE_INPUT: DepartureInput = {
  deadline: '2026-12-18T09:00:00+05:30',
  routeMinutes: 26,
  routeSource: 'fixture',
  parkAndWalkMinutes: 5,
  bufferMinutes: 10,
  prepMinutes: 45,
  fogExtraMinutes: 8,
};

/** Shared fixture defaults for S4 (/watch/connection/new/) and S5 (/watch/[id]/). */
export const CONNECTION_EVALUATION_DEFAULTS: ConnectionEvaluationRequest = {
  train1Id: 'DEMO-IN',
  train2Id: 'DEMO-OUT',
  serviceDate: '2026-12-18',
  interchange: 'DDU',
  walkMinutes: 8,
  boardingBuffer: 4,
  fixtureCase: 'safe',
};
