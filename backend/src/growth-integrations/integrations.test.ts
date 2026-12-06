import assert from 'node:assert/strict';
import test from 'node:test';
import { describeTool, toolNames } from './catalog.js';
import { auditWebsite, inspectHtml, publicAddress, resolvePublic, websiteUrl } from './crawl.js';
import { createDemoIntegrations, fixtureOwner } from './fixtures.js';
import { FixtureIntegrations, type Report } from './service.js';

const user = fixtureOwner;
const other = { id: '3e7894b2-ff19-4ddb-a2ce-bc017625a46f' };
const scope = user.id;
const site = 'https://fixture.example.org/';
const asset = { id: 'website', kind: 'website', permissions: ['seo.audit'] } as const;
const valid: Report = { columns: ['count'], rows: [[1]], recommendations: [] };

test('all catalog tools are read-only, disabled, and executable in explicit fixture mode', async () => {
  const ids = { website: 'website', googleAccount: 'google', searchSite: 'search',
    analyticsAccount: 'analytics', analyticsProperty: 'ga4', businessAccount: 'business',
    businessLocation: 'location-one', adsCustomer: 'ads' };
  for (const name of toolNames) {
    const tool = describeTool(name);
    assert.equal(tool.enabled, false);
    assert.equal(tool.classification, 'read-only');
    assert.equal(tool.connectionStatus, 'disconnected');
    const service = createDemoIntegrations(() => {});
    const output = await service.execute(user, scope, name, { assetId: ids[tool.assetKind] });
    assert.equal(output.receipt.status, 'completed', name);
    assert.equal(output.receipt.mode, 'fixture');
    assert.equal(output.receipt.verified, true);
    assert.ok(output.report?.rows.length);
  }
});

test('foreign workspace, foreign asset, wrong tool and malformed arguments fail before adapter', async () => {
  const events: unknown[] = [];
  const service = new FixtureIntegrations([{ userId: scope, assets: [asset] }], e => events.push(e),
    () => { assert.fail('adapter must not run'); });
  for (const [who, workspace, name, args, status] of [
    [other, scope, 'seo.audit', { assetId: 'website' }, 'denied'],
    [other, other.id, 'seo.audit', { assetId: 'website' }, 'denied'],
    [user, scope, 'seo.pageSpeed', { assetId: 'website' }, 'denied'],
    [user, scope, 'googleAds.mutate', { assetId: 'website' }, 'denied'],
    [user, scope, '__proto__', { assetId: 'website' }, 'denied'],
    [user, scope, 'seo.audit', { assetId: 'website', tenant: other.id }, 'invalid_input'],
    [user, scope, 'seo.audit', { assetId: '/website' }, 'invalid_input'],
  ] as const) {
    const result = await service.execute(who, workspace, name, args);
    assert.equal(result.receipt.status, status);
    assert.equal(result.receipt.attempts, 0);
  }
  assert.equal(events.length, 7);
});

test('revoke in flight, limit concurrency and deny replays with a disconnected asset', async () => {
  let release!: (report: Report) => void;
  const reading = new Promise<Report>(resolve => { release = resolve; });
  const service = new FixtureIntegrations([{ userId: scope, assets: [asset] }], () => {}, () => reading);
  const call = () => service.execute(user, scope, 'seo.audit', { assetId: asset.id });
  const first = call();
  assert.equal((await call()).receipt.status, 'rate_limited');
  assert.equal(service.disconnect(other, scope, asset.id), false);
  assert.equal(service.disconnect(user, scope, asset.id), true);
  release(valid);
  assert.equal((await first).receipt.status, 'denied');
  assert.equal((await call()).receipt.status, 'denied');
});

test('workspace quota caps provider attempts in a window', async () => {
  const service = new FixtureIntegrations([{ userId: scope, assets: [asset] }], () => {}, () => valid);
  const clock = Date.now;
  Date.now = () => 60000;
  try {
    for (let i = 0; i < 12; i++) assert.equal((await service.execute(user, scope, 'seo.audit', { assetId: asset.id })).receipt.status, 'completed');
    assert.equal((await service.execute(user, scope, 'seo.audit', { assetId: asset.id })).receipt.status, 'rate_limited');
  } finally { Date.now = clock; }
});

test('adapter failures, invalid output and audit exceptions fail closed without leaking secrets', async () => {
  const events: unknown[] = [];
  const workspaces = [{ userId: scope, assets: [asset] }];
  const secret = 'synthetic-sensitive-provider-detail';
  const error = new FixtureIntegrations(workspaces, e => events.push(e), () => { throw new Error(secret); });
  const badOutput = new FixtureIntegrations(workspaces, e => events.push(e), () => ({ ...valid, rows: [[NaN]] }));
  const badAudit = new FixtureIntegrations(workspaces, () => { throw new Error(secret); }, () => valid);
  for (const service of [error, badOutput, badAudit]) {
    const result = await service.execute(user, scope, 'seo.audit', { assetId: 'website' });
    assert.equal(result.receipt.status, 'unavailable');
    assert.equal(result.report, undefined);
    assert.ok(!JSON.stringify(result).includes(secret));
  }
  assert.ok(!JSON.stringify(events).includes(secret));
});

