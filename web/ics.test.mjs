import assert from 'node:assert/strict';
import test from 'node:test';
import { buildDepartureIcs } from './src/lib/ics.ts';

function calendar(dataMode) {
  return buildDepartureIcs({
    id: 'wake-test',
    createdAt: '2026-12-17T18:00:00Z',
    inputs: { routeId: 'manual', mode: 'car' },
    plan: {
      dataMode,
      source: dataMode === 'live' ? 'open-meteo' : 'synthetic fixture',
      wakeBy: '2026-12-18T07:44:00+05:30',
      leaveBy: '2026-12-18T08:29:00+05:30',
      deadline: '2026-12-18T09:00:00+05:30',
    },
  });
}

test('wake calendar sets one display alarm at the UTC event start and uses CRLF', () => {
  for (const mode of ['live', 'fixtures']) {
    const output = calendar(mode);
    assert.equal(output.replaceAll('\r\n', '').match(/[\r\n]/), null);
    const lines = output.split('\r\n');
    assert.ok(lines.includes('DTSTART:20261218T021400Z'));
    const start = lines.indexOf('BEGIN:VALARM');
    assert.ok(start > lines.indexOf('BEGIN:VEVENT'));
    assert.equal(start, lines.lastIndexOf('BEGIN:VALARM'));
    assert.deepEqual(lines.slice(start, start + 6), [
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      'DESCRIPTION:Wake up for your Foggy deadline',
      'TRIGGER:PT0M',
      'END:VALARM',
      'END:VEVENT',
    ]);
  }
});

test('live summary uses wake and deadline times while fixtures retain the demo label', () => {
  const live = calendar('live');
  assert.ok(live.split('\r\n').includes('SUMMARY:Foggy: wake 07:44 for your 09:00 deadline'));
  assert.doesNotMatch(live, /synthetic demo/i);
  assert.match(calendar('fixtures'), /SUMMARY:Foggy synthetic demo: wake .*07:44 IST/);
});
