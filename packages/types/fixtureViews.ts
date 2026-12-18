export interface StationSnapshot {
  id: string;
  name: string;
  aqi: number;
  band: string;
  stale: boolean;
  age: string;
  updatedAt: string;
  scale: 'CPCB';
  dominant: string;
  pollutants: { name: string; value: number }[];
}

export interface StationData {
  source: 'synthetic fixture' | 'unavailable';
  stations: StationSnapshot[];
}

export interface RailOption {
  service: string;
  departure: string;
  arrival: string;
  deltaMinutes: number;
  cancelled: boolean;
}

export interface Alternatives {
  source: 'synthetic fixture';
  recommendation: RailOption;
  others: RailOption[];
}

export interface WakeRecheck {
  checkedAt: string;
  previousWake: string;
  newWake: string;
}
