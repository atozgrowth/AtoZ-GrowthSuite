import { auditWebsite, type CrawlResponse } from './crawl.js';
import { analyticsComparison, analyticsRequest, searchConsoleComparison } from './google-reports.js';
import { parseCampaignReport } from './google-ads-report.js';
import { pageSpeedReport } from './page-speed.js';
import { FixtureIntegrations, type Report } from './service.js';

const website = 'https://fixture.example.org/';
const pages = new Map<string, CrawlResponse>([
  ['/robots.txt', { status: 200, mediaType: 'text/plain', body: 'User-agent: *\nDisallow: /private' }],
  ['/sitemap.xml', { status: 200, mediaType: 'application/xml', body: '<urlset><url><loc>https://fixture.example.org/</loc></url></urlset>' }],
  ['/', { status: 200, mediaType: 'text/html', body: '<title>Sample website</title><meta name="description" content="Sample description"><h1>Home</h1><h2>Services</h2><script type="application/ld+json">{"@type":"Organization"}</script><a href="/missing">Missing</a>' }],
]);
const missing = { status: 404, mediaType: 'text/plain', body: '' };
const makeReport = (columns: Report['columns'], rows: Report['rows'], recommendations: string[] = []): Report =>
  ({ columns, rows, recommendations });

const current = { startDate: '2026-11-01', endDate: '2026-11-07' };
const previous = { startDate: '2026-10-25', endDate: '2026-10-31' };
const analyticsPeriod = (dates: typeof current, values: string[]) => {
  const { dimensions, metrics } = analyticsRequest(dates);
  return { dates, response: {
    dimensionHeaders: dimensions, metricHeaders: metrics,
    rows: [{ dimensionValues: ['google / organic', 'mobile', '/'].map(value => ({ value })),
      metricValues: values.map(value => ({ value })) }],
  } };
};
const searchPeriod = (dates: typeof current, clicks: number, impressions: number, position: number) => ({
  dates, response: { rows: [{ keys: ['sample services', '/'], clicks, impressions, ctr: clicks / impressions, position }] },
});

export const fixtureOwner = { id: '3e7894b2-ff19-4ddb-a2ce-bc017625a46e' };

