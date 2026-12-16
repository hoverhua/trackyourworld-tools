import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPublicPlugin, publicFiles } from './prepare-directory.mjs';
import { packClients } from './pack-clients.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const dist = join(root, 'dist');
const packageInfo = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
const zipName = 'trackyourworld-codex-plugin-' + packageInfo.version + '.zip';
const pluginFiles = [
  'README.md',
  'PRIVACY.md',
  'LICENSE',
  '.agents/plugins/marketplace.json',
  ...publicFiles.map(file => 'plugins/trackyourworld-public/' + file),
  'plugins/trackyourworld/.codex-plugin/plugin.json',
  'plugins/trackyourworld/.mcp.json',
  'plugins/trackyourworld/assets/icon.png',
  ...['find-travel-companions', 'match-my-trip'].flatMap(skill =>
    ['SKILL.md','agents/openai.yaml'].map(file => 'plugins/trackyourworld/skills/' + skill + '/' + file)),
  'plugins/trackyourworld/run-mcp.sh',
  'plugins/trackyourworld/runtime/mcp.cjs',
  'plugins/trackyourworld/runtime/cli.cjs',
  'plugins/trackyourworld/runtime/THIRD-PARTY-NOTICES.txt',
];

execFileSync(process.execPath, ['scripts/build-plugin.mjs'], { cwd: root, stdio: 'inherit' });
await mkdir(dist, { recursive: true });
const staging = await mkdtemp(join(dist, '.pack-'));
try {
  const result = execFileSync('npm', ['pack', '--ignore-scripts', '--json', '--pack-destination', staging], {
    cwd: root,
    encoding: 'utf8',
  });
  const [{ filename: tarName }] = JSON.parse(result);
  execFileSync('zip', ['-q', '-X', join(staging, zipName), ...pluginFiles], { cwd: root });
  const draft = await buildPublicPlugin(root, staging);
  const clients = await packClients(staging);
  const sums = [];
  for (const name of [tarName, zipName, ...clients, draft]) {
    const hash = createHash('sha256').update(await readFile(join(staging, name))).digest('hex');
    if (name !== draft) sums.push(hash + '  ' + name);
    await rename(join(staging, name), join(dist, name));
    console.log('dist/' + name);
  }
  await writeFile(join(dist,'SHA256SUMS'), sums.join('\n') + '\n');
} finally {
  await rm(staging, { recursive: true, force: true });
}
