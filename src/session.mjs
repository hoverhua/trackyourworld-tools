import { constants } from 'node:fs';
import { lstat, mkdir, open, rename, unlink } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';

export class TrackYourWorldError extends Error {
  constructor(code, message, status) {
    super(message);
    this.name = 'TrackYourWorldError';
    this.code = code;
    this.status = status;
  }
}

function sessionError() {
  return new TrackYourWorldError('SESSION_ERROR', '无法安全读写星迹的本地登录文件。请检查当前用户的配置目录和文件权限。');
}

function storage(baseUrl) {
  const root = process.env.XDG_CONFIG_HOME;
  const dir = join(root && isAbsolute(root) ? root : join(homedir(), '.config'), 'trackyourworld');
  const key = createHash('sha256').update(baseUrl).digest('hex');
  return { dir, file: join(dir, `session-${key}.json`) };
}

function ownedAndPrivate(stat) {
  return typeof process.getuid === 'function' && stat.uid === process.getuid() && (stat.mode & 0o077) === 0;
}

async function checkDirectory(dir, create = false) {
  if (create) await mkdir(dir, { recursive: true, mode: 0o700 });
  const stat = await lstat(dir);
  if (!stat.isDirectory() || !ownedAndPrivate(stat)) throw sessionError();
}

export function validToken(token) {
  return typeof token === 'string' && token.length <= 16384 && /^[A-Za-z0-9._~+/-]+=*$/.test(token);
}

export async function readSession(baseUrl) {
  const { dir, file } = storage(baseUrl);
  let handle;
  try {
    await checkDirectory(dir);
    handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const stat = await handle.stat();
    if (!stat.isFile() || !ownedAndPrivate(stat) || stat.size > 32768) throw sessionError();
    const session = JSON.parse(await handle.readFile('utf8'));
    if (session.baseUrl !== baseUrl || !validToken(session.token)) throw sessionError();
    return session.token;
  } catch (error) {
    if (error.code === 'ENOENT') return undefined;
    throw sessionError();
  } finally {
    if (handle) await handle.close();
  }
}

export async function saveSession(baseUrl, token) {
  const { dir, file } = storage(baseUrl);
  const temporary = join(dir, `.session-${randomUUID()}.tmp`);
  let handle;
  let created = false;
  try {
    await checkDirectory(dir, true);
    handle = await open(temporary, 'wx', 0o600);
    created = true;
    await handle.writeFile(JSON.stringify({ baseUrl, token }) + '\n');
    await handle.close();
    handle = undefined;
    await rename(temporary, file);
    created = false;
  } catch {
    throw sessionError();
  } finally {
    if (handle) await handle.close().catch(() => {});
    if (created) await unlink(temporary).catch(() => {});
  }
}

export async function removeSession(baseUrl) {
  const { dir, file } = storage(baseUrl);
  try {
    await checkDirectory(dir);
    await unlink(file);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw sessionError();
  }
}
