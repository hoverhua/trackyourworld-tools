import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { chmod, mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '../src/client.mjs';

const cli = fileURLToPath(new URL('../bin/trackyourworld.mjs', import.meta.url));

async function api(t, handler) {
  const server = createServer(handler);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  return `http://127.0.0.1:${server.address().port}/api`;
}

async function cliRun(args, env, input = '') {
  const childEnv = { ...process.env };
  for (const key of ['TRACKYOURWORLD_API_BASE_URL', 'TRACKYOURWORLD_TOKEN', 'STARTRAILS_API_BASE_URL', 'STARTRAILS_TOKEN']) {
    delete childEnv[key];
  }
  const child = spawn(process.execPath, [cli, ...args], { env: { ...childEnv, ...env } });
  let stdout = '', stderr = '';
  child.stdout.on('data', bytes => { stdout += bytes; });
  child.stderr.on('data', bytes => { stderr += bytes; });
  const closing = once(child, 'close');
  child.stdin.end(input);
  const [code] = await closing;
  return { code, stdout, stderr };
}

test('protected and public requests use the matching backend routes and authentication', async t => {
  const calls = [];
  const baseUrl = await api(t, (req, res) => {
    calls.push([req.url, req.headers.authorization]);
    res.end('{"ok":true}');
  });
  const client = createClient({ baseUrl: baseUrl + '/', token: 'demo-token' });
  await client.destinations();
  await client.hotspots({ limit: 2 });
  await client.events();
  await client.groups({ cursor: '5' });
  await client.matches({ cursor: '5:7' });
  assert.deepEqual(calls, [
    ['/api/travel-matching/destinations', undefined], ['/api/hotspots?limit=2', undefined],
    ['/api/events', undefined], ['/api/travel-groups?cursor=5', 'Bearer demo-token'],
    ['/api/travel-matching/matches?cursor=5%3A7', 'Bearer demo-token'],
  ]);
  assert.throws(() => client.matches({ cursor: 'bad' }), { code: 'INVALID_INPUT' });
  assert.throws(() => client.hotspots({ limit: 201 }), { code: 'INVALID_INPUT' });
});

test('login and bearer requests do not follow redirects or return server-supplied error text', async t => {
  let redirected = false;
  const other = await api(t, (_req, res) => { redirected = true; res.end('{}'); });
  const baseUrl = await api(t, (req, res) => {
    if (req.url === '/api/travel-matching/matches') res.writeHead(403);
    else res.writeHead(307, { Location: other });
    res.end('never-echo-secret');
  });
  const client = createClient({ baseUrl, token: 'never-echo-secret' });
  await assert.rejects(client.login({ email: 'a@example.invalid', password: 'never-echo-secret' }), { code: 'API_ERROR', status: 307 });
  await assert.rejects(client.groups(), { code: 'API_ERROR', status: 307 });
  await assert.rejects(client.matches(), e => e.status === 403 && !e.message.includes('never-echo-secret'));
  assert.equal(redirected, false);
  for (const unsafe of ['http://example.org/api', 'http://127.0.0.1.example.org/api',
    'https://user:pass@example.org/api', 'https://example.org/api?token=x', 'file:///api']) {
    assert.throws(() => createClient({ baseUrl: unsafe }), { code: 'INVALID_INPUT' });
  }
});

test('CLI login, connector reuse, URL-scoped private sessions and logout', { skip: process.platform === 'win32' }, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'trackyourworld-cli-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  let posted;
  const baseUrl = await api(t, async (req, res) => {
    if (req.url === '/api/auth/login') {
      assert.equal(req.headers.authorization, undefined);
      let body = '';
      for await (const chunk of req) body += chunk;
      posted = JSON.parse(body);
      res.end(JSON.stringify({ success: true, token: 'fake-private-token' }));
    } else {
      assert.equal(req.headers.authorization, 'Bearer fake-private-token');
      res.end('{"groups":[]}');
    }
  });
  const env = { XDG_CONFIG_HOME: dir, TRACKYOURWORLD_API_BASE_URL: baseUrl, TRACKYOURWORLD_TOKEN: '' };
  const login = await cliRun(['login', '--email', 'test@example.invalid', '--password-stdin'], env, 'dummy pass\n');
  assert.equal(login.code, 0, login.stderr);
  assert.deepEqual(posted, { email: 'test@example.invalid', password: 'dummy pass' });
  assert.doesNotMatch(login.stdout + login.stderr, /fake-private-token|dummy pass/);
  const [file] = await readdir(join(dir, 'trackyourworld'));
  const session = join(dir, 'trackyourworld', file);
  assert.equal((await stat(session)).mode & 0o777, 0o600);
  assert.equal((await stat(join(dir, 'trackyourworld'))).mode & 0o777, 0o700);
  assert.doesNotMatch(await readFile(session, 'utf8'), /dummy pass/);
  assert.deepEqual(JSON.parse((await cliRun(['groups'], env)).stdout), { groups: [] });
  const other = await api(t, (_req, res) => res.end('{}'));
  assert.equal((await cliRun(['matches'], { ...env, TRACKYOURWORLD_API_BASE_URL: other })).code, 1);
  await chmod(session, 0o644);
  assert.equal((await cliRun(['groups'], env)).code, 1);
  await chmod(session, 0o600);
  assert.equal(JSON.parse((await cliRun(['logout'], env)).stdout).removedLocalSession, true);
  assert.equal((await cliRun(['groups'], env)).code, 1);
});

