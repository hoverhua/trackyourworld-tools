import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../', import.meta.url));
const repo = 'https://github.com/hoverhua/trackyourworld-tools';
const server = 'trackyourworld';
export const plugin = 'trackyourworld-public';
export const skill = 'skills/find-travel-companions/SKILL.md';
const title = '星迹公开同行';
const description = 'Find public travel groups by date and place. Check individual stops, per-person budgets and remaining spots on TrackYourWorld. No sign-in required.';
const asJson = value => JSON.stringify(value, null, 2) + '\n';
const read = file => readFile(join(root, file), 'utf8');
const readJson = async file => JSON.parse(await read(file));

// Only anonymous HTTP tools belong in these distributions. Each zip is built
// from this allowlist, never by archiving a checkout or a user's config folder.
export async function clientFiles() {
  const {version} = await readJson('package.json');
  const {url} = (await readJson('server.json')).remotes[0];
  if (url !== 'https://api.trackyourworld.cn/mcp') throw new Error('Unexpected guest endpoint');
  const content = new Map();
  const json = (path, value) => content.set(path, asJson(value));
  const serverConfig = { [server]: {url} };
  const neutral = {mcpServers: serverConfig};
  const http = {mcpServers: {[server]: {type: 'http', url}}};
  const config = encodeURIComponent(Buffer.from(JSON.stringify({url})).toString('base64'));
  const cursorLink = 'https://cursor.com/install-mcp?name=' + server + '&config=' + config;
  const source = await read('plugins/trackyourworld/' + skill);
  const guide = source.replace('## 找到合适的队伍', [
    '先检查当前客户端是否提供星迹的三个公开工具。工具名可能带服务器或插件前缀。只使用与星迹对应的工具，有同名工具时核对来源。',
    '如果仅安装了 Skill，请提示用户将 https://api.trackyourworld.cn/mcp 作为免登录的 Streamable HTTP MCP 服务接入后重试。工具不可用时不编造查询结果。',
    '', '## 找到合适的队伍',
  ].join('\n'));
  if (source === guide) throw new Error('Missing guest skill section');
  const intro = [
    '# 星迹公开同行 · TrackYourWorld', '',
    '按地点和日期查询星迹广场，核对路线、逐站日期、预算和余位。免登录，只读。', '',
    '> 星迹广场有哪些队伍还在招人？两个人能加入的优先，列出路线、日期和余位。', '',
    'TrackYourWorld helps you find travel companions. Ask for open trips in a destination and specify your travel dates. Check each stop before deciding whether the group fits your schedule. Missing dates and budgets remain unknown. Availability can change. To apply, open the matching title and dates in the TrackYourWorld app or mini program and confirm the information you want to share.', '',
    'The plugin sends searches to the public TrackYourWorld API over HTTPS. No login, payment, contact export or change to a plan is available. Do not include personal details in your search.', '',
    '[Installation](' + repo + '/blob/main/clients/README.md) · [Privacy](' + repo + '/blob/main/PRIVACY.md) · [Support](https://api.trackyourworld.cn/support) · [MIT](' + repo + '/blob/main/LICENSE)', '',
  ].join('\n');
  const author = { name: 'TrackYourWorld' };
  const base = { name: plugin, version, description, author, license: 'MIT',
    homepage: repo, repository: repo, keywords: ['travel', 'travel-companions', 'itinerary', 'mcp'] };
  const icon = await readFile(join(root, 'plugins/trackyourworld/assets/icon.png'));
  const setup = {
    claude: '## Claude Code\n\n```text\n/plugin install trackyourworld-public --marketplace hoverhua/trackyourworld-tools\n```',
    codebuddy: '## CodeBuddy\n\n```sh\ncodebuddy plugin marketplace add hoverhua/trackyourworld-tools\ncodebuddy plugin install trackyourworld-public@trackyourworld\n```',
    cursor: '## Cursor\n\n[Add the public MCP server](' + cursorLink + ') if you only need the tools.',
    qoder: '## Qoder\n\n```sh\nqodercli plugin marketplace add hoverhua/trackyourworld-tools\nqodercli plugin install trackyourworld-public@trackyourworld\n```',
  };
  for (const [vendor, dir] of [['claude','claude-code'], ['codebuddy','codebuddy'], ['cursor','cursor'], ['qoder','qoder']]) {
    const folder = 'plugins/' + dir;
    const hidden = '.' + vendor + '-plugin';
    json(hidden + '/marketplace.json', {
      name: server, owner: author, metadata: {description, version},
      plugins: [{name: plugin, source: './' + folder, description}],
    });
    const extra = vendor === 'claude' ? {
      displayName: 'TrackYourWorld', icon: './assets/icon.png',
      documentationUrl: repo + '/blob/main/clients/README.md',
      supportUrl: 'https://api.trackyourworld.cn/support',
      privacyPolicyUrl: repo + '/blob/main/PRIVACY.md',
      termsOfServiceUrl: 'https://api.trackyourworld.cn/terms',
    } : vendor === 'cursor' ? {displayName: title, logo: 'assets/icon.png'}
      : vendor === 'qoder' ? {displayName: title} : {};
    json(folder + '/' + hidden + '/plugin.json', {...base, ...extra});
    if (vendor === 'claude' || vendor === 'cursor') content.set(folder + '/assets/icon.png', icon);
    if (vendor === 'cursor') json(folder + '/mcp.json', neutral);
    else json(folder + '/.mcp.json', http);
    content.set(folder + '/README.md', intro + '\n' + setup[vendor] + '\n');
    content.set(folder + '/' + skill, guide);
  }
  content.set(skill, guide);
  json('kimi.plugin.json', {name: plugin, version, description, license: 'MIT', homepage: repo,
    interface: {displayName: title, shortDescription: '查公开旅行招募和逐站时间、预算、余位', developerName: author.name},
    skills: './skills/', mcpServers: serverConfig});
  json('clients/kimi/marketplace.json', {
    version: '2', plugins: [{id: plugin, displayName: title, description,
      source: repo + '/releases/download/v' + version + '/trackyourworld-kimi-' + version + '.zip'}],
  });
  json('qwen-extension.json', {name: plugin, version, description, mcpServers: {[server]: {httpUrl: url}}});
  // The two OpenCode versions have incompatible nesting. Do not merge these.
  json('clients/opencode-v1/opencode.json', {mcp: {[server]: {type: 'remote', url, enabled: true, oauth: false}}});
  json('clients/opencode-v2/opencode.json', {mcp: {servers: {[server]: {type: 'remote', url, oauth: false}}}});
  json('clients/cursor/mcp.json', neutral);
  json('clients/trae/mcp.json', neutral);
  json('clients/streamable-http.json', http);
  json('clients/cherry-studio.json', {name:server, type:'streamableHttp', baseUrl:url});
  json('clients/install-links.json', {
    cursor: cursorLink,
    trae: 'trae-cn://trae.ai-ide/mcp-import?type=http&name=' + server + '&config=' + config,
  });
  return {content, intro, version};
}

export async function buildClients() {
  const result = await clientFiles();
  for (const [path, data] of result.content) {
    const target = join(root, path);
    await mkdir(dirname(target), {recursive: true});
    await writeFile(target, data);
  }
  return result;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await buildClients();
