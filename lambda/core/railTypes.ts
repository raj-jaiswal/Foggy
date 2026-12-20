export interface Service {
  id: string;
  serviceDate: string;
  from: string;
  to: string;
  scheduledDeparture: string;
  scheduledArrival: string;
  cancelled: boolean;
  infeasible: boolean;
}

export interface TimedService extends Service {
  reportedAt?: string;
  expectedArrival?: string;
  expectedDeparture?: string;
  platform?: string;
  delayMinutes?: number | null;
}

export interface RailPair {
  asOf: string;
  origin: string;
  interchange: string;
  destination: string;
  transferDate: string;
  nextDay: boolean;
  incoming: TimedService;
  onward: TimedService;
  historyMeanMinutes?: number;
  visibilityMeters?: number | null;
  walkMinutes: number;
  boardingBufferMinutes: number;
  backups: Service[];
}
