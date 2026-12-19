import { ist } from '../core/railTime.ts';
import { nextDemoDeadline } from '../../packages/types/demoDeadline.ts';

/** Anchor the synthetic route and forecast to the next demo deadline, without provider calls. */
export function departureFixture(now: number) {
  const deadline = Date.parse(nextDemoDeadline(now));
  const before = (hours: number) => {
    const local = new Date(deadline - hours * 3600000 + 330 * 60000);
    return `${local.toISOString().slice(0, 19)}+05:30`;
  };
  return {
    routeId: 'patna-demo',
    freeFlowSeconds: 1560,
    asOf: ist(Math.min(now, Date.parse(before(11)))),
    hours: [10, 9, 2, 1, 0].map(offset => ({
      validAt: before(offset),
      meters: offset === 0 ? 1200 : 600,
    })),
  };
}
