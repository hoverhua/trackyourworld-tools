import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import pkg from '../package.json' with { type: 'json' };

const root = fileURLToPath(new URL('../', import.meta.url));
const dir = await mkdtemp(join(tmpdir(), 'trackyourworld clean install '));
const env = { PATH: process.env.PATH, HOME: dir, CODEX_HOME: join(dir, 'codex'), XDG_CONFIG_HOME: join(dir, 'config'),
  GIT_TERMINAL_PROMPT: '0' };
const read = async file => JSON.parse(await readFile(file, 'utf8'));
const codex = (...args) => JSON.parse(execFileSync('codex', ['plugin', ...args, '--json'], { env, cwd: dir, encoding: 'utf8' }));
const mcp = new Client({ name: 'check-install', version: pkg.version });
try {
  await mkdir(env.CODEX_HOME);
  let source = join(dir, 'marketplace');
  if (process.argv.includes('--github')) {
    source = 'hoverhua/trackyourworld-tools';
  } else {
    const zip = join(root, 'dist', 'trackyourworld-codex-plugin-' + pkg.version + '.zip');
    execFileSync('unzip', ['-q', zip, '-d', source], { env });
  }
  const market = codex('marketplace', 'add', source);
  assert.equal(market.marketplaceName, 'trackyourworld');
  const guest = codex('add', 'trackyourworld-public@trackyourworld');
  const guestPath = guest.installedPath;
  const guestConfig = (await read(join(guestPath, '.mcp.json'))).mcpServers['trackyourworld-public'];
  assert.deepEqual(guestConfig, { url: 'https://api.trackyourworld.cn/mcp' });
  assert.ok((await stat(join(guestPath, 'skills/find-travel-companions/SKILL.md'))).size > 0);
  if (process.argv.includes('--online')) {
    const remote = new Client({ name: 'check-guest', version: pkg.version });
    try {
      await remote.connect(new StreamableHTTPClientTransport(new URL(guestConfig.url)));
      const names = (await remote.listTools()).tools.map(t => t.name).sort();
      assert.deepEqual(names, ['destinations', 'search_trips', 'trip_detail']);
      const result = await remote.callTool({ name: 'search_trips', arguments: {} });
      assert.ok(Array.isArray(result.structuredContent.trips));
      console.log('Public MCP and its three read-only tools are available.');
    } finally { await remote.close(); }
  }
  const added = codex('add', 'trackyourworld@trackyourworld');
  assert.equal(added.version, pkg.version);
  const { installed } = codex('list', '--marketplace', 'trackyourworld');
  assert.ok(installed.some(p => p.name === 'trackyourworld' && p.enabled && p.installed));
  const path = added.installedPath;
  const manifest = await read(join(path, '.codex-plugin/plugin.json'));
  for (const name of ['find-travel-companions', 'match-my-trip']) {
    for (const file of ['SKILL.md', 'agents/openai.yaml']) assert.ok((await stat(join(path, manifest.skills, name, file))).size > 0);
  }
  assert.ok((await stat(join(path, manifest.interface.logo))).size > 0);
  const config = (await read(join(path, manifest.mcpServers))).mcpServers.trackyourworld;
  await mcp.connect(new StdioClientTransport({ command: config.command, args: config.args, cwd: resolve(path, config.cwd), env }));
  assert.equal(mcp.getServerVersion().version, pkg.version);
  const { tools } = await mcp.listTools();
  assert.equal(tools.length, 13);
  const call = async (name, args = {}) => {
    const result = await mcp.callTool({ name, arguments: args });
    assert.ok(!result.isError, result.content[0].text);
    return result.structuredContent;
  };
  const account = await call('account_status');
  assert.equal(account.authenticated, false);
  assert.ok(account.loginCommand.includes(join(path, 'runtime/cli.cjs')));
  assert.equal((await call('footprint_summary', { data: '{"checkins":[{"lat":20,"lng":120}]}' })).visits, 1);
  if (process.argv.includes('--online')) {
    const result = await call('destinations', { q: '皇后镇', countryCode: 'NZ' });
    assert.ok(result.destinations.some(place => place.id === 'nz-queenstown'));
    const { trips } = await call('search_trips');
    if (trips.length) assert.equal((await call('trip_detail', { groupId: trips[0].groupId })).groupId, trips[0].groupId);
    console.log('Guest search OK. Open trips on page one:', trips.length);
  }
  console.log('Codex installed TrackYourWorld', added.version, 'with two skills and', tools.length, 'tools.');
} finally {
  await mcp.close();
  await rm(dir, { recursive: true, force: true });
}
