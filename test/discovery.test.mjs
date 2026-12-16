import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createClient } from '../src/client.mjs';
import { publicApp } from '../src/public-http.mjs';

const place = { id: 'nz-queenstown', nameZh: '皇后镇', nameEn: 'Queenstown', parentId: 'nz-south-island', level: 'city', countryCode: 'NZ' };
const segment = { destinationId: place.id, startDate: '2031-12-30', endDate: '2032-01-03' };
const group = {
  id: 7, title: '跨年徒步', status: 'open', circle: 'public', remainingSpots: 2, capacity: 4, memberCount: 2,
  budget: { currency: 'NZD', min: 100, max: 200, contact: 'discard-me' },
  segment: { ...segment, destinationLabel: '新西兰 · 南岛 · 皇后镇' },
  destinations: [{ ...place, authorEmail: 'discard-me' }],
  itinerary: [{ destinationId: place.id, startDate: null, endDate: null, note: '山路', private: 'discard-me' }],
  dailyPlan: [{ date: '2032-01-01', notes: '散步', private: 'discard-me' }],
  host: { name: 'discard-me' }, sharePath: '/discard-me', socialProfiles: ['discard-me'],
};
const page = { groups: [group], hasMore: true, nextCursor: '7' };

async function start(t, handler) {
  const server = createServer(handler).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  return 'http://127.0.0.1:' + server.address().port;
}

async function upstream(t) {
  const calls = [];
  const baseUrl = await start(t, (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    calls.push({ path: url.pathname, params: Object.fromEntries(url.searchParams),
      auth: req.headers.authorization, cookie: req.headers.cookie, method: req.method });
    const output = {
      '/api/travel-matching/destinations/search': { coverage: 'world', version: 2, destinations: [place], hasMore: false },
      '/api/travel-groups': page, '/api/travel-groups/7': { group },
    }[url.pathname];
    if (!output) res.statusCode = 404;
    res.end(JSON.stringify(output ?? { code: 'GROUP_NOT_FOUND', error: 'discard-me' }));
  }) + '/api';
  return { calls, baseUrl };
}

test('public discovery uses global search, location scope, inclusive dates and a credential-free projection', async t => {
  const { baseUrl, calls } = await upstream(t);
  const client = createClient({ baseUrl, token: 'discard-me' });
  const places = await client.destinations({ q: ' 皇后镇 ', countryCode: 'nz', limit: 1 });
  assert.equal(places.destinations[0].id, place.id);
  assert.deepEqual(calls[0].params, { q: '皇后镇', countryCode: 'NZ', limit: '1' });
  const input = { destinationId: place.id, startDate: '2031-12-31', endDate: '2032-01-06', cursor: '2' };
  const list = await client.searchTrips({ ...input, keyword: 'queenstown' });
  assert.deepEqual(calls[1].params, { ...input, destinationScope: 'within', circle: 'public' });
  assert.deepEqual(list.trips[0].tripDateOverlap, { startDate: '2031-12-31', endDate: '2032-01-03', days: 4 });
  const empty = await client.searchTrips({ keyword: '其他省份' });
  assert.deepEqual(empty, { trips: [], searchedOnPage: 1, nextCursor: '7', hasMore: true });
  const detail = await client.tripDetail({ groupId: 7 });
  assert.equal(detail.itinerary[0].startDate, null);
  assert.equal(detail.itinerary[0].note, '山路');
  assert.equal(detail.dailyPlan[0].notes, '散步');
  assert.deepEqual(calls[3].params, { circle: 'public' });
  assert.doesNotMatch(JSON.stringify([list, detail]), /discard-me/);
  await assert.rejects(client.tripDetail({ groupId: 8 }), e => e.code === 'GROUP_NOT_FOUND' && !e.message.includes('discard-me'));
  assert.ok(calls.every(c => !c.auth && !c.cookie && c.method === 'GET'));
});

test('CLI routes guest searches and validates filter pairs before making a request', async t => {
  const { baseUrl, calls } = await upstream(t);
  const run = async (...args) => JSON.parse((await promisify(execFile)(process.execPath, ['bin/trackyourworld.mjs', ...args], {
    env: { TRACKYOURWORLD_API_BASE_URL: baseUrl, TRACKYOURWORLD_TOKEN: 'discard-me' },
  })).stdout);
  assert.equal((await run('destinations', '--country', 'nz', '--q', '皇后镇', '--json')).coverage, 'world');
  const list = await run('search-trips', '--destination', place.id, '--scope', 'exact', '--start', '2032-01-01', '--end', '2032-01-01');
  assert.equal(list.trips[0].tripDateOverlap.days, 1);
  assert.equal(calls[1].params.destinationScope, 'exact');
  assert.equal((await run('trip-detail', '--id', '7')).groupId, 7);
  await assert.rejects(run('search-trips', '--end', '2032-01-01'));
  assert.equal(calls.length, 3);
  assert.ok(calls.every(c => !c.auth));
});

