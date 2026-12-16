import { z } from 'zod';
import { TrackYourWorldError } from './session.mjs';

export const scope = z.enum(['public', 'company', 'school']);
export const date = z.iso.date().refine(value => value >= '2000-01-01' && value <= '2100-12-31', '日期应在 2000–2100 年内。');
export const destinationId = z.string().max(100).regex(/^[a-zA-Z0-9_-]+$/)
  .describe('从 destinations 取得的地点 ID，不能用地名代替。');
const segment = z.strictObject({
  destinationId,
  startDate: date.describe('开始日期，YYYY-MM-DD。'),
  endDate: date.describe('结束日期，YYYY-MM-DD，含当天。'),
}).refine(part => part.startDate <= part.endDate, '结束日期应等于或晚于开始日期。');
export function validSpan(start, end) {
  return start <= end && Date.parse(end) - Date.parse(start) < 730 * 86400000;
}
const segments = z.array(segment).min(1).max(60)
  .refine(parts => !parts.length || validSpan(parts.map(p => p.startDate).sort()[0], parts.map(p => p.endDate).sort().at(-1)),
    '整份行程最多可跨 730 天。').describe('1 至 60 段行程。');
const amount = z.number().int().min(0).max(9999999);
const budget = z.strictObject({
  currency: z.enum(['CNY', 'NZD', 'USD']),
  min: amount.describe('每人全程预算下限，以元为单位。'),
  max: amount.describe('每人全程预算上限，以元为单位。'),
}).refine(range => range.min <= range.max, '预算下限须小于或等于上限。');
const visibility = scope.describe('public 为公开匹配，company 仅限同公司，school 仅限同校。');

export const publishInput = z.strictObject({
  segments,
  visibility,
  budget: budget.optional(),
});
export const updateInput = z.strictObject({
  planId: z.number().int().positive(),
  expectedUpdatedAt: z.string().min(1).max(80).optional().describe('原样传入 plans 返回的 updatedAt，避免覆盖其他设备刚刚修改的计划。'),
  segments: segments.optional().describe('提供时整体替换此计划原有行程。'),
  visibility: visibility.optional(),
  budget: budget.nullable().optional().describe('省略保留原预算，null 清除预算。'),
  status: z.enum(['published', 'paused', 'draft']).optional().describe('省略时，修改后的计划会暂停匹配。'),
}).refine(input => Object.keys(input).some(key => key !== 'planId' && key !== 'expectedUpdatedAt'), '请至少提供一项变更。');

export function checked(schema, input) {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const field = issue.path.join('.');
    throw new TrackYourWorldError('INVALID_INPUT', (field ? field + '：' : '') + issue.message);
  }
  return parsed.data;
}
