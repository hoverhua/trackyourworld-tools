#!/usr/bin/env node
import { createReadStream } from 'node:fs';
import { stdin, stdout, stderr } from 'node:process';
import { withTerminal } from '../src/terminal.mjs';
import { runSchoolVerification } from '../src/school-terminal.mjs';
import { runWorkVerification } from '../src/work-terminal.mjs';
import { parseArgs } from 'node:util';
import { createClient, TrackYourWorldError } from '../src/client.mjs';
import { summarizeFootprintBytes } from '../src/footprint-file.mjs';

const help = `用法：trackyourworld <命令> [选项]

  destinations --q 地名 [--country CN] [--limit 1..100]  全球地点搜索，也可只给国家代码
  search-trips [--keyword 关键词]    免登录查询公开招募，关键词仅筛选当前页
  trip-detail --id 队伍ID            免登录核对各站日期、活动、预算和余位
  hotspots [--limit 1..200]        查询旅行热点
  events                           查询活动
  groups [--circle public|work|school]  登录后查广场、同事圈或校友圈
  招募筛选（search-trips、groups）    [--destination 地点ID] [--scope within|exact]
                                   [--start YYYY-MM-DD --end YYYY-MM-DD] [--cursor N]
  matches [--scope public|company|school] [--cursor N:N]  查询授权范围内的匹配
  account-status                   验证本机登录会话
  verification-status              查询认证状态、同校匹配资格和 App 认证入口
  verify-work-email                在本机终端验证工作邮箱
  verify-school                    在本机终端申请学校核验、查看待审进度
  plans                            查看自己的同行计划
  publish-plan --segment 目的地ID,开始日期,结束日期 --visibility public|company|school
                                   立即发布匹配计划，可重复 --segment 添加行程，不会创建广场招募
  update-plan --id 计划ID [--segment 目的地ID,开始日期,结束日期] [--visibility 范围]
                                   提供的行程整体替换。用 --status published 保持发布
  预算选项                         --currency CNY|NZD|USD --budget-min 金额 --budget-max 金额
  更新选项                         --clear-budget 清除预算，--status draft|published|paused
                                   --expected-updated-at 上次 plans 返回的 updatedAt
  footprints [文件路径|-]           本地汇总 KML、KMZ 或星迹 JSON，可从标准输入读取
  login [--email 邮箱]             交互登录，隐藏密码输入
  login --email 邮箱 --password-stdin  从标准输入读取一行密码
  logout                           清除当前 API 的本地登录记录
  help                             显示帮助

查询结果以 JSON 输出。API 默认 https://api.trackyourworld.cn/api，可通过
TRACKYOURWORLD_API_BASE_URL 设置。受保护查询优先使用 TRACKYOURWORLD_TOKEN，然后使用
本地登录记录。公共查询无需登录。footprints 在本机处理最多 5 MiB。
`;

function invalid(message) {
  return new TrackYourWorldError('INVALID_INPUT', message);
}

async function readBounded(stream, maxBytes, limitMessage) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of stream) {
    bytes += chunk.byteLength;
    if (bytes > maxBytes) throw invalid(limitMessage);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, bytes);
}

async function credentials(email, passwordStdin) {
  if (passwordStdin) {
    if (stdin.isTTY || !email) throw invalid('请使用 --email 并把一行密码通过管道传入标准输入。');
    const bytes = await readBounded(stdin, 16384, '密码输入过长。');
    const password = bytes.toString('utf8').replace(/\r?\n$/, '');
    if (!password || /[\r\n]/.test(password)) throw invalid('标准输入应当只包含一行密码。');
    return { email, password };
  }
  if (!stdin.isTTY || !stderr.isTTY) throw invalid('交互登录需要终端，管道登录请使用 --email 和 --password-stdin。');
  return withTerminal(async ask => ({
    email: email || await ask('邮箱：'),
    password: await ask('密码（输入时隐藏）：', { hidden: true }),
  }));
}

const textOption = { type: 'string' };
const filters = { destination: textOption, scope: textOption, start: textOption, end: textOption, cursor: textOption };
const planOptions = {
  segment: { type: 'string', multiple: true }, visibility: textOption, currency: textOption,
  'budget-min': textOption, 'budget-max': textOption,
};
const commands = {
  destinations: { q: textOption, country: textOption, limit: textOption }, events: {}, hotspots: { limit: textOption },
  'search-trips': { ...filters, keyword: textOption }, 'trip-detail': { id: textOption },
  groups: { ...filters, circle: textOption }, matches: { cursor: textOption, scope: textOption },
  'account-status': {}, 'verification-status': {}, 'verify-work-email': {}, 'verify-school': {}, plans: {},
  'publish-plan': planOptions,
  'update-plan': { ...planOptions, id: textOption, status: textOption, 'clear-budget': { type: 'boolean' }, 'expected-updated-at': textOption },
  login: { email: { type: 'string' }, 'password-stdin': { type: 'boolean' } },
  logout: {}, footprints: {},
};

