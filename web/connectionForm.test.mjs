import assert from 'node:assert/strict';
import test from 'node:test';
import { connectionRequest, INITIAL_CONNECTION_FORM } from './src/lib/connectionForm.ts';
import { CONNECTION_EVALUATION_DEFAULTS } from './src/lib/demoInputs.ts';

const request = changes => connectionRequest({ ...INITIAL_CONNECTION_FORM, ...changes });

test('connection form starts with the sample and normalizes a custom pair', () => {
  const { fixtureCase, ...defaults } = CONNECTION_EVALUATION_DEFAULTS;
  assert.deepEqual(request({}), defaults);
  assert.deepEqual(request({
    train1Id: 'a-1', train2Id: '01234', serviceDate: '2028-02-29', interchange: 'pnbe',
    walkMinutes: '0', boardingBuffer: '180',
  }), {
    train1Id: 'A-1', train2Id: '01234', serviceDate: '2028-02-29', interchange: 'PNBE',
    walkMinutes: 0, boardingBuffer: 180,
  });
});

test('both train IDs reject missing, invalid and overlong values', () => {
  for (const field of ['train1Id', 'train2Id']) {
    for (const id of ['', 'AB 12', 'A/B', '12345678901']) assert.equal(request({ [field]: id }), null);
  }
});

test('journey date must exist and use YYYY-MM-DD', () => {
  for (const serviceDate of ['2027-02-29', '2026-04-31', '2026-13-05', '2026-1-01', '']) {
    assert.equal(request({ serviceDate }), null);
  }
});

test('interchange accepts only two to five letters', () => {
  for (const interchange of ['A', 'B2', 'ABCDEF', '']) assert.equal(request({ interchange }), null);
});

test('both allowances require whole minutes within 0 to 180', () => {
  for (const field of ['walkMinutes', 'boardingBuffer']) {
    for (const value of ['-1', '181', '3.5', '1e2', '']) assert.equal(request({ [field]: value }), null);
  }
});
