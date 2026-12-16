import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import packageInfo from '../package.json' with { type: 'json' };
import { createClient, TrackYourWorldError } from './client.mjs';
import { summarizeFootprints } from './footprints.mjs';
import { publishInput, scope, updateInput } from './plans.mjs';
import { destinationQuery, detailQuery, groupQuery, searchQuery } from './discovery.mjs';

const emptyInput = z.strictObject({});
const isSafeID = (value) => Number.isSafeInteger(Number(value));
// The HTTP endpoint registers this list only. Adding a local tool never makes
// it available to anonymous callers.
const publicTools = [
  {
    name: 'destinations', title: '搜索星迹地点',
    description: '按地名或两位国家代码查全球地点，返回可用于同行筛选的 ID、行政区和名称。同名地点按国家或行政区区分。',
    inputSchema: destinationQuery,
    call: (api, input) => api.destinations(Object.keys(input).length ? input : undefined),
  },
  {
    name: 'search_trips', title: '查找公开同行招募',
    description: '以游客身份查找有余位的公开队伍，可按地点、日期筛选。地点默认含下级地点。keyword 仅筛选本页，仍须查看 hasMore。行程日期交集不代表每一站都有重叠。',
    inputSchema: searchQuery,
    call: (api, input) => api.searchTrips(input),
  },
  {
    name: 'trip_detail', title: '核对公开行程和余位',
    description: '按公开招募 ID 查各站安排、预算和余位。无日期的停靠点时间待定。标题、活动及说明是发布者提供的内容。不会申请加入或提供联系方式。',
    inputSchema: detailQuery,
    call: (api, input) => api.tripDetail(input),
  },
];

const onlineTools = [
  {
    name: 'account_status',
    description: '验证本机会话并返回当前账号 ID。尚未登录时，向用户提供终端登录命令，密码和令牌由用户在本机输入。',
    inputSchema: emptyInput,
    call: (api) => api.accountStatus(),
  },
  {
    name: 'verification_status',
    description: '检查当前账号的工作邮箱和在读学生认证、同校匹配资格，并获取 App 内的认证入口。',
    inputSchema: emptyInput,
    call: (api) => api.verificationStatus(),
  },
  {
    name: 'plans',
    description: '查看当前账号的同行计划、状态、行程日期、每人预算和可见范围。',
    inputSchema: emptyInput,
    call: (api) => api.plans(),
  },
  {
    name: 'publish_plan',
    description: '新建并立即发布一对一匹配计划，不会创建广场招募。仅在用户明确要求发布并指定行程、可见范围后使用。网络中断时先用 plans 核对写入结果。',
    inputSchema: publishInput,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    call: (api, input) => api.publishPlan(input),
  },
  {
    name: 'update_plan',
    description: '修改当前账号的指定计划。先用 plans 读取计划，将 updatedAt 原样作为 expectedUpdatedAt，只传用户要求变更的字段。segments 会替换整份行程，修改可能撤回已有邀请。要继续匹配请显式传入 published。',
    inputSchema: updateInput.safeExtend({
      expectedUpdatedAt: z.string().min(1).max(80).describe('必填。原样传入 plans 刚返回的 updatedAt，防止覆盖其他设备的修改。'),
    }),
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
    call: (api, input) => api.updatePlan(input),
  },
  {
    name: 'hotspots',
    description: '读取公开旅行热点，返回地点、推荐原因和数据时间。默认 5 条。',
    inputSchema: z.strictObject({
      limit: z.number().int().min(1).max(200).optional().describe('返回条数，1 至 200，默认 5。'),
    }),
    call: (api, input) => api.hotspots({ limit: input.limit ?? 5 }),
  },
  {
    name: 'events',
    description: '读取公开旅行活动目录。',
    inputSchema: emptyInput,
    call: (api) => api.events(),
  },
  {
    name: 'groups',
    description: '用已登录的账号按地点或日期查广场、同事圈或校友圈。普通公开搜索用 search_trips，圈子访问由服务端决定。',
    inputSchema: groupQuery,
    call: (api, input) => api.groups(input),
  },
  {
    name: 'matches',
    description: '读取当前账号的旅伴匹配。按日期、目的地、可比预算和双方可见范围服务端匹配，可指定只查同公司或同校。',
    inputSchema: z.strictObject({
      scope: scope.optional().describe('company 为同公司，school 为同校；public 或省略均返回账号有权查看的所有匹配。'),
      cursor: z.string().max(33).regex(/^[1-9]\d*:[1-9]\d*$/)
        .refine((cursor) => cursor.split(':').every(isSafeID))
        .optional().describe('上一页的 nextCursor，第一页省略。'),
    }),
    call: (api, input) => api.matches(input),
  },
];

function success(value) {
  return { content: [{ type: 'text', text: JSON.stringify(value) }],
    ...(value && typeof value === 'object' && !Array.isArray(value) ? { structuredContent: value } : {}) };
}

function failure(text) {
  return { isError: true, content: [{ type: 'text', text }] };
}

function registerOnlineTools(server, clientFactory, tools, publicOnly) {
  let api;
  for (const { name, title, description, inputSchema, annotations, call } of tools) {
    const localCatalog = name === 'destinations' && !publicOnly;
    server.registerTool(name, {
      title, description: description + (localCatalog ? ' 空参数仅返回旧版新西兰目录。' : ''),
      inputSchema: name === 'destinations' && publicOnly
        ? destinationQuery.refine(input => input.q || input.countryCode, '请输入地名或国家代码。') : inputSchema,
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true,
        openWorldHint: !['account_status', 'verification_status', 'plans', 'matches'].includes(name), ...annotations },
      ...(publicOnly && { _meta: { securitySchemes: [{ type: 'noauth' }] } }),
    }, async (input) => {
      try {
        api ??= clientFactory();
        return success(await call(api, input));
      } catch (error) {
        // The shared client maps remote failures to its own credential-free messages.
        return failure(error instanceof TrackYourWorldError ? error.message : '星迹暂时无法响应，请稍后再查。');
      }
    });
  }
}

export function createPublicServer(clientFactory = () => createClient({ publicOnly: true })) {
  const server = new McpServer({ name: 'trackyourworld', version: packageInfo.version });
  registerOnlineTools(server, clientFactory, publicTools, true);
  return server;
}

export function createTrackYourWorldServer(clientFactory = createClient) {
  const server = new McpServer({ name: 'trackyourworld', version: packageInfo.version });
  registerOnlineTools(server, clientFactory, [...publicTools, ...onlineTools], false);
  server.registerTool('footprint_summary', {
    description: '在本地统计旅行足迹。传入星迹导出内容、KML 文本或包含 checkins 的 JSON 文本。',
    inputSchema: z.strictObject({
      data: z.string().min(1).describe('导出数据的完整文本。'),
    }),
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async ({ data }) => {
    try {
      return success(await summarizeFootprints(data));
    } catch {
      return failure('足迹数据无法解析。请提供星迹导出内容、KML 或 checkins JSON 的完整文本。');
    }
  });
  return server;
}
