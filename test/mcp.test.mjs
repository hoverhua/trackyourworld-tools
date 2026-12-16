import assert from 'node:assert/strict';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createTrackYourWorldServer } from '../src/mcp-server.mjs';

async function connect(t, clientFactory) {
  const server = createTrackYourWorldServer(clientFactory);
  const client = new Client({ name: 'trackyourworld-test', version: '1.0.0' });
  const [serverTransport, clientTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  t.after(async () => {
    await client.close();
    await server.close();
  });
  return client;
}

test('identifies the two mutation tools and summarizes checkins without an API client', async (t) => {
  let factoryCalls = 0;
  const client = await connect(t, () => {
    factoryCalls++;
    throw new Error('network unavailable');
  });
  assert.equal(client.getServerVersion().name, 'trackyourworld');
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map(tool => tool.name).sort(),
    ['account_status', 'destinations', 'events', 'footprint_summary', 'groups', 'hotspots', 'matches',
      'plans', 'publish_plan', 'search_trips', 'trip_detail', 'update_plan', 'verification_status']);
  assert.deepEqual(tools.filter(tool => !tool.annotations.readOnlyHint).map(tool => tool.name).sort(), ['publish_plan', 'update_plan']);
  assert.equal(tools.find(tool => tool.name === 'update_plan').annotations.destructiveHint, true);
  assert.equal(tools.find(tool => tool.name === 'publish_plan').annotations.idempotentHint, false);
  assert.equal(tools.find(tool => tool.name === 'footprint_summary').annotations.openWorldHint, false);

  const data = JSON.stringify({ checkins: [{ placeName: '杭州', country: '中国', lat: 30.2, lng: 120.2 }] });
  const result = await client.callTool({ name: 'footprint_summary', arguments: { data } });
  assert.ok(!result.isError);
  const summary = JSON.parse(result.content[0].text);
  assert.equal(summary.visits, 1);
  assert.equal(summary.uniquePlaces, 1);
  assert.equal(summary.identifiedCountries, 1);
  const path = await client.callTool({ name: 'footprint_summary', arguments: { data: '/etc/passwd' } });
  assert.equal(path.isError, true);
  assert.equal(factoryCalls, 0);
});

test('passes validated arguments to the shared client and returns its response', async (t) => {
  const cases = [
    ['destinations', undefined],
    ['events', undefined],
    ['hotspots', { limit: 8 }],
    ['groups', { cursor: '7' }],
    ['matches', { cursor: '12:41' }],
  ];
  const calls = [];
  const api = Object.fromEntries(cases.map(([name]) => [name, async (input) => {
    calls.push([name, input]);
    return { result: name };
  }]));
  const client = await connect(t, () => api);
  for (const [name, input] of cases) {
    const result = await client.callTool({ name, arguments: input ?? {} });
    assert.ok(!result.isError);
    assert.deepEqual(JSON.parse(result.content[0].text), { result: name });
  }
  assert.deepEqual(calls, cases);
});

test('rejects unsupported arguments and keeps internal errors out of tool output', async (t) => {
  let calls = 0;
  const api = { groups() { calls++; throw new Error('secret-test-credential'); } };
  const client = await connect(t, () => api);
  for (const [name, input] of [
    ['groups', { cursor: '0' }],
    ['groups', { cursor: '9007199254740992' }],
    ['matches', { cursor: '7' }],
    ['matches', { planId: 7 }],
    ['hotspots', { limit: 201 }],
    ['events', { token: 'not-an-accepted-parameter' }],
    ['account_status', { password: 'sensitive' }],
    ['verification_status', { code: '123456' }],
    ['publish_plan', { segments: [], visibility: 'public' }],
    ['update_plan', { planId: 1, visibility: 'elsewhere' }],
    ['update_plan', { planId: 1, status: 'paused' }],
  ]) {
    const rejected = await client.callTool({ name, arguments: input });
    assert.equal(rejected.isError, true);
  }
  assert.equal(calls, 0);
  const result = await client.callTool({ name: 'groups', arguments: {} });
  assert.equal(calls, 1);
  assert.equal(result.isError, true);
  assert.doesNotMatch(JSON.stringify(result), /secret-test-credential/);
});

test('MCP publishes, edits and queries plans with explicit scopes and no identity parameters', async t => {
  const segment = { destinationId: 'nz-queenstown', startDate: '2027-04-03', endDate: '2027-04-06' };
  const create = { segments: [segment], visibility: 'school', budget: { currency: 'NZD', min: 200, max: 450 } };
  const update = { planId: 4, budget: null, status: 'published', expectedUpdatedAt: '2027-01-01T09:10:11.123Z' };
  const cases = [
    ['publish_plan', 'publishPlan', create],
    ['update_plan', 'updatePlan', update],
    ['plans', 'plans', undefined],
    ['matches', 'matches', { scope: 'school', cursor: '1:4' }],
    ['account_status', 'accountStatus', undefined],
    ['verification_status', 'verificationStatus', undefined],
  ];
  const calls = [];
  const api = Object.fromEntries(cases.map(([, method]) => [method, async input => {
    calls.push([method, input]);
    return { ok: true };
  }]));
  const mcp = await connect(t, () => api);
  for (const [name,, input] of cases) {
    const result = await mcp.callTool({ name, arguments: input ?? {} });
    assert.ok(!result.isError, JSON.stringify(result));
  }
  assert.deepEqual(calls, cases.map(([, method, input]) => [method, input]));
  for (const invalid of [
    { ...create, visibility: undefined },
    { ...create, approvedCompany: 'Acme' },
    { ...create, budget: { currency: 'USD', min: 300, max: 200 } },
    { ...create, segments: [{ ...segment, endDate: '2027-02-30' }] },
  ]) {
    const result = await mcp.callTool({ name: 'publish_plan', arguments: invalid });
    assert.equal(result.isError, true);
  }
  assert.equal(calls.length, cases.length);
});