function wholeNumber(text, option) {
  if (typeof text !== 'string' || !/^\d+$/.test(text) || !Number.isSafeInteger(Number(text))) {
    throw invalid('--' + option + ' 需要非负整数。');
  }
  return Number(text);
}

function planInput(values) {
  const input = {};
  if (values.id !== undefined) input.planId = wholeNumber(values.id, 'id');
  if (values['expected-updated-at'] !== undefined) input.expectedUpdatedAt = values['expected-updated-at'];
  if (values.visibility !== undefined) input.visibility = values.visibility;
  if (values.status !== undefined) input.status = values.status;
  if (values.segment) input.segments = values.segment.map(part => {
    const fields = part.split(',');
    if (fields.length !== 3) throw invalid('--segment 格式为 目的地ID,YYYY-MM-DD,YYYY-MM-DD。');
    const [destinationId, startDate, endDate] = fields;
    return { destinationId, startDate, endDate };
  });
  if (values.currency !== undefined || values['budget-min'] !== undefined || values['budget-max'] !== undefined) {
    if (values['clear-budget']) throw invalid('--clear-budget 与新预算不能同时使用。');
    if (!values.currency) throw invalid('设置预算需要 --currency、--budget-min 和 --budget-max。');
    input.budget = {
      currency: values.currency,
      min: wholeNumber(values['budget-min'], 'budget-min'),
      max: wholeNumber(values['budget-max'], 'budget-max'),
    };
  } else if (values['clear-budget']) {
    input.budget = null;
  }
  return input;
}

async function main(args) {
  const [command, ...rest] = args;
  if (!command || command === 'help' || args.includes('--help') || args.includes('-h')) {
    stdout.write(help);
    return;
  }
  if (!Object.hasOwn(commands, command)) throw invalid('未知命令，请运行 trackyourworld help。');
  let parsed;
  try {
    parsed = parseArgs({
      args: rest, options: { json: { type: 'boolean' }, ...commands[command] },
      allowPositionals: command === 'footprints',
    });
  } catch {
    throw invalid('命令选项无效，请运行 trackyourworld help 查看用法。');
  }
  const { values, positionals } = parsed;
  delete values.json; // All commands already print JSON.
  let result;
  if (command === 'footprints') {
    if (positionals.length > 1) throw invalid('每次请指定一个足迹文件。');
    const path = positionals[0];
    const fromStdin = !path || path === '-';
    if (fromStdin && stdin.isTTY) throw invalid('请指定文件路径，或通过管道提供足迹文件。');
    let bytes;
    try {
      bytes = await readBounded(fromStdin ? stdin : createReadStream(path), 5 * 1024 * 1024, '足迹文件超过 5 MiB。');
    } catch (error) {
      if (error instanceof TrackYourWorldError) throw error;
      throw invalid('无法读取足迹文件，请检查文件路径和权限。');
    }
    try {
      result = await summarizeFootprintBytes(bytes);
    } catch (error) {
      throw invalid(error.message);
    }
  } else {
    const client = createClient();
    switch (command) {
      case 'login':
        stderr.write(`登录目标：${client.baseUrl}\n`);
        result = await client.login(await credentials(values.email, values['password-stdin']));
        break;
      case 'hotspots': {
        if (values.limit !== undefined && !/^\d+$/.test(values.limit)) throw invalid('--limit 必须是 1 到 200 的整数。');
        result = await client.hotspots({ limit: values.limit === undefined ? undefined : Number(values.limit) });
        break;
      }
      case 'account-status':
        result = await client.accountStatus();
        break;
      case 'verify-work-email':
        result = await runWorkVerification(client);
        break;
      case 'verify-school':
        result = await runSchoolVerification(client);
        break;
      case 'verification-status':
        result = await client.verificationStatus();
        break;
      case 'publish-plan':
        result = await client.publishPlan(planInput(values));
        break;
      case 'update-plan':
        result = await client.updatePlan(planInput(values));
        break;
      case 'destinations': {
        const options = {};
        if (values.q !== undefined) options.q = values.q;
        if (values.country !== undefined) options.countryCode = values.country;
        if (values.limit !== undefined) options.limit = wholeNumber(values.limit, 'limit');
        result = await client.destinations(options);
        break;
      }
      case 'search-trips':
      case 'groups': {
        const keys = { destination: 'destinationId', scope: 'destinationScope', start: 'startDate', end: 'endDate' };
        const options = Object.fromEntries(Object.entries(values).map(([key, value]) => [keys[key] ?? key, value]));
        result = await (command === 'groups' ? client.groups(options) : client.searchTrips(options));
        break;
      }
      case 'trip-detail':
        result = await client.tripDetail({ groupId: wholeNumber(values.id, 'id') });
        break;
      case 'matches':
        result = await client.matches(values);
        break;
      default:
        result = await client[command]();
    }
  }
  stdout.write(JSON.stringify(result, null, 2) + '\n');
}

main(process.argv.slice(2)).catch((error) => {
  stderr.write((error instanceof TrackYourWorldError ? error.message : '星迹命令执行失败。') + '\n');
  process.exitCode = 1;
});
