import type { DatabaseSync } from 'node:sqlite';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const windowMs = 31 * 86400000;

// A conservative rolling window covers billing months with unknown start dates.
// Share the counter across local API and CLI processes, including failed attempts.
export class RailQuota {
  private db?: DatabaseSync;
  constructor(private file = resolve(process.env.AWS_LAMBDA_FUNCTION_NAME ? '/tmp' : '.', '.railradar-usage.sqlite')) {}

  private database() {
    if (!this.db) {
      const { DatabaseSync } = createRequire(resolve('package.json'))('node:sqlite') as typeof import('node:sqlite');
      const db = new DatabaseSync(this.file);
      db.exec('PRAGMA busy_timeout=1000; CREATE TABLE IF NOT EXISTS usage (fingerprint TEXT, at INTEGER, amount INTEGER)');
      this.db = db;
    }
    return this.db;
  }

  private update(id: string, now: number, floor: number, reserve: boolean) {
    const db = this.database();
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare('DELETE FROM usage WHERE at <= ?').run(now-windowMs);
      const row = db.prepare('SELECT SUM(amount) AS total FROM usage WHERE fingerprint=?').get(id);
      const used = Number(row?.total ?? 0);
      const extra = reserve ? Number(used < 460) : Math.max(0,floor-used);
      if (extra) db.prepare('INSERT INTO usage VALUES (?,?,?)').run(id,now,extra);
      db.exec('COMMIT');
      return used < 460;
    } catch {
      db.exec('ROLLBACK');
      throw Error('Quota unavailable');
    }
  }

  available(id: string, now: number) {
    return this.update(id,now,0,false);
  }

  reserve(id: string, now: number) {
    return this.update(id,now,0,true);
  }

  observe(id: string, now: number, headers: Headers) {
    const limit = headers.get('X-RateLimit-Limit-Month') ?? '500';
    const remaining = headers.get('X-RateLimit-Remaining-Month');
    if (remaining === null) return;
    if (!/^\d+$/.test(limit) || !/^\d+$/.test(remaining)) throw Error('Invalid quota');
    this.update(id,now,Number(limit)-Number(remaining),false);
  }
}
