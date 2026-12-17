import type { RailPair } from '../core/railTypes.ts';

// Internal normalized boundary only. No provider endpoint or wire schema is assumed.
export interface RailRadarAdapter {
  verifiedPair(request: Pick<RailPair, 'origin' | 'interchange' | 'destination' | 'transferDate'>): RailPair | null;
}

export const railRadar: RailRadarAdapter = {
  verifiedPair: () => null,
};