test('CLI refuses password arguments and bad limits; local footprints bypasses API configuration', async () => {
  const env = { TRACKYOURWORLD_API_BASE_URL: 'invalid' };
  const rejected = await cliRun(['login', '--password', 'not-for-logs'], env);
  assert.equal(rejected.code, 1);
  assert.doesNotMatch(rejected.stdout + rejected.stderr, /not-for-logs/);
  const kml = '<kml><Document><Placemark><name>A</name><Point><coordinates>1,2</coordinates></Point></Placemark></Document></kml>';
  const local = await cliRun(['footprints', '-'], env, kml);
  assert.equal(local.code, 0, local.stderr);
  assert.ok(JSON.parse(local.stdout));
  const tooLarge = await cliRun(['footprints', '-'], env, Buffer.alloc(5 * 1024 * 1024 + 1, 32));
  assert.equal(tooLarge.code, 1);
  assert.match(tooLarge.stderr, /5 MiB/);
  const limit = await cliRun(['hotspots', '--limit', '2x'], { TRACKYOURWORLD_API_BASE_URL: 'http://127.0.0.1/api' });
  assert.equal(limit.code, 1);
});

test('legacy environment settings work together and do not supply credentials for new endpoints', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'trackyourworld-env-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const calls = [];
  const baseUrl = await api(t, (req, res) => {
    calls.push(req.headers.authorization);
    res.end('{}');
  });
  const oldEnv = { XDG_CONFIG_HOME: dir, STARTRAILS_API_BASE_URL: baseUrl, STARTRAILS_TOKEN: 'old-token' };
  const old = await cliRun(['groups'], oldEnv);
  assert.equal(old.code, 0, old.stderr);
  const newBase = await api(t, (req, res) => {
    calls.push(req.headers.authorization);
    res.end('{}');
  });
  const newEnv = { ...oldEnv, TRACKYOURWORLD_API_BASE_URL: newBase };
  const missing = await cliRun(['groups'], newEnv);
  assert.equal(missing.code, 1);
  assert.match(missing.stderr, /trackyourworld login/);
  const updated = await cliRun(['groups'], { ...newEnv, TRACKYOURWORLD_TOKEN: 'new-token' });
  assert.equal(updated.code, 0, updated.stderr);
  assert.deepEqual(calls, ['Bearer old-token', 'Bearer new-token']);
});

