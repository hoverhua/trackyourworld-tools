import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { clientFiles, root } from './build-clients.mjs';
import { clientArchives } from './pack-clients.mjs';

const files = await clientFiles();
const { version } = files;
const expected = await clientArchives(files);
const dist = join(root, 'dist');
const names = [...expected.keys(), 'trackyourworld-tools-' + version + '.tgz',
  'trackyourworld-codex-plugin-' + version + '.zip'];
const sums = (await readFile(join(dist, 'SHA256SUMS'), 'utf8')).trimEnd().split('\n');
assert.equal(sums.length, names.length);
for (const name of names) {
  const hash = createHash('sha256').update(await readFile(join(dist, name))).digest('hex');
  assert.ok(sums.includes(hash + '  ' + name), 'Bad or missing checksum for ' + name);
}
for (const [path, data] of files.content) {
  assert.ok((await readFile(join(root, path))).equals(Buffer.from(data)), 'Out of date: ' + path);
}
for (const [name, entries] of expected) {
  const zip = join(dist, name);
  const list = execFileSync('unzip', ['-Z1', zip], {encoding:'utf8'}).trimEnd().split('\n');
  assert.deepEqual(list.sort(), [...entries.keys()].sort(), 'Unexpected files in ' + name);
  for (const [file, bytes] of entries) {
    const actual = execFileSync('unzip', ['-p', zip, file], {maxBuffer: 4 * 1024 * 1024});
    assert.ok(actual.equals(Buffer.from(bytes)), 'Content mismatch: ' + name + '/' + file);
  }
  console.log('OK', name, entries.size, 'files');
}
console.log('Verified', names.length, 'release checksums.');

if (process.argv.includes('--online')) {
  const entry = JSON.parse(await readFile(join(root, 'server.json'), 'utf8'));
  const client = new Client({name: 'trackyourworld-client-check', version});
  const query = async (name, args = {}) => {
    const result = await client.callTool({name, arguments: args});
    assert.ok(!result.isError, name + ' failed');
    return result.structuredContent;
  };
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(entry.remotes[0].url)));
    assert.equal(client.getServerVersion().version, entry.version, 'Update server.json for the deployed gateway');
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map(tool => tool.name).sort(), ['destinations','search_trips','trip_detail']);
    assert.ok(tools.every(tool => tool.annotations?.readOnlyHint === true));
    const places = await query('destinations', {q: '皇后镇', countryCode: 'NZ'});
    assert.ok(places.destinations.some(place => place.id === 'nz-queenstown'));
    const { trips } = await query('search_trips');
    assert.ok(Array.isArray(trips));
    if (trips.length) {
      const { groupId } = trips[0];
      assert.equal((await query('trip_detail', {groupId})).groupId, groupId);
    }
    const invalid = await client.callTool({name: 'trip_detail', arguments: {groupId: -1}});
    assert.equal(invalid.isError, true, 'Negative group ID must be rejected');
    console.log('Public MCP OK. Three read-only tools. Detail check:', trips.length ? 'passed' : 'no active trips');
  } finally {
    await client.close();
  }
}
