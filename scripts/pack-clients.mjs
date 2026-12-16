import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { buildClients, root, skill } from './build-clients.mjs';

async function archive(staging, filename, entries) {
  const directory = join(staging, filename.slice(0, -4));
  for (const [file, data] of entries) {
    const target = join(directory, file);
    await mkdir(dirname(target), {recursive: true});
    await writeFile(target, data);
  }
  execFileSync('zip', ['-q', '-X', join(staging, filename), ...entries.keys()], {cwd:directory});
}

export async function clientArchives({content, intro, version}) {
  const common = new Map([['README.md', intro], ['LICENSE', await readFile(join(root, 'LICENSE'))],
    ['PRIVACY.md', await readFile(join(root, 'PRIVACY.md'))], [skill, content.get(skill)]]);
  const packed = new Map();
  const qoder = new Map(common);
  for (const [file, data] of content) {
    if (file.startsWith('plugins/qoder/')) qoder.set(file.slice('plugins/qoder/'.length), data);
  }
  packed.set('trackyourworld-qoder-' + version + '.zip', qoder);
  for (const [client, manifest] of [['kimi', 'kimi.plugin.json'], ['qwen', 'qwen-extension.json']]) {
    const files = new Map(common);
    files.set(manifest, content.get(manifest));
    packed.set('trackyourworld-' + client + '-' + version + '.zip', files);
  }
  packed.set('find-travel-companions-' + version + '.zip',
    new Map([[skill.slice('skills/'.length), content.get(skill)]]));
  const all = new Map([...common, ...content]);
  all.set('clients/README.md', await readFile(join(root, 'clients/README.md')));
  for (const client of ['opencode-v1', 'opencode-v2', 'cursor', 'trae']) {
    const folder = 'clients/' + client + '/.' + client.split('-')[0] + '/';
    all.set(folder + skill, content.get(skill));
    if (client === 'cursor' || client === 'trae') {
      all.set(folder + 'mcp.json', content.get('clients/' + client + '/mcp.json'));
    }
  }
  packed.set('trackyourworld-clients-' + version + '.zip', all);
  return packed;
}

export async function packClients(staging) {
  const packed = await clientArchives(await buildClients());
  for (const [filename, entries] of packed) await archive(staging, filename, entries);
  return [...packed.keys()];
}
