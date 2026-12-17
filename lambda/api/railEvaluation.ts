import { railRadar } from '../adapters/railRadar.ts';
import { evaluateConnection } from '../core/connectionEngine.ts';
import type { RailPair } from '../core/railTypes.ts';
import { syntheticRailCases } from '../fixtures/railCases.ts';

type EvaluationRequest =
  | { mode: 'fixtures'; scenario: keyof typeof syntheticRailCases }
  | { mode: 'live'; journey: Pick<RailPair, 'origin' | 'interchange' | 'destination' | 'transferDate'> };

/** Evaluate a named synthetic case or abstain until verified live inputs are available. */
export function railEvaluation(request: EvaluationRequest) {
  if (request.mode === 'live') {
    return { source: 'unavailable', ...evaluateConnection(railRadar.verifiedPair(request.journey)) };
  }
  const pair = syntheticRailCases[request.scenario];
  return { source: 'synthetic fixture', asOf: pair.asOf, ...evaluateConnection(pair) };
}
