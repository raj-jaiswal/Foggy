import assert from 'node:assert/strict';
import test from 'node:test';
import {
  recordSourceFailure,
  recordSourceSuccess,
  resetSourceTelemetry,
} from '../adapters/sourceTelemetry.ts';
import { RailQuota } from '../adapters/railQuota.ts';
import { MemoryQuotaStore, istMonth } from '../storage/quotaStore.ts';
import { MemoryWatchStore } from '../storage/watchStore.ts';
import { route } from './index.ts';

test('GET /sources reports CPCB outage, latency, call counts and 60-call RailRadar quota', async (t) => {
  process.env.DATA_MODE = 'live';
  delete process.env.RAILRADAR_MONTHLY_BUDGET;
  delete process.env.TABLE_NAME;
  resetSourceTelemetry();
  t.after(() => {
    process.env.DATA_MODE = 'fixtures';
    resetSourceTelemetry();
  });

  recordSourceFailure('cpcb', 'no_records', 412, true);
  recordSourceSuccess('openaq', 238, true);
  recordSourceSuccess('open-meteo', 145, true);

  const response = await route({ routeKey: 'GET /sources' }, new MemoryWatchStore());
  assert.equal(response.statusCode, 200);
  const body = JSON.parse(response.body);
  assert.equal(body.ok, true);
  assert.equal(body.dataMode, 'live');
  assert.equal(body.railQuota.budget, 60);
  assert.equal(body.railQuota.storage, 'memory');

  const cpcb = body.sources.find((s: { source: string }) => s.source === 'cpcb');
  assert.equal(cpcb.ok, false);
  assert.equal(cpcb.lastErrorCode, 'no_records');
  assert.equal(cpcb.latencyMs, 412);
  assert.equal(cpcb.callsThisMonth, 1);

  const openaq = body.sources.find((s: { source: string }) => s.source === 'openaq');
  assert.equal(openaq.ok, true);
  assert.equal(openaq.latencyMs, 238);
  assert.equal(openaq.callsThisMonth, 1);

  const rail = body.sources.find((s: { source: string }) => s.source === 'railradar');
  assert.equal(rail.budget, 60);
  assert.equal(rail.callsThisMonth, 0);
});

test('MemoryQuotaStore tracks monthly counts and RailQuota respects 60-call cap', async () => {
  const store = new MemoryQuotaStore();
  const month = istMonth(Date.parse('2026-12-20T18:00:00+05:30'));
  assert.equal(await store.read('railradar', month), 0);
  assert.equal(await store.increment('railradar', month), 1);
  assert.equal(await store.increment('railradar', month, 10), 10);
  assert.equal(await store.read('railradar', month), 10);

  const quota = new RailQuota(':memory:', { limit: 60, reserveCap: 56 });
  const now = Date.parse('2026-12-20T18:00:00+05:30');
  for (let i = 0; i < 56; i++) assert.equal(quota.reserve('key', now), true);
  assert.equal(quota.reserve('key', now), false);
});
