import type { FogBand, Verdict } from './index.ts';

export interface TrainLeg {
  trainNumber: string;
  trainName: string | null;
  fromCode: string; fromName: string | null;
  toCode: string; toName: string | null;
  scheduledDeparture: string;
  scheduledArrival: string;
  expectedArrival: string | null;
  expectedDeparture: string | null;
  delayMinutes: number | null;
  delayKnown: boolean;
  delaySource: 'fixture' | 'live' | 'history' | 'assumed';
  platform: string | null;
  platformChangedFrom: string | null;
  reliability: 'solid' | 'fragile' | 'unknown';
  lastReportAt: string | null;
  positionNote: string | null;
}

export interface ConnectionVerdict {
  id: string | null;
  kind: 'connection';
  leg1: TrainLeg;
  leg2: TrainLeg;
  interchange: { code: string; name: string | null };
  walkMinutes: number;
  boardingBuffer: number;
  marginMinutes: number;
  chance: number | null;
  chanceSource: 'history' | 'heuristic' | null;
  assumptions: string[];
  verdict: Verdict;
  impossibleAt: string | null;
  verdictLine: string;
  reasons: { label: string; detail: string }[];
  confidence: { level: 'high' | 'fair' | 'low' | 'unknown'; reason: string };
  backups: BackupTrain[];
  fogBandOnApproach: FogBand | 'unknown';
  dataMode: 'live' | 'fixtures';
  computedAt: string;
}

export interface BackupTrain {
  trainNumber: string; trainName: string | null;
  departure: string; arrival: string;
  platform: string | null;
  arrivesLaterMinutes: number;
  note: string;
  runningToday: boolean | null;
  fromCode: string; toCode: string;
  availability: 'unverified';
}

