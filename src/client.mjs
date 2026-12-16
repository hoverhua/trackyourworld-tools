import { readSession, removeSession, saveSession, TrackYourWorldError, validToken } from './session.mjs';
import { checked, publishInput, scope as matchScope, updateInput } from './plans.mjs';
import { destinationQuery, detailQuery, groupQuery, searchQuery, publicDetail, publicPlaces, publicResults } from './discovery.mjs';
import { join } from 'node:path';

export { TrackYourWorldError };
export const DEFAULT_BASE_URL = 'https://api.trackyourworld.cn/api';
// A Git marketplace is installed in Codex's plugin cache, not in the user's cwd.
const shellQuote = value => "'" + value.replaceAll("'", "'\\''") + "'";
const cli = typeof __TRACKYOURWORLD_PLUGIN__ === 'undefined'
  ? 'trackyourworld' : 'node ' + shellQuote(join(__dirname, 'cli.cjs'));

function inputError(message) {
  return new TrackYourWorldError('INVALID_INPUT', message);
}

const planErrors = {
  AFFILIATION_REQUIRED: '请在本机的终端运行 ' + cli + ' verification-status 查看组织认证入口。',
  INVALID_EMAIL: '请输入有效的个人工作邮箱。',
  UNTRUSTED_DOMAIN: '此邮箱域名尚未开通工作邮箱认证。',
  INVALID_CODE: '验证码无效或已过期。',
  VERIFICATION_UNAVAILABLE: '工作邮箱认证暂时无法发送验证码。',
  MAILBOX_IN_USE: '此工作邮箱已绑定其他账号。',
  UNKNOWN_DESTINATION: '请从 destinations 返回的目录中选择目的地 ID。',
  GROUP_NOT_FOUND: '该招募已结束、满员或当前不可见，请重新查询公开广场。',
  CIRCLE_MEMBERSHIP_REQUIRED: '当前账号没有该圈子的访问权限，请在星迹 App 核对认证及加入状态。',
  INVALID_DESTINATION_SEARCH: '请提供地名或两位国家代码，条数为 1 至 100。',
  INVALID_DATE_RANGE: '请核对开始和结束日期。',
  PLAN_TOO_LONG: '一次行程最多可跨 730 天。',
  PLAN_EXPIRED: '请将计划改为包含未来日期后再发布。',
  PLAN_NOT_FOUND: '未找到当前账号的这份计划，请重新查询 plans。',
  PLAN_CHANGED: '这份计划已被修改。请用 plans 读取最新行程、预算和可见范围，核对后使用最新 updatedAt 再提交。',
  PLAN_LIMIT: '当前账号的计划数量已达上限。',
  RATE_LIMITED: '操作过于频繁，请稍后再试。',
};

function normalizeBaseUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw inputError('API 地址必须是以 /api 结尾的完整 HTTPS 地址。');
  }
  const loopback = url.hostname === 'localhost' || url.hostname === '[::1]' || /^127\.\d+\.\d+\.\d+$/.test(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) {
    throw inputError('远程 API 必须使用 HTTPS。本机回环地址可以使用 HTTP。');
  }
  const pathname = url.pathname.replace(/\/+$/, '');
  if (url.username || url.password || url.search || url.hash || !pathname.endsWith('/api')) {
    throw inputError('API 地址应以 /api 结尾，且不能包含凭据、查询或片段。');
  }
  return url.origin + pathname;
}

function validateCursor(cursor, pattern) {
  if (cursor === undefined) return {};
  if (typeof cursor !== 'string' || cursor.length > 33 || !pattern.test(cursor) ||
    !cursor.split(':').every(id => Number.isSafeInteger(Number(id)))) {
    throw inputError('分页游标格式错误，请使用上一页返回的 nextCursor。');
  }
  return { cursor };
}

