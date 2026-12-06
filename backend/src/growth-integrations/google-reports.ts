import type { Report } from './service.js';

export type DateRange = { startDate: string; endDate: string };
function day(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('Invalid report date');
  const time = Date.parse(value);
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== value) throw new Error('Invalid report date');
  return time;
}
function range(value: DateRange) {
  const days = (day(value.endDate) - day(value.startDate)) / 86400000;
  if (days < 0 || days >= 93) throw new Error('Invalid date range duration');
  return { startDate: value.startDate, endDate: value.endDate };
}

const dimensions = ['sessionSourceMedium', 'deviceCategory', 'landingPage'];
const metrics = ['sessions', 'activeUsers', 'engagedSessions', 'keyEvents'];
const maxRowsPerPeriod = 50;

export function analyticsRequest(dates: DateRange) {
  return { dateRanges: [range(dates)], dimensions: dimensions.map(name => ({ name })),
    metrics: metrics.map(name => ({ name })), limit: String(maxRowsPerPeriod) };
}

export function searchConsoleRequest(dates: DateRange) {
  return { ...range(dates), dimensions: ['query', 'page'], rowLimit: maxRowsPerPeriod, type: 'web' };
}

const asObject = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid report object');
  return value as Record<string, unknown>;
};
function cells(value: unknown, length: number) {
  if (!Array.isArray(value) || value.length !== length) throw new Error('Invalid provider row');
  return value as unknown[];
}
function text(value: unknown) {
  if (typeof value !== 'string' || value.length > 500) throw new Error('Invalid dimension');
  return value;
}
function metric(value: unknown, max = Number.MAX_SAFE_INTEGER) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > max) throw new Error('Invalid provider metric');
  return value;
}
function rows(value: unknown) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > maxRowsPerPeriod) throw new Error('Invalid provider row count');
  return value.map(asObject);
}

type Period = { dates: DateRange; response: unknown };
function compare(periods: readonly [Period, Period], read: (response: Record<string, unknown>) => Report['rows']) {
  return periods.flatMap(({ dates, response }) => {
    const { startDate, endDate } = range(dates);
    return read(asObject(response)).map(row => [startDate, endDate, ...row]);
  });
}

/** Each response must belong to the same authorized property and the corresponding request. */
export function analyticsComparison(periods: readonly [Period, Period]): Report {
  return { columns: ['startDate', 'endDate', ...dimensions, ...metrics], recommendations: [],
    rows: compare(periods, response => {
      for (const [key, expected] of [['dimensionHeaders', dimensions], ['metricHeaders', metrics]] as const) {
        if (!cells(response[key], expected.length).every((header, index) => asObject(header).name === expected[index])) {
          throw new Error('Unexpected provider headers');
        }
      }
      return rows(response.rows).map(row => [
        ...cells(row.dimensionValues, dimensions.length).map(cell => text(asObject(cell).value)),
        ...cells(row.metricValues, metrics.length).map(cell => {
          const value = text(asObject(cell).value);
          if (!/^\d{1,16}(?:\.\d{1,12})?$/.test(value)) throw new Error('Invalid GA4 metric');
          return metric(Number(value));
        }),
      ]);
    }) };
}

export function searchConsoleComparison(periods: readonly [Period, Period]): Report {
  return { columns: ['startDate', 'endDate', 'query', 'page', 'clicks', 'impressions', 'ctr', 'position'],
    recommendations: ['review_search_result_snippet'],
    rows: compare(periods, response => rows(response.rows).map(row => [
      ...cells(row.keys, 2).map(text),
      metric(row.clicks), metric(row.impressions), metric(row.ctr, 1), metric(row.position),
    ])) };
}
