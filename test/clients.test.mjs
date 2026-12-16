import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { clientFiles, plugin, root, skill } from '../scripts/build-clients.mjs';
import { clientArchives } from '../scripts/pack-clients.mjs';

const files = await clientFiles();
const { content, version } = files;
const json = name => JSON.parse(content.get(name));
const url = 'https://api.trackyourworld.cn/mcp';
const repository = 'https://github.com/hoverhua/trackyourworld-tools';
const neutral = {mcpServers: {trackyourworld: {url}}};
const http = {mcpServers: {trackyourworld: {type: 'http', url}}};
const read = file => readFile(join(root, file), 'utf8');

test('published files match the generator and all new marketplaces isolate the guest plugin', async () => {
  for (const [file, data] of content) {
    assert.ok((await readFile(join(root, file))).equals(Buffer.from(data)), file);
  }
  for (const vendor of ['claude','cursor','codebuddy','qoder']) {
    const hidden = '.' + vendor + '-plugin';
    const catalog = json(hidden + '/marketplace.json');
    assert.equal(catalog.name, 'trackyourworld');
    assert.equal(catalog.metadata.version, version);
    assert.equal(catalog.plugins.length, 1);
    const [listing] = catalog.plugins;
    assert.equal(listing.name, plugin);
    const folder = 'plugins/' + (vendor === 'claude' ? 'claude-code' : vendor) + '/';
    assert.equal(listing.source + '/', './' + folder);
    const manifest = json(folder + hidden + '/plugin.json');
    assert.equal(manifest.version, version);
    assert.equal(manifest.name, plugin);
    assert.equal(manifest.repository, repository);
    assert.equal(manifest.license, 'MIT');
    assert.equal(content.get(folder + skill), content.get(skill));
    const cursor = vendor === 'cursor';
    assert.deepEqual(json(folder + (cursor ? 'mcp.json' : '.mcp.json')), cursor ? neutral : http);
  }
});

test('direct connections have no commands, credentials or alternate endpoints', async () => {
  const registry = JSON.parse(await read('server.json'));
  assert.equal(registry.name, 'io.github.hoverhua/trackyourworld');
  assert.deepEqual(registry.repository, {url: repository, source: 'github'});
  assert.deepEqual(registry.remotes, [{type: 'streamable-http', url}]);
  assert.ok(!registry.packages);
  assert.deepEqual(json('clients/opencode-v1/opencode.json'),
    {mcp: {trackyourworld: {type: 'remote', url, enabled: true, oauth: false}}});
  assert.deepEqual(json('clients/opencode-v2/opencode.json'),
    {mcp: {servers: {trackyourworld: {type: 'remote', url, oauth: false}}}});
  assert.deepEqual(json('clients/cherry-studio.json'), {name:'trackyourworld',type:'streamableHttp',baseUrl:url});
  assert.deepEqual(json('clients/streamable-http.json'), http);
  for (const name of ['cursor','trae']) assert.deepEqual(json('clients/' + name + '/mcp.json'), neutral);
  for (const [name, link] of Object.entries(json('clients/install-links.json'))) {
    const parsed = new URL(link);
    assert.equal(link.split('?')[0], name === 'cursor' ? 'https://cursor.com/install-mcp' : 'trae-cn://trae.ai-ide/mcp-import');
    assert.equal(parsed.searchParams.get('name'), 'trackyourworld');
    if (name === 'trae') assert.equal(parsed.searchParams.get('type'), 'http');
    assert.deepEqual(JSON.parse(Buffer.from(parsed.searchParams.get('config'),'base64').toString('utf8')), {url});
    assert.ok((await read('clients/README.md')).includes(link));
  }
});

test('Kimi catalog points to the same version as the Kimi and Qwen packages', async () => {
  const kimi = json('kimi.plugin.json');
  const qwen = json('qwen-extension.json');
  for (const manifest of [kimi, qwen]) {
    assert.equal(manifest.version, version);
    assert.equal(manifest.name, plugin);
  }
  assert.deepEqual(kimi.mcpServers, neutral.mcpServers);
  assert.deepEqual(qwen.mcpServers, {trackyourworld: {httpUrl: url}});
  const catalog = json('clients/kimi/marketplace.json');
  assert.equal(catalog.version, '2');
  assert.equal(catalog.plugins.length, 1);
  assert.equal(catalog.plugins[0].id, plugin);
  assert.equal(catalog.plugins[0].source, repository + '/releases/download/v' + version + '/trackyourworld-kimi-' + version + '.zip');
  const guide = await read('clients/README.md');
  for (const name of (await clientArchives(files)).keys()) {
    assert.ok(guide.includes(repository + '/releases/download/v' + version + '/' + name), name);
  }
});

test('guest archives contain only guest instructions, declarations, notices and images', async () => {
  const archives = await clientArchives(files);
  assert.equal(archives.size, 5);
  assert.deepEqual([...archives.get('find-travel-companions-' + version + '.zip').keys()], ['find-travel-companions/SKILL.md']);
  const qoder = archives.get('trackyourworld-qoder-' + version + '.zip');
  assert.ok(qoder.has('.qoder-plugin/plugin.json') && qoder.has('.mcp.json'));
  const guide = content.get(skill);
  for (const name of ['destinations','search_trips','trip_detail',url]) assert.ok(guide.includes(name));
  for (const [name, archive] of archives) {
    assert.ok(archive.size > 0 && archive.size < 80, name);
    for (const [file, bytes] of archive) {
      assert.match(file, /^(?:LICENSE|[a-z0-9._/-]+\.(?:md|json|png))$/i);
      assert.doesNotMatch(file, /(?:^\/|\.\.|match-my-trip|runtime|session|\.env|credentials)/i);
      if (file.endsWith('SKILL.md')) assert.equal(bytes, guide);
      if (file.endsWith('.json')) {
        assert.doesNotMatch(String(bytes), /"(?:command|args|headers|token|env|hooks|bearer_token_env_var)"\s*:/i);
      }
    }
  }
});