export function createClient({ baseUrl, token, publicOnly = false } = {}) {
  // Keep an endpoint and its credential in the same configuration namespace.
  const legacyEnv = typeof __TRACKYOURWORLD_PLUGIN__ === 'undefined' && process.env.TRACKYOURWORLD_API_BASE_URL === undefined &&
    process.env.TRACKYOURWORLD_TOKEN === undefined;
  const envBase = legacyEnv ? process.env.STARTRAILS_API_BASE_URL : process.env.TRACKYOURWORLD_API_BASE_URL;
  const envToken = legacyEnv ? process.env.STARTRAILS_TOKEN : process.env.TRACKYOURWORLD_TOKEN;
  const configuredBase = envBase || DEFAULT_BASE_URL;
  const base = normalizeBaseUrl(baseUrl ?? (publicOnly ? DEFAULT_BASE_URL : configuredBase));

  async function request(path, { query = {}, authenticated = false, body, method = 'GET' } = {}) {
    if (publicOnly && (authenticated || method !== 'GET' || body !== undefined)) {
      throw new TrackYourWorldError('PUBLIC_ONLY', '公开服务仅支持游客查询。');
    }
    const url = new URL(base + path);
    url.search = new URLSearchParams(query).toString();
    const headers = { Accept: 'application/json' };
    if (authenticated) {
      // An explicit endpoint override must not inherit another endpoint's environment token.
      let bearer = token;
      if (bearer === undefined && (baseUrl === undefined || base === normalizeBaseUrl(configuredBase))) {
        bearer = envToken;
      }
      if (!bearer) bearer = await readSession(base);
      if (!bearer) throw new TrackYourWorldError('AUTH_REQUIRED', '请在自己的终端运行 ' + cli + ' login，然后重试。', 401);
      if (!validToken(bearer)) throw inputError('登录令牌格式错误，请重新登录或检查 TRACKYOURWORLD_TOKEN。');
      headers.Authorization = 'Bearer ' + bearer;
    }
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    let response;
    try {
      response = await fetch(url, {
        method,
        body: body === undefined ? undefined : JSON.stringify(body),
        headers, credentials: 'omit', redirect: 'manual', signal: AbortSignal.timeout(20000),
      });
    } catch {
      const message = path.startsWith('/travel-matching/v2/plans')
        ? '未收到写入结果。请先查询 plans 确认是否已保存，再决定是否重试。'
        : '无法连接星迹 API，请检查网络和 API 地址。';
      throw new TrackYourWorldError('NETWORK_ERROR', message);
    }
    if (!response.ok) {
      const status = response.status;
      // Translate recognized stable codes only. Never pass through remote error text.
      const payload = await response.json().catch(() => null);
      if (status === 401 && path === '/auth/login') throw new TrackYourWorldError('LOGIN_FAILED', '登录失败，请检查邮箱和密码。', status);
      if (status === 401 && !authenticated) throw new TrackYourWorldError('PUBLIC_UNAVAILABLE', '此服务暂不支持游客查询。', status);
      if (status === 401) throw new TrackYourWorldError('AUTH_REQUIRED', '登录已过期或无效，请在自己的终端运行 ' + cli + ' login。', status);
      if (typeof payload?.code === 'string' && Object.hasOwn(planErrors, payload.code)) {
        throw new TrackYourWorldError(payload.code, planErrors[payload.code], status);
      }
      if (status === 404 && path.startsWith('/travel-matching/v2/plans')) {
        throw new TrackYourWorldError('API_ERROR', '此服务未提供新版计划写入接口，或未找到当前账号的计划。', status);
      }
      throw new TrackYourWorldError('API_ERROR', `星迹 API 返回 HTTP ${status}。`, status);
    }
    try {
      return await response.json();
    } catch {
      throw new TrackYourWorldError('INVALID_RESPONSE', '星迹 API 没有返回有效的 JSON。', response.status);
    }
  }

  return {
    baseUrl: base,
    destinations(input = {}) {
      const query = checked(destinationQuery, input);
      if (!query.q && !query.countryCode) return request('/travel-matching/destinations');
      return request('/travel-matching/destinations/search', { query }).then(publicPlaces);
    },
    searchTrips(input = {}) {
      const { keyword, ...filters } = checked(searchQuery, input);
      if (filters.destinationId) filters.destinationScope ??= 'within';
      return request('/travel-groups', { query: { circle: 'public', ...filters } })
        .then(raw => publicResults(raw, { ...filters, keyword }));
    },
    tripDetail(input) {
      const { groupId } = checked(detailQuery, input);
      return request('/travel-groups/' + groupId, { query: { circle: 'public' } })
        .then(raw => publicDetail(raw, groupId));
    },
    hotspots({ limit } = {}) {
      if (limit !== undefined && (!Number.isInteger(limit) || limit < 1 || limit > 200)) {
        throw inputError('热点数量必须是 1 到 200 的整数。');
      }
      return request('/hotspots', { query: limit === undefined ? {} : { limit: String(limit) } });
    },
    events: () => request('/events'),
    groups(input = {}) {
      const { circle, ...query } = checked(groupQuery, input);
      if (query.destinationId) query.destinationScope ??= 'within';
      if (!circle || circle === 'public') return request('/travel-groups', { query, authenticated: true });
      const schoolAudience = 'campus-email-v1';
      return request('/travel-groups/my-circles', { query: { scope: circle, schoolAudience, ...query }, authenticated: true })
        .then(result => {
          if (result?.scope !== circle || result.schoolAudience !== schoolAudience || !Array.isArray(result.groups)
            || result.groups.some(group => circle === 'work' ? !['public', 'work'].includes(group.circle)
              : group.circle !== 'school' || group.schoolAudience !== schoolAudience)) {
            throw new TrackYourWorldError('UNSUPPORTED_SCOPE', '服务未确认所选圈子的范围，已停止查询。');
          }
          return result;
        });
    },
    matches({ cursor, scope } = {}) {
      const query = validateCursor(cursor, /^[1-9]\d*:[1-9]\d*$/);
      if (scope !== undefined) query.scope = checked(matchScope, scope);
      return request('/travel-matching/matches', { query, authenticated: true }).then(result => {
        if (scope && scope !== 'public' && result?.scope !== scope) {
          throw new TrackYourWorldError('UNSUPPORTED_SCOPE', '当前服务未确认组织匹配范围，请连接支持组织匹配的星迹 API。');
        }
        return result;
      });
    },
    plans: () => request('/travel-matching/plans', { authenticated: true }),
    publishPlan(input) {
      const plan = checked(publishInput, input);
      return request('/travel-matching/v2/plans', { method: 'POST', authenticated: true, body: { ...plan, status: 'published' } });
    },
    updatePlan(input) {
      const { planId, expectedUpdatedAt, ...changes } = checked(updateInput, input);
      const path = '/travel-matching/v2/plans/' + planId;
      const body = expectedUpdatedAt === undefined ? changes : { ...changes, expectedUpdatedAt };
      if (Object.keys(changes).length === 1 && changes.status) {
        return request(path + '/status', { method: 'POST', authenticated: true, body });
      }
      return request(path, { method: 'PUT', authenticated: true, body });
    },
    async accountStatus() {
      try {
        const me = await request('/auth/me', { authenticated: true });
        if (me?.success !== true || !Number.isSafeInteger(me.data?.id)) {
          throw new TrackYourWorldError('INVALID_RESPONSE', '服务未返回有效的账户状态。');
        }
        return { authenticated: true, accountId: me.data.id };
      } catch (error) {
        if (error.code !== 'AUTH_REQUIRED') throw error;
        return { authenticated: false, loginCommand: cli + ' login',
          instructions: '在自己的终端输入账号和密码。请勿把密码、令牌或验证码发到对话。完成后可回到此会话重试。' };
      }
    },
    async verificationStatus() {
      const [mailbox, student] = await Promise.all([
        request('/identity/mailbox', { authenticated: true }),
        request('/verification/student', { authenticated: true }),
      ]);
      const work = mailbox?.data?.work;
      const study = student?.data;
      if (typeof work?.enabled !== 'boolean' || typeof study?.available !== 'boolean') {
        throw new TrackYourWorldError('INVALID_RESPONSE', '服务未返回有效的认证状态。');
      }
      const studentStatus = ['pending', 'verified', 'expired', 'revoked', 'rejected'].includes(study.status)
        ? study.status : 'unverified';
      return {
        company: { verificationAvailable: work.enabled, verified: Boolean(work.verification),
          ...(work.verification?.organization ? { organization: work.verification.organization } : {}) },
        school: { verificationAvailable: study.available, studentStatus,
          schoolMatchingEligible: studentStatus === 'verified' && study.schoolMatchingEligible === true },
        workVerificationCommand: cli + ' verify-work-email',
        schoolVerificationCommand: cli + ' verify-school',
        instructions: '请本人在交互终端运行对应命令。学生计划匹配与校园邮箱圈的资格分开，圈子请在星迹 App 中核对。',
      };
    },
    async sendWorkCode(email) {
      const result = await request('/identity/mailbox/work/send-code', { method: 'POST', authenticated: true, body: { email } });
      if (result?.success !== true) throw new TrackYourWorldError('INVALID_RESPONSE', '服务未确认验证码已发送。');
    },
    async verifyWorkCode(email, code) {
      const result = await request('/identity/mailbox/work/verify', { method: 'POST', authenticated: true, body: { email, code } });
      if (result?.success !== true) throw new TrackYourWorldError('INVALID_RESPONSE', '服务未确认工作邮箱验证成功。');
    },
    getSchoolVerification: () => request('/verification/student', { authenticated: true }),
    submitSchoolVerification: body => request('/verification/student', { method: 'POST', authenticated: true, body }),
    withdrawSchoolVerification: () => request('/verification/student', { method: 'DELETE', authenticated: true }),
    async login({ email, password }) {
      if (typeof email !== 'string' || !email.trim() || typeof password !== 'string' || !password) {
        throw inputError('请输入邮箱和密码。');
      }
      const result = await request('/auth/login', { method: 'POST', body: { email: email.trim(), password } });
      if (!result?.success || !validToken(result.token)) {
        throw new TrackYourWorldError('INVALID_RESPONSE', '登录响应缺少有效的令牌。');
      }
      await saveSession(base, result.token);
      return { loggedIn: true, baseUrl: base };
    },
    async logout() {
      if (publicOnly) throw new TrackYourWorldError('PUBLIC_ONLY', '公开服务不管理会话。');
      return { removedLocalSession: await removeSession(base), baseUrl: base };
    },
  };
}