export function createDemoIntegrations(audit: ConstructorParameters<typeof FixtureIntegrations>[1],
  owners: readonly string[] = [fixtureOwner.id]) {
  const campaigns = parseCampaignReport([{
    campaign: { id: '101', name: 'Sample search campaign', status: 'PAUSED' },
    metrics: { impressions: '1000', clicks: '93', costMicros: '15000000', conversions: 3.5 },
  }]);
  return new FixtureIntegrations(owners.map(userId => ({ userId, assets: [
    { id: 'website', kind: 'website', permissions: ['seo.audit', 'seo.pageSpeed'], reports: {
      'seo.pageSpeed': pageSpeedReport({ lighthouseResult: {
        categories: { performance: { score: 0.88 } },
        audits: { 'largest-contentful-paint': { numericValue: 2900 } },
      } }, { record: { metrics: {
        largest_contentful_paint: { percentiles: { p75: 2720 } },
        interaction_to_next_paint: { percentiles: { p75: 190 } },
        cumulative_layout_shift: { percentiles: { p75: '0.04' } },
      } } }, 'mobile'),
    } },
    { id: 'google', kind: 'googleAccount', permissions: ['analytics.accounts', 'business.accounts', 'googleAds.accounts', 'searchConsole.sites'], reports: {
      'analytics.accounts': makeReport(['assetId', 'resource'], [['analytics', 'accounts/11']]),
      'business.accounts': makeReport(['assetId', 'resource'], [['business', 'accounts/22']]),
      'googleAds.accounts': makeReport(['assetId', 'resource'], [['ads', 'customers/1234567890']]),
      'searchConsole.sites': makeReport(['assetId', 'resource', 'permission'], [['search', 'sc-domain:fixture.example.org', 'siteOwner']]),
    } },
    { id: 'analytics', kind: 'analyticsAccount', permissions: ['analytics.properties'], reports: {
      'analytics.properties': makeReport(['assetId', 'resource'], [['ga4', 'properties/1234']]),
    } },
    { id: 'ga4', kind: 'analyticsProperty', permissions: ['analytics.report'], reports: {
      'analytics.report': analyticsComparison([
        analyticsPeriod(current, ['150', '142', '91', '7']), analyticsPeriod(previous, ['125', '118', '75', '5']),
      ]),
    } },
    { id: 'search', kind: 'searchSite', permissions: ['searchConsole.performance'], reports: {
      'searchConsole.performance': searchConsoleComparison([
        searchPeriod(current, 18, 400, 6.1), searchPeriod(previous, 15, 375, 6.5),
      ]),
    } },
    { id: 'business', kind: 'businessAccount', permissions: ['business.locations'], reports: {
      'business.locations': makeReport(['assetId', 'name'], [['location-one', 'Sample North'], ['location-two', 'Sample South']]),
    } },
    { id: 'location-one', kind: 'businessLocation', permissions: ['business.profile', 'business.reviews', 'business.performance', 'business.replyDraft', 'business.postDraft'], reports: {
      'business.profile': makeReport(['field', 'present'], [['website', 'yes'], ['regularHours', 'yes'], ['specialHours', 'no']], ['review_special_hours']),
      'business.reviews': makeReport(['rating', 'count', 'unanswered'], [[5, 13, 2], [3, 2, 1]], ['review_unanswered_feedback']),
      'business.performance': makeReport(['startDate', 'endDate', 'metric', 'value'], [['2026-11-01', '2026-11-07', 'WEBSITE_CLICKS', 20]]),
      'business.replyDraft': makeReport(['state', 'text'], [['draft_only', 'Thank you for sharing your experience with us.']]),
      'business.postDraft': makeReport(['state', 'text'], [['draft_only', 'Visit our website to check our seasonal opening hours.']]),
    } },
    { id: 'location-two', kind: 'businessLocation', permissions: ['business.profile'], reports: {
      'business.profile': makeReport(['field', 'present'], [['website', 'no'], ['regularHours', 'yes']], ['review_website_field']),
    } },
    { id: 'ads', kind: 'adsCustomer', permissions: ['googleAds.campaignReport', 'googleAds.searchTerms', 'googleAds.adCopyDraft', 'googleAds.campaignDraft'], reports: {
      'googleAds.campaignReport': makeReport(['id', 'name', 'status', 'impressions', 'clicks', 'costMicros', 'conversions', 'currency'],
        campaigns.map(row => [row.id, row.name, row.status, row.impressions, row.clicks, row.costMicros, row.conversions, 'USD']),
        ['review_search_term_relevance']),
      'googleAds.searchTerms': makeReport(['campaignId', 'searchTerm', 'clicks', 'costMicros', 'conversions'], [['101', 'sample services', '12', '1800000', 1]]),
      'googleAds.adCopyDraft': makeReport(['state', 'headline', 'description'], [['draft_only', 'Explore Sample Services', 'See available services and opening hours.']]),
      'googleAds.campaignDraft': makeReport(['state', 'channel', 'name', 'budgetMicros', 'currency'], [['draft_only', 'SEARCH', 'Sample campaign', null, 'USD']]),
    } },
  ] })), audit, async (tool, asset, signal) => {
    if (tool !== 'seo.audit') return asset.reports?.[tool];
    const { recommendations, titleLengths, descriptionLengths, headingLevels, ...metrics } =
      await auditWebsite(website, async url => pages.get(url.pathname) ?? missing, signal);
    return makeReport(['metric', 'value'], [
      ...Object.entries(metrics), ['titleLengths', titleLengths.join(',')],
      ['descriptionLengths', descriptionLengths.join(',')], ['headingLevels', headingLevels.join(',')],
    ], recommendations);
  });
}
