import { railRadar, type RailJourney } from '../adapters/railRadar.ts';
import { evaluateConnection } from '../core/connectionEngine.ts';
import { syntheticRailCases } from '../fixtures/railCases.ts';

type EvaluationRequest =
  | { mode: 'fixtures'; scenario: keyof typeof syntheticRailCases }
  | { mode: 'live'; journey: RailJourney };

/** Evaluate a named synthetic case or abstain until verified live inputs are available. */
export async function railEvaluation(request: EvaluationRequest) {
  if (request.mode === 'live') {
    const pair = await railRadar.verifiedPair(request.journey);
    const result = evaluateConnection(pair);
    return { source: result.verdict === 'unknown' ? 'unavailable' : 'railradar', ...result };
  }
  const pair = syntheticRailCases[request.scenario];
  return { source: 'synthetic fixture', asOf: pair.asOf, ...evaluateConnection(pair) };
}
