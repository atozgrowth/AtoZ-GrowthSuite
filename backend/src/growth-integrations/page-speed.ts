import type { Report } from './service.js';

function object(value: unknown) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export function pageSpeedReport(pageSpeed: unknown, crux: unknown, strategy: 'mobile' | 'desktop'): Report {
  if (strategy !== 'mobile' && strategy !== 'desktop') throw new Error('Invalid strategy');
  const lighthouse = object(object(pageSpeed).lighthouseResult);
  const score = object(object(lighthouse.categories).performance).score;
  const lcp = object(object(lighthouse.audits)['largest-contentful-paint']).numericValue;
  const field = object(object(object(crux).record).metrics);
  const rows: Report['rows'] = [];
  const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;
  if (finite(score) && score <= 1) rows.push(['lighthouse_lab', strategy, 'performance', 'score', 'ratio', score]);
  if (finite(lcp)) rows.push(['lighthouse_lab', strategy, 'performance', 'LCP', 'ms', lcp]);
  const measurements = [
    ['largest_contentful_paint', 'LCP_p75', 'ms'],
    ['interaction_to_next_paint', 'INP_p75', 'ms'],
    ['cumulative_layout_shift', 'CLS_p75', 'ratio'],
  ] as const;
  for (const [key, metric, unit] of measurements) {
    const value = object(object(field[key]).percentiles).p75;
    const parsed = key === 'cumulative_layout_shift' && typeof value === 'string' &&
      /^\d{1,6}(?:\.\d{1,8})?$/.test(value) ? Number(value) : value;
    if (finite(parsed)) rows.push(['crux_field', strategy, 'url', metric, unit, parsed]);
  }
  return {
    columns: ['source', 'strategy', 'category', 'metric', 'unit', 'value'],
    rows,
    recommendations: finite(lcp) && lcp > 2500 ? ['review_largest_contentful_paint'] : [],
  };
}
