import assert from 'node:assert/strict';
import test from 'node:test';
delete process.env.OPENAQ_API_KEY;
import { stationPlace } from './src/lib/fixtures.ts';
import { fetchStations } from './src/lib/api.ts';
import { route } from '../lambda/api/index.ts';
import { MemoryWatchStore } from '../lambda/storage/watchStore.ts';

test('New Delhi uses Delhi for list, detail and provider queries; empty Mussoorie names the city', async t => {
  process.env.DATA_MODE = 'live';
  process.env.DATA_GOV_IN_API_KEY = 'offline';
  process.env.NEXT_PUBLIC_API_BASE = 'http://localhost';
  const queries = [];
  const filters = [];
  t.mock.method(globalThis, 'fetch', async input => {
    const url = new URL(input);
    if (url.hostname === 'localhost') {
      const queryStringParameters = Object.fromEntries(url.searchParams);
      queries.push(queryStringParameters);
      const response = await route({ routeKey:'GET /air/stations', queryStringParameters }, new MemoryWatchStore());
      return new Response(response.body);
    }
    filters.push(url.searchParams.get('filters[city]'));
    return Response.json({status:'ok', count:0, total:0, offset:'0', records:[]});
  });
  const city = stationPlace('New Delhi').cpcbCity;
  assert.equal(stationPlace(city).label, 'New Delhi');
  await fetchStations(city);
  await fetchStations(stationPlace(city).cpcbCity, 'station-id');
  const empty = await fetchStations(stationPlace('Mussoorie').cpcbCity);
  assert.deepEqual(queries,[{city:'Delhi'},{city:'Delhi',id:'station-id'},{city:'Mussoorie'}]);
  assert.deepEqual(filters,['Delhi','Delhi','Mussoorie']);
  assert.equal(empty.source,'unavailable');
  assert.match(empty.message,/Mussoorie/);
});
