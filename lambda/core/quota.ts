export const DEFAULT_RAILRADAR_MONTHLY_QUOTA = 500;
export const DEFAULT_RAILRADAR_GUARD_LIMIT = 460;

export interface QuotaStore {
  getCount(monthKey: string): Promise<number>;
  incrementAndGet(monthKey: string): Promise<number>;
}

export interface QuotaCheckResult {
  allowed: boolean;
  used: number;
  limit: number;
  guardLimit: number;
  monthKey: string;
}

export function railQuotaMonthKey(now: Date): string {
  const istMs = now.getTime() + 330 * 60_000;
  const d = new Date(istMs);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `QUOTA#RAILRADAR#${yyyy}-${mm}`;
}

/** Checks and increments the monthly RailRadar quota, blocking calls at 460. */
export async function reserveRailRadarCall(
  store: QuotaStore,
  now: Date,
  opts?: { monthlyLimit?: number; guardLimit?: number }
): Promise<QuotaCheckResult> {
  const limit = opts?.monthlyLimit ?? DEFAULT_RAILRADAR_MONTHLY_QUOTA;
  const guardLimit = opts?.guardLimit ?? DEFAULT_RAILRADAR_GUARD_LIMIT;
  const monthKey = railQuotaMonthKey(now);

  const current = await store.getCount(monthKey);
  if (current >= guardLimit) {
    return {
      allowed: false,
      used: current,
      limit,
      guardLimit,
      monthKey,
    };
  }

  const next = await store.incrementAndGet(monthKey);
  if (next > guardLimit) {
    return {
      allowed: false,
      used: next,
      limit,
      guardLimit,
      monthKey,
    };
  }

  return {
    allowed: true,
    used: next,
    limit,
    guardLimit,
    monthKey,
  };
}

export class InMemoryQuotaStore implements QuotaStore {
  private counts = new Map<string, number>();

  constructor(initial?: Record<string, number>) {
    if (initial) {
      for (const [k, v] of Object.entries(initial)) {
        this.counts.set(k, v);
      }
    }
  }

  async getCount(monthKey: string): Promise<number> {
    return this.counts.get(monthKey) ?? 0;
  }

  async incrementAndGet(monthKey: string): Promise<number> {
    const next = (this.counts.get(monthKey) ?? 0) + 1;
    this.counts.set(monthKey, next);
    return next;
  }
}