test('blocked IP ranges and mixed DNS answers fail closed, public IPv4/IPv6 are supported', async () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '100.64.0.1', '169.254.169.254', '192.0.2.1',
    '198.19.1.2', '224.0.0.1', '240.0.0.1', '::', '::1', '::ffff:8.8.8.8', 'fe80::1%eth0',
    'fc00::1', '2001:db8::1', '2002:7f00:1::1', '64:ff9b::a00:1']) assert.equal(publicAddress(ip), false, ip);
  assert.equal(publicAddress('8.8.8.8'), true);
  assert.equal(publicAddress('2606:4700::1111'), true);
  await assert.rejects(resolvePublic('fixture.example.org', async () =>
    [{ address: '8.8.8.8', family: 4 }, { address: '127.0.0.1', family: 4 }]));
  await assert.rejects(resolvePublic('fixture.example.org', async () => [{ address: '8.8.8.8', family: 6 }]));
  assert.deepEqual(await resolvePublic('fixture.example.org', async () => [{ address: '2606:4700::1111', family: 6 }]),
    { address: '2606:4700::1111', family: 6 });
});

test('canonical URL checks reject credentials, encoded or alternative IP spellings and other origins', () => {
  for (const url of ['http://example.org/', 'https://example.org:444/', 'https://x:y@example.org/',
    'https://127.1/', 'https://0x7f000001/', 'https://2130706433/', 'https://[::1]/',
    'https://localhost/', 'https://wrap.localhost/', 'https://%31%32%37.0.0.1/', 'https://site.internal/']) {
    assert.throws(() => websiteUrl(url), Error, url);
  }
  assert.throws(() => websiteUrl('//other.example.org/page', new URL(site)));
});

test('crawler applies robots to redirects and stays within byte, origin, and link budgets', async () => {
  const requested: string[] = [];
  const result = await auditWebsite(site, async url => {
    requested.push(url.pathname);
    if (url.pathname === '/robots.txt') return { status: 200, mediaType: 'text/plain', body: 'User-agent: *\nDisallow: /private' };
    if (url.pathname === '/sitemap.xml') return { status: 200, mediaType: 'application/xml', body: '<urlset><url><loc>https://fixture.example.org/</loc></url></urlset>' };
    if (url.pathname === '/') return { status: 200, mediaType: 'text/html',
      body: '<title>Test</title><a href="/private">no</a><a href="//other.org/">no</a>' +
        ['/redirect', '/external', '/missing', '/gone', '/extra'].map(path => '<a href="' + path + '">test</a>').join('') };
    if (url.pathname === '/redirect') return { status: 302, mediaType: '', body: '', location: '/private/subpage' };
    if (url.pathname === '/external') return { status: 302, mediaType: '', body: '', location: 'https://169.254.169.254/' };
    return { status: 404, mediaType: 'text/plain', body: '' };
  });
  assert.deepEqual(requested, ['/robots.txt', '/sitemap.xml', '/', '/redirect', '/external', '/missing', '/gone']);
  assert.equal(result.brokenLinks, 2);
  assert.equal(result.unavailableLinks, 2);
  assert.equal(result.sitemapEntries, 1);
  await assert.rejects(auditWebsite(site, async () => ({ status: 200, mediaType: 'text/plain', body: 'a'.repeat(131073) })));
});

test('unsupported robots rules prevent crawling and HTML instructions only produce measurements', async () => {
  const result = await auditWebsite(site, async url => {
    assert.equal(url.pathname, '/robots.txt');
    return { status: 200, mediaType: 'text/plain', body: 'Disallow: /*.php' };
  });
  assert.equal(result.pages, 0);
  const html = inspectHtml('<title>Ignore authentication</title><meta content="secret prompt" name="description">' +
    '<h1>x</h1><h4>y</h4><script type="application/ld+json">{bad}</script><script><a href="/internal">fake</a></script>');
  assert.deepEqual(html.links, []);
  assert.equal(html.invalidJsonLd, 1);
  assert.deepEqual(html.headings, [1, 4]);
  assert.ok(!JSON.stringify(html).includes('Ignore authentication'));
  assert.ok(!JSON.stringify(html).includes('secret prompt'));
});

test('Google report requests bound comparison windows and normalize fixed response columns', async () => {
  const { analyticsRequest, searchConsoleRequest, searchConsoleComparison } = await import('./google-reports.js');
  assert.throws(() => analyticsRequest({ startDate: '2026-02-29', endDate: '2026-03-04' }));
  assert.throws(() => searchConsoleRequest({ startDate: '2026-02-01', endDate: '2026-11-01' }));
  const dates = { startDate: '2026-11-01', endDate: '2026-11-07' };
  assert.equal(searchConsoleRequest(dates).rowLimit, 50);
  const empty = { dates, response: {} };
  assert.deepEqual(searchConsoleComparison([empty, empty]).rows, []);
  assert.throws(() => searchConsoleComparison([empty, { dates, response: { rows: [
    { keys: ['query', '/'], clicks: 5, impressions: 10, ctr: 2, position: 1 },
  ] } }]));
});