test('CLI plan writes are atomic, explicit about scope, and keep partial update bodies minimal', async t => {
  const calls = [];
  const baseUrl = await api(t, async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    calls.push([req.method, req.url, body && JSON.parse(body), req.headers.authorization]);
    res.end('{"scope":"company","ok":true}');
  });
  const env = { TRACKYOURWORLD_API_BASE_URL: baseUrl, TRACKYOURWORLD_TOKEN: 'user-token' };
  const run = async args => {
    const outcome = await cliRun(args, env);
    assert.equal(outcome.code, 0, outcome.stderr);
  };
  await run(['publish-plan', '--visibility', 'company', '--segment', 'nz,2027-01-02,2027-01-05',
    '--currency', 'CNY', '--budget-min', '0', '--budget-max', '5000']);
  await run(['update-plan', '--id', '7', '--clear-budget', '--status', 'published']);
  await run(['update-plan', '--id', '7', '--status', 'paused']);
  await run(['plans']);
  await run(['matches', '--scope', 'company', '--cursor', '7:12']);
  assert.deepEqual(calls, [
    ['POST', '/api/travel-matching/v2/plans', { segments: [{ destinationId: 'nz', startDate: '2027-01-02', endDate: '2027-01-05' }],
      budget: { currency: 'CNY', min: 0, max: 5000 }, visibility: 'company', status: 'published' }, 'Bearer user-token'],
    ['PUT', '/api/travel-matching/v2/plans/7', { budget: null, status: 'published' }, 'Bearer user-token'],
    ['POST', '/api/travel-matching/v2/plans/7/status', { status: 'paused' }, 'Bearer user-token'],
    ['GET', '/api/travel-matching/plans', '', 'Bearer user-token'],
    ['GET', '/api/travel-matching/matches?cursor=7%3A12&scope=company', '', 'Bearer user-token'],
  ]);
  for (const args of [
    ['publish-plan', '--segment', 'nz,2027-01-01,2027-01-10'],
    ['update-plan', '--id', '7'],
    ['update-plan', '--id', '7', '--currency', 'USD', '--budget-max', '500'],
    ['update-plan', '--id', '7', '--segment', 'nz,2027-02-31,2027-03-03'],
    ['update-plan', '--id', '7', '--clear-budget', '--currency', 'NZD'],
  ]) {
    assert.equal((await cliRun(args, env)).code, 1);
  }
  assert.equal(calls.length, 5);
});

test('old servers cannot broaden a requested private match or trigger a fallback write', async t => {
  const calls = [];
  const baseUrl = await api(t, (req, res) => {
    calls.push(req.url);
    if (req.method === 'GET') res.end('{"matches":[{"otherUser":"someone-outside-the-company"}]}');
    else { res.writeHead(404); res.end('endpoint not found'); }
  });
  const client = createClient({ baseUrl, token: 'demo' });
  await assert.rejects(client.matches({ scope: 'school' }), error => error.code === 'UNSUPPORTED_SCOPE' &&
    !error.message.includes('someone-outside-the-company'));
  await assert.rejects(client.updatePlan({ planId: 2, visibility: 'company' }), { status: 404 });
  assert.deepEqual(calls, ['/api/travel-matching/matches?scope=school', '/api/travel-matching/v2/plans/2']);
});

