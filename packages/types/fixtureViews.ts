export interface StationSnapshot {
  id: string;
  name: string;
  aqi: number | null;
  band: string;
  stale: boolean;
  age: string;
  updatedAt: string;
  scale: 'CPCB';
  dominant: string | null;
  pollutants: { name: string; value: number; min?: number; max?: number }[];
}

export interface OpenAQStation {
  id: string;
  name: string;
  distanceMeters: number;
  provider: string;
  owner: string;
  pm25: { value: number; unit: string; time: string };
}

export type StationData = {
  source: 'openaq';
  reason?: never;
  stations: OpenAQStation[];
} | {
  source: 'synthetic fixture' | 'CPCB' | 'unavailable';
  reason?: 'missing_key' | 'http_status' | 'bad_envelope' | 'city_mismatch' | 'no_records'
    | 'no_usable_records' | 'timeout' | 'fetch_error' | 'page_limit';
  message?: string;
  stations: StationSnapshot[];
};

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
