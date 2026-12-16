import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';

// The guest marketplace plugin and the portal draft have no command, local
// runtime, private-account skill, login details or publishing credentials.
const skill = 'skills/find-travel-companions';
const assets = ['assets/icon.png', skill + '/SKILL.md'];
export const publicFiles = ['.codex-plugin/plugin.json', '.mcp.json', skill + '/agents/openai.yaml', ...assets];
export async function buildPublicPlugin(root, staging) {
  const plugin = join(root, 'plugins/trackyourworld');
  const dest = staging ? join(staging, 'directory') : join(root, 'plugins/trackyourworld-public');
  const url = 'https://api.trackyourworld.cn/mcp';
  const manifest = JSON.parse(await readFile(join(plugin, '.codex-plugin/plugin.json')));
  const name = staging ? manifest.name : 'trackyourworld-public';
  const displayName = staging ? manifest.interface.displayName : '星迹公开同行';
  const tests = staging && JSON.parse(await readFile(join(root, 'scripts/review-cases.json')));
  const json = data => JSON.stringify(data, null, 2) + '\n';
  const longDescription = '查找星迹公开招募的旅行队伍，按目的地和出行日期筛选，核对沿途停靠时间、每人预算和剩余名额。无需登录。仅能读取游客可见的行程，不能代为申请、查询联系人或修改计划。';
  const setup = (await readFile(join(plugin, skill, 'agents/openai.yaml'), 'utf8'))
    .replace('value: "trackyourworld"', 'value: "' + name + '"')
    .replace('transport: "stdio"', 'transport: "streamable_http"\n      url: "' + url + '"');
  if (!setup.includes(url)) throw new Error('Missing HTTP skill dependency');
  const settings = {
    '.codex-plugin/plugin.json': json({
      ...manifest, name, description: longDescription,
      interface: { ...manifest.interface, displayName, longDescription, defaultPrompt: manifest.interface.defaultPrompt.slice(0,2), capabilities: ['Read'] },
      ...(staging && { extensions: { 'com.openai': { review: { test_cases: tests, commerce: false } } } }),
    }),
    '.mcp.json': json({ mcpServers: { [name]: { url, ...(staging && { extensions: { 'com.openai': { auth: { type: 'none' } } } }) } } }),
    [skill + '/agents/openai.yaml']: setup,
  };
  for (const file of publicFiles) {
    await mkdir(dirname(join(dest, file)), { recursive: true });
    if (Object.hasOwn(settings, file)) await writeFile(join(dest, file), settings[file]);
    else await copyFile(join(plugin, file), join(dest, file));
  }
  if (!staging) return;
  const zip = 'trackyourworld-directory-draft-' + manifest.version + '.zip';
  execFileSync('zip', ['-q', '-X', join(staging, zip), ...publicFiles], { cwd: dest });
  return zip;
}
