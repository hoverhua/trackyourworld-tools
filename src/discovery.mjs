import { z } from 'zod';
import { date, destinationId, validSpan } from './plans.mjs';
import { TrackYourWorldError } from './session.mjs';

const text = z.string().trim().min(1).max(120).regex(/^[^\x00-\x1f\x7f]+$/);
export const destinationQuery = z.strictObject({
  q: text.optional().describe('地点中文名、英文名、别名或 ID，例如南宁或 Queenstown。'),
  countryCode: z.string().regex(/^[a-zA-Z]{2}$/).toUpperCase().optional().describe('两位国家或地区代码，如 CN 或 NZ。'),
  limit: z.number().int().min(1).max(100).optional().describe('最多返回几个地点，默认 20。'),
}).refine(query => query.limit === undefined || query.q || query.countryCode, '指定条数时请给出地名或国家代码。');

export const cursor = z.string().max(16).regex(/^[1-9]\d*$/).refine(v => Number.isSafeInteger(Number(v)));
const filters = {
  destinationId: destinationId.optional(),
  destinationScope: z.enum(['within', 'exact']).optional()
    .describe('within 包含选定地点及下级地点，exact 仅限本站。需同时传 destinationId。'),
  startDate: date.optional().describe('可同行的第一天，与 endDate 一起提供，含当天。'),
  endDate: date.optional().describe('可同行的最后一天，含当天。按站点日期与行程筛选，跨度最多 730 天。'),
  cursor: cursor.optional().describe('翻页时原样沿用上页 nextCursor 和筛选条件。'),
};
function validatedFilters(schema) {
  return schema.refine(input => !input.destinationScope || input.destinationId, '指定地点范围时必须传入目的地 ID。')
    .refine(({ startDate, endDate }) => (!startDate && !endDate) || (startDate && endDate && validSpan(startDate, endDate)),
      '请同时提供起止日期，结束日期不得早于开始日期，最多 730 天。');
}
export const groupQuery = validatedFilters(z.strictObject({
  ...filters,
  circle: z.enum(['public', 'work', 'school']).optional().describe('登录后查公开广场、同事圈或校友圈，默认 public。'),
}));
export const searchQuery = validatedFilters(z.strictObject({
  ...filters,
  keyword: text.optional().describe('可选，在本页的标题、地点和路线中查找原文关键词，如“广西”。不替代地点 ID。'),
}));
export const detailQuery = z.strictObject({
  groupId: z.number().int().positive().describe('search_trips 返回的公开招募 ID。'),
});

// Public clients receive an allowlist, even when a newer API adds fields.
const label = z.string().max(256);
const place = z.object({ id: destinationId, nameZh: label, nameEn: label, countryCode: label });
const source = z.object({ name: label, url: label, license: label, licenseUrl: label, changes: z.string().max(1000).optional() });
const world = z.object({
  coverage: z.literal('world'), version: z.number().int(), hasMore: z.boolean(),
  attribution: source.extend({ additionalSource: source.optional() }).optional(),
  destinations: z.array(place.extend({
    parentId: destinationId.nullable(), level: label, admin1: label.optional(), admin2: label.optional(),
    latitude: z.number().nullish(), longitude: z.number().nullish(),
  })).max(100),
});
export function publicPlaces(raw) {
  const result = world.safeParse(raw);
  if (!result.success) throw new TrackYourWorldError('INVALID_RESPONSE', '服务未返回有效的全球地点搜索结果。');
  return result.data;
}
const point = z.object({
  destinationId, startDate: date.nullish(), endDate: date.nullish(), note: z.string().max(1000).optional(),
});
const trip = z.object({
  id: z.number().int().positive(), title: z.string().max(60), circle: z.literal('public'), status: z.literal('open'),
  segment: z.object({ destinationId, destinationLabel: label, startDate: date, endDate: date }),
  destinations: z.array(place).min(1).max(60), itinerary: z.array(point).min(1).max(60),
  capacity: z.number().int().positive(), remainingSpots: z.number().int().positive(),
  memberCount: z.number().int().nonnegative(),
  budget: z.object({ currency: z.enum(['CNY','NZD','USD']), min: z.number().int(), max: z.number().int() }).nullable(),
  routeSummary: z.string().max(4000).nullish(),
  dailyPlan: z.array(z.object({ date, notes: z.string().max(1500) })).max(60).optional(),
  genderPreference: z.enum(['any','female','male']).nullish(),
}).refine(g => g.itinerary.length === g.destinations.length &&
  g.itinerary.every((stop, i) => stop.destinationId === g.destinations[i].id));

const page = z.object({ groups: z.array(trip).max(20), hasMore: z.boolean(), nextCursor: cursor.nullable() })
  .refine(p => p.hasMore === (p.nextCursor !== null));
function invalid() {
  throw new TrackYourWorldError('INVALID_RESPONSE', '公开招募数据不完整或范围不符，请刷新后再试。');
}
function summary(g) {
  return {
    groupId: g.id, title: g.title, startDate: g.segment.startDate, endDate: g.segment.endDate,
    route: [...new Set(g.destinations.map(d => d.nameZh || d.nameEn))],
    remainingSpots: g.remainingSpots, capacity: g.capacity, memberCount: g.memberCount, budget: g.budget,
    genderPreference: g.genderPreference ?? null,
  };
}
const fold = value => value.normalize('NFKC').toLowerCase();
export function publicResults(raw, { keyword, startDate, endDate }) {
  const result = page.safeParse(raw);
  if (!result.success) invalid();
  const { groups, hasMore, nextCursor } = result.data;
  const trips = groups.filter(g => !keyword ||
    [g.title, g.segment.destinationLabel, g.routeSummary, ...g.destinations.flatMap(d => [d.nameZh, d.nameEn])]
      .some(value => value && fold(value).includes(fold(keyword))))
    .map(g => {
      const trip = summary(g);
      if (startDate) {
        // This is the overlap of the two whole date ranges. Only a dated stop
        // can establish that a particular location is visited on a given day.
        const start = startDate > trip.startDate ? startDate : trip.startDate;
        const end = endDate < trip.endDate ? endDate : trip.endDate;
        if (start > end) invalid();
        trip.tripDateOverlap = { startDate: start, endDate: end, days: 1 + (Date.parse(end) - Date.parse(start)) / 86400000 };
      }
      return trip;
    });
  return { trips, hasMore, nextCursor, ...(keyword ? { searchedOnPage: groups.length } : {}) };
}

export function publicDetail(raw, groupId) {
  const result = trip.safeParse(raw?.group);
  if (!result.success || result.data.id !== groupId) invalid();
  const g = result.data;
  return { ...summary(g), routeSummary: g.routeSummary ?? null, dailyPlan: g.dailyPlan ?? [],
    itinerary: g.itinerary.map((stop, i) => ({ ...stop, name: g.destinations[i].nameZh || g.destinations[i].nameEn })) };
}