test('invalid filters, impossible dates, arbitrary endpoints and unsafe numbers fail locally', () => {
  const client = createClient({ baseUrl: 'http://127.0.0.1:1/api' });
  for (const input of [{ countryCode: 'abc' }, { q: '  ' }, { q: 'n', limit: 101 }, { limit: 1 }, { token: 'no' }]) {
    assert.throws(() => client.destinations(input), { code: 'INVALID_INPUT' });
  }
  for (const input of [{ circle: 'work' }, { destinationScope: 'exact' }, { cursor: '9007199254740993' },
    { destinationId: '../other' }, { startDate: '2031-04-01' }, { startDate: '2031-03-01', endDate: '2031-02-28' },
    { startDate: '2031-02-29', endDate: '2031-05-01' }, { startDate: '2031-01-01', endDate: '2033-01-01' }]) {
    assert.throws(() => client.searchTrips(input), { code: 'INVALID_INPUT' });
  }
  for (const groupId of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, '7/other']) {
    assert.throws(() => client.tripDetail({ groupId }), { code: 'INVALID_INPUT' });
  }
});

test('mismatched private scope, group ID or audience fails closed without a second public lookup', async t => {
  let calls = 0;
  const baseUrl = await start(t, (req,res) => {
    calls++;
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.endsWith('my-circles')) {
      assert.equal(req.headers.authorization, 'Bearer test');
      assert.equal(url.searchParams.get('schoolAudience'), 'campus-email-v1');
      res.end(JSON.stringify({ ...page, schoolAudience: 'campus-email-v1', scope: 'school' }));
    } else if (url.pathname.endsWith('/8')) res.end(JSON.stringify({ group }));
    else res.end(JSON.stringify({ ...page, groups: [{ ...group, circle: 'work' }] }));
  }) + '/api';
  const client = createClient({ baseUrl, token: 'test' });
  await assert.rejects(client.groups({ circle: 'school' }), { code: 'UNSUPPORTED_SCOPE' });
  await assert.rejects(client.groups({ circle: 'work' }), { code: 'UNSUPPORTED_SCOPE' });
  await assert.rejects(client.tripDetail({ groupId: 8 }), { code: 'INVALID_RESPONSE' });
  await assert.rejects(client.searchTrips(), { code: 'INVALID_RESPONSE' });
  assert.equal(calls, 4);
});

test('HTTP MCP exposes exactly three read-only tools, with no files, private queries, writes or forwarded credentials', async t => {
  const { baseUrl, calls } = await upstream(t);
  const endpoint = await start(t, publicApp({ baseUrl })) + '/mcp';
  const mcp = new Client({ name: 'test', version: '1' });
  const transport = new StreamableHTTPClientTransport(new URL(endpoint), {
    requestInit: { headers: { Authorization: 'Bearer discard-me', Cookie: 'auth_token=discard-me' } },
  });
  await mcp.connect(transport);
  t.after(() => mcp.close());
  const { tools } = await mcp.listTools();
  assert.deepEqual(tools.map(t => t.name).sort(), ['destinations', 'search_trips', 'trip_detail']);
  assert.ok(tools.every(t => t.annotations.readOnlyHint && t.annotations.openWorldHint && !t.annotations.destructiveHint));
  for (const [name, args] of [['destinations',{ q: '皇后镇' }], ['search_trips',{}], ['trip_detail',{ groupId: 7 }]]) {
    const r = await mcp.callTool({ name, arguments: args });
    assert.ok(!r.isError);
    assert.deepEqual(r.structuredContent, JSON.parse(r.content[0].text));
    assert.doesNotMatch(JSON.stringify(r), /discard-me/);
  }
  for (const [name, args] of [['account_status',{}], ['publish_plan',{}], ['plans',{}], ['footprint_summary',{}],
    ['search_trips',{ circle:'school' }], ['search_trips',{ token:'discard-me' }], ['destinations',{}]]) {
    assert.equal((await mcp.callTool({ name, arguments: args })).isError, true);
  }
  const guest = createClient({ baseUrl, publicOnly: true, token: 'discard-me' });
  await assert.rejects(guest.plans(), { code: 'PUBLIC_ONLY' });
  await assert.rejects(guest.publishPlan({ segments: [segment], visibility: 'public' }), { code: 'PUBLIC_ONLY' });
  assert.equal(calls.length, 3);
  assert.ok(calls.every(c => c.method === 'GET' && !c.auth && !c.cookie));
});

test('HTTP front end limits request size and rate and declines unrelated origins, batches and invalid methods', async t => {
  const endpoint = await start(t, publicApp({ perMinute: 5 })) + '/mcp';
  const post = (body, extra = {}) => fetch(endpoint, { method: 'POST', body, headers: { 'content-type': 'application/json', ...extra } });
  assert.equal((await fetch(endpoint)).status, 405);
  assert.equal((await post('{}', { origin: 'https://example.invalid' })).status, 403);
  assert.equal((await post('[]')).status, 400);
  assert.equal((await post('[' + ' '.repeat(17000) + ']')).status, 413);
  const malformed = await post('{"key":"discard-me"');
  assert.equal(malformed.status, 400);
  assert.doesNotMatch(await malformed.text(), /discard-me/);
  assert.equal((await post('{}')).status, 429);
});
