import { build } from 'esbuild';
import { mkdir, readdir, readFile, writeFile, chmod } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPublicPlugin } from './prepare-directory.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const plugin = join(root, 'plugins/trackyourworld');
const gateway = process.argv.includes('--gateway');
const runtime = gateway ? join(root, 'dist/gateway') : join(plugin, 'runtime');
await mkdir(runtime, { recursive: true });
const result = await build({
  absWorkingDir: root,
  entryPoints: gateway ? { public: 'src/public-http.mjs' } : { mcp: 'src/mcp.mjs', cli: 'bin/trackyourworld.mjs' },
  outdir: runtime,
  outExtension: { '.js': '.cjs' },
  define: gateway ? {} : { __TRACKYOURWORLD_PLUGIN__: 'true' },
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  bundle: true,
  minify: true,
  legalComments: 'eof',
  metafile: true,
});
// The launchers call node explicitly, including in checkouts without mode bits.
for (const output of Object.keys(result.metafile.outputs)) await chmod(join(root, output), 0o644);

// Ship the notices for all dependencies that esbuild included in the runtime.
const packages = new Set();
for (const input of Object.keys(result.metafile.inputs)) {
  const match = input.match(/^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//);
  if (match) packages.add(join(root, match[1]));
}
const notices = [];
for (const directory of [...packages].sort()) {
  const info = JSON.parse(await readFile(join(directory, 'package.json'), 'utf8'));
  const names = (await readdir(directory))
    .filter(name => /^(licen[sc]e|notice|copying)([.-]|$)/i.test(name)).sort();
  const terms = await Promise.all(names.map(name => readFile(join(directory, name), 'utf8')));
  // Version 3.1.0 ships only its README and source in the npm tarball.
  if (!terms.length && info.name === '@nodable/entities' && info.version === '3.1.0') {
    terms.push(await readFile(join(root, 'scripts/notices/nodable-entities-3.1.0.txt'), 'utf8'));
  }
  if (!terms.length) throw new Error('Missing license notices for ' + info.name + '@' + info.version);
  notices.push([info.name + ' ' + info.version, ...terms].join('\n\n'));
}
await writeFile(join(runtime, 'THIRD-PARTY-NOTICES.txt'), notices.join('\n\n'));

const packageInfo = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
const manifestPath = join(plugin, '.codex-plugin/plugin.json');
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
if (manifest.version !== packageInfo.version) {
  manifest.version = packageInfo.version;
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
}
if (!gateway) await buildPublicPlugin(root);