test('account and affiliation tools whitelist status fields, authenticate requests and return local login instructions', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'trackyourworld-verification-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  let schoolEligible;
  const baseUrl = await api(t, (req, res) => {
    const files = {
      '/api/auth/me': { success: true, data: { id: 8, email: 'never-return@example.invalid', password_hash: 'never-return' } },
      '/api/identity/mailbox': { success: true, data: { work: { enabled: true, verification: {
        organization: 'Example Org', email: 'never-return' } } } },
      '/api/verification/student': { success: true, data: { status: 'verified', available: true,
        schoolMatchingEligible: schoolEligible, requestId: 'never-return', challenge: 'never-return', reviewContact: 'never-return' } },
    };
    if (req.headers.authorization !== 'Bearer demo') { res.writeHead(401); return res.end('{"error":"secret"}'); }
    res.end(JSON.stringify(files[req.url]));
  });
  const env = { XDG_CONFIG_HOME: dir, TRACKYOURWORLD_API_BASE_URL: baseUrl, TRACKYOURWORLD_TOKEN: 'demo' };
  const session = await cliRun(['account-status'], env);
  assert.deepEqual(JSON.parse(session.stdout), { authenticated: true, accountId: 8 });
  const expired = await cliRun(['account-status'], { ...env, TRACKYOURWORLD_TOKEN: 'invalid' });
  assert.equal(JSON.parse(expired.stdout).authenticated, false);
  for (const setting of [undefined, true]) {
    schoolEligible = setting;
    const verification = await cliRun(['verification-status'], env);
    assert.equal(verification.code, 0, verification.stderr);
    const status = JSON.parse(verification.stdout);
    assert.equal(status.school.schoolMatchingEligible, setting === true);
    assert.equal(status.company.organization, 'Example Org');
    assert.doesNotMatch(verification.stdout, /never-return/);
  }
  const guest = await cliRun(['account-status'], { ...env, TRACKYOURWORLD_TOKEN: '' });
  assert.equal(JSON.parse(guest.stdout).loginCommand, 'trackyourworld login');
});

test('work email verification is an authenticated terminal flow with no email or verification-code arguments', async t => {
  const calls = [];
  const baseUrl = await api(t, async (req, res) => {
    let bytes = '';
    for await (const chunk of req) bytes += chunk;
    calls.push([req.method, req.url, req.headers.authorization, JSON.parse(bytes)]);
    res.end('{"success":true}');
  });
  const env = { TRACKYOURWORLD_API_BASE_URL: baseUrl, TRACKYOURWORLD_TOKEN: 'user-token' };
  const email = 'demo@org.example', code = '246810';
  for (const args of [['verify-work-email'], ['verify-work-email', '--email', email, '--code', code]]) {
    const rejected = await cliRun(args, env, email + '\n' + code);
    assert.equal(rejected.code, 1);
    assert.doesNotMatch(rejected.stdout + rejected.stderr, /demo@org|246810/);
  }
  assert.equal(calls.length, 0);
  const client = createClient({ baseUrl, token: 'user-token' });
  await client.sendWorkCode(email);
  await client.verifyWorkCode(email, code);
  assert.deepEqual(calls, [
    ['POST', '/api/identity/mailbox/work/send-code', 'Bearer user-token', { email }],
    ['POST', '/api/identity/mailbox/work/verify', 'Bearer user-token', { email, code }],
  ]);
});

test('authorized edits send the observed plan version verbatim, and a conflict never retries or republishes', async t => {
  const savedVersion = '2027-01-02T03:04:05.006Z';
  const calls = [];
  const baseUrl = await api(t, async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    calls.push([req.method, req.url, JSON.parse(body)]);
    if (req.method === 'PUT') {
      res.writeHead(409);
      res.end('{"code":"PLAN_CHANGED","error":"private response details"}');
    } else res.end('{"plan":{"status":"paused"}}');
  });
  const env = { TRACKYOURWORLD_API_BASE_URL: baseUrl, TRACKYOURWORLD_TOKEN: 'versioned-test' };
  const conflicting = await cliRun(['update-plan', '--id', '4', '--clear-budget', '--expected-updated-at', savedVersion], env);
  assert.equal(conflicting.code, 1);
  assert.match(conflicting.stderr, /plans.*updatedAt/);
  assert.doesNotMatch(conflicting.stderr, /private response/);
  const pause = await cliRun(['update-plan', '--id', '4', '--status', 'paused', '--expected-updated-at', savedVersion], env);
  assert.equal(pause.code, 0, pause.stderr);
  const empty = await cliRun(['update-plan', '--id', '4', '--expected-updated-at', savedVersion], env);
  assert.equal(empty.code, 1);
  assert.deepEqual(calls, [
    ['PUT', '/api/travel-matching/v2/plans/4', { budget: null, expectedUpdatedAt: savedVersion }],
    ['POST', '/api/travel-matching/v2/plans/4/status', { status: 'paused', expectedUpdatedAt: savedVersion }],
  ]);
});
