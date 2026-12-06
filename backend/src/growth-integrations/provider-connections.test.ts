import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { LocalConnectionStore } from './connection-store.js';
import { billingAllowed, connectionProviders, googleOAuthProviders, type GoogleOAuthProvider } from './connection-providers.js';
import { FixtureProviderConnections } from './provider-connections.js';
import { googleProviderFixtures, pageSpeedWebsiteFixture } from './provider-fixtures.js';
import { FixtureSupportGrants } from './support-grants.js';

const tenant = 'd76ec4c2-396d-42ae-8353-d64bab9b99c8';
const other = 'f05829bd-b76a-4ca8-b6a4-95f796f3b144';
const staffId = 'ba0f6122-8aeb-4b46-b6a7-5749551f00b6';
const owner = { role: 'owner', userId: tenant } as const;
const foreign = { role: 'owner', userId: other } as const;
const staff = { role: 'admin', userId: staffId } as const;
const config = { applicationId: 'fixture-app', callbackUrl: 'https://app.example.test/oauth/callback',
  authorizationUrl: 'https://accounts.example.test/auth', issuer: 'https://accounts.example.test' };

function harness(t: TestContext, filename = ':memory:') {
  const store = new LocalConnectionStore(filename);
  t.after(() => store.close());
  let challenge = '';
  const adapters = googleProviderFixtures(() => challenge);
  const service = new FixtureProviderConnections(store, Buffer.alloc(32, 11), config, adapters);
  const start = (provider: GoogleOAuthProvider, actor = owner) => {
    const result = service.begin(actor, actor.userId, provider);
    if (!result.ok) throw new Error('Could not start fixture');
    const url = new URL(result.authorizationUrl);
    challenge = url.searchParams.get('code_challenge')!;
    const callback = new URL(config.callbackUrl);
    callback.search = new URLSearchParams({ state: url.searchParams.get('state')!, iss: config.issuer, code: 'fixture-code' }).toString();
    return { url, callback };
  };
  return { store, adapters, service, start };
}

test('four OAuth providers complete consent and discovery before asset authorization', async t => {
  const { service, start } = harness(t);
  for (const provider of googleOAuthProviders) {
    const { url, callback } = start(provider);
    assert.equal(url.searchParams.get('client_id'), config.applicationId);
    assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
    assert.equal(url.searchParams.get('scope'), connectionProviders[provider].scopes.join(' '));
    const result = await service.callback(owner, tenant, provider, callback.href);
    assert.ok(result.ok);
    const { connection } = result;
    assert.equal(connection.stage, 'select_assets');
    assert.equal(connection.mode, 'fixture');
    const asset = connection.assets.at(-1)!;
    assert.equal(service.authorizeAsset(owner, tenant, provider, asset.id, connection.revision), false);
    assert.equal(service.select(owner, tenant, provider, connection.revision, ['unowned']).ok, false);
    const selected = service.select(owner, tenant, provider, connection.revision, [asset.id]);
    assert.ok(selected.ok);
    assert.equal(selected.connection.stage, 'connected');
    assert.equal(service.authorizeAsset(owner, tenant, provider, asset.id, selected.connection.revision), true);
    assert.equal(service.authorizeAsset(foreign, tenant, provider, asset.id, selected.connection.revision), false);
    assert.equal(service.authorizeAsset(owner, tenant, provider, asset.id, connection.revision), false);
    assert.ok(!JSON.stringify(selected).includes('fixture-refresh'));
  }
  assert.equal(pageSpeedWebsiteFixture('https://other.example.org/'), null);
  assert.equal(pageSpeedWebsiteFixture('https://fixture.example.org/')?.enabled, false);
});

test('OAuth rejects foreign callers, provider and issuer mixup, duplicate fields, unsafe redirects and replay', async t => {
  const { service, start } = harness(t);
  const { callback } = start('googleAds');
  assert.equal(service.begin(staff, tenant, 'googleAds').ok, false);
  assert.equal((await service.callback(foreign, tenant, 'googleAds', callback.href)).ok, false);
  assert.equal((await service.callback(owner, tenant, 'analytics', callback.href)).ok, false);
  for (const invalid of [callback.href + '&state=duplicate', callback.href + '#fragment',
    callback.href.replace('app.example.test', 'outside.example.test'),
    callback.href.replace('accounts.example.test', 'wrong.example.test')]) {
    assert.equal((await service.callback(owner, tenant, 'googleAds', invalid)).ok, false);
  }
  const outcomes = await Promise.all([service.callback(owner, tenant, 'googleAds', callback.href),
    service.callback(owner, tenant, 'googleAds', callback.href)]);
  assert.deepEqual(outcomes.map(result => result.ok), [true, false]);
});

test('expired state and excess scopes or platform billing fail closed', async t => {
  const { service, adapters, start } = harness(t);
  const expired = start('analytics').callback;
  const clock = Date.now;
  Date.now = () => clock() + 301000;
  try { assert.equal((await service.callback(owner, tenant, 'analytics', expired.href)).ok, false); }
  finally { Date.now = clock; }
  for (const changes of [{ billing: 'platform' }, { scopes: ['unrequested'] }]) {
    const exchange = adapters.analytics.exchange;
    adapters.analytics.exchange = async (...args) => ({ ...await exchange(...args), ...changes });
    const { callback } = start('analytics');
    assert.equal((await service.callback(owner, tenant, 'analytics', callback.href)).ok, false);
    assert.equal(service.status(owner, tenant, 'analytics')?.stage, 'reauthorize');
    adapters.analytics.exchange = exchange;
  }
  assert.equal(billingAllowed('customer_verified'), true);
  for (const value of [null, 'unverified', 'platform', 'customer']) assert.equal(billingAllowed(value), false);
});

test('SQLite restart preserves isolated encrypted records, selection stays revision-bound and refresh rotates credentials', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'track-b-connections-'));
  const filename = join(dir, 'fixture.sqlite');
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const { service, adapters, start } = harness(t, filename);
  const { callback } = start('analytics');
  const result = await service.callback(owner, tenant, 'analytics', callback.href);
  assert.ok(result.ok);
  const selected = service.select(owner, tenant, 'analytics', result.connection.revision, ['properties/1234']);
  assert.ok(selected.ok);
  assert.equal(statSync(filename).mode & 0o777, 0o600);
  assert.ok(!readFileSync(filename).includes(Buffer.from('fixture-refresh-analytics')));
  const reloaded = new LocalConnectionStore(filename);
  t.after(() => reloaded.close());
  const after = new FixtureProviderConnections(reloaded, Buffer.alloc(32, 11), config, adapters);
  assert.equal(after.status(foreign, other, 'analytics'), null);
  assert.equal(after.authorizeAsset(owner, tenant, 'analytics', 'properties/1234', selected.connection.revision), true);
  const rotated = await after.refresh(owner, tenant, 'analytics', selected.connection.revision);
  assert.ok(rotated.ok);
  assert.equal(after.authorizeAsset(owner, tenant, 'analytics', 'properties/1234', selected.connection.revision), false);
  assert.equal(after.authorizeAsset(owner, tenant, 'analytics', 'properties/1234', rotated.connection.revision), true);
  const revoked = await after.disconnect(owner, tenant, 'analytics', rotated.connection.revision);
  assert.ok(revoked.ok);
  assert.equal(revoked.connection.remoteRevocation, 'confirmed');
  assert.deepEqual(revoked.connection.selected, []);
  assert.equal(after.authorizeAsset(owner, tenant, 'analytics', 'properties/1234', rotated.connection.revision), false);
});

test('disconnect during refresh prevents late persistence and reports unconfirmed remote revocation', async t => {
  const { service, adapters, start } = harness(t);
  const { callback } = start('analytics');
  assert.ok((await service.callback(owner, tenant, 'analytics', callback.href)).ok);
  let release!: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; });
  const refresh = adapters.analytics.refresh;
  adapters.analytics.refresh = async (...args) => { await wait; return refresh(...args); };
  adapters.analytics.revoke = async () => { throw new Error('Secret provider error'); };
  const run = service.refresh(owner, tenant, 'analytics', service.status(owner, tenant, 'analytics')!.revision);
  const revoked = await service.disconnect(owner, tenant, 'analytics', service.status(owner, tenant, 'analytics')!.revision);
  release();
  assert.ok(revoked.ok);
  assert.equal(revoked.connection.remoteRevocation, 'unconfirmed');
  assert.equal((await run).ok, false);
  assert.equal(service.status(owner, tenant, 'analytics')?.stage, 'disconnected');
  assert.ok(!JSON.stringify(revoked).includes('Secret provider error'));
});

test('support grants require owner authorization and exact assigned staff, expire and revoke', t => {
  const { store } = harness(t);
  const support = new FixtureSupportGrants(store);
  const ticket = support.request(owner, tenant, 'setup')!;
  assert.equal(support.read(staff, tenant, ticket.id), null);
  assert.equal(support.authorize(foreign, tenant, ticket.id, ticket.revision, staff, 10000), null);
  assert.equal(support.authorize(owner, tenant, ticket.id, ticket.revision, foreign, 10000), null);
  const grant = support.authorize(owner, tenant, ticket.id, ticket.revision, staff, 10000)!;
  assert.equal(support.read(staff, other, ticket.id), null);
  assert.equal(support.read({ ...staff, userId: other }, tenant, ticket.id), null);
  assert.equal(support.read(staff, tenant, ticket.id)?.area, 'setup');
  const clock = Date.now;
  Date.now = () => clock() + 10001;
  try { assert.equal(support.read(staff, tenant, ticket.id), null); } finally { Date.now = clock; }
  assert.equal(support.end(owner, tenant, ticket.id, ticket.revision), null);
  assert.equal(support.end(owner, tenant, ticket.id, grant.revision)?.audit.length, 3);
  assert.equal(support.read(staff, tenant, ticket.id), null);
});

test('expired access denies selected assets, refresh may retain the prior credential, and failed refresh requires reauthorization', async t => {
  const { service, adapters, start } = harness(t);
  const { callback } = start('searchConsole');
  const exchanged = await service.callback(owner, tenant, 'searchConsole', callback.href);
  assert.ok(exchanged.ok);
  const asset = exchanged.connection.assets[0].id;
  const selected = service.select(owner, tenant, 'searchConsole', exchanged.connection.revision, [asset]);
  assert.ok(selected.ok);
  const clock = Date.now;
  Date.now = () => clock() + 61000;
  try {
    assert.equal(service.status(owner, tenant, 'searchConsole')?.stage, 'expired');
    assert.equal(service.authorizeAsset(owner, tenant, 'searchConsole', asset, selected.connection.revision), false);
    const refresh = adapters.searchConsole.refresh;
    adapters.searchConsole.refresh = async (...args) => {
      const { refreshToken: unused, ...response } = await refresh(...args);
      return response;
    };
    const rotated = await service.refresh(owner, tenant, 'searchConsole', selected.connection.revision);
    assert.ok(rotated.ok);
    assert.equal(service.authorizeAsset(owner, tenant, 'searchConsole', asset, rotated.connection.revision), true);
    adapters.searchConsole.refresh = async () => { throw new Error('Synthetic expired provider grant'); };
    assert.equal((await service.refresh(owner, tenant, 'searchConsole', rotated.connection.revision)).ok, false);
    assert.equal(service.status(owner, tenant, 'searchConsole')?.stage, 'reauthorize');
    const reconnect = start('searchConsole');
    const result = await service.callback(owner, tenant, 'searchConsole', reconnect.callback.href);
    assert.ok(result.ok);
    assert.equal(result.connection.stage, 'select_assets');
    assert.deepEqual(result.connection.selected, []);
  } finally { Date.now = clock; }
});

test('wrong encryption key and competing refresh workers cannot disclose or overwrite credentials', async t => {
  const { store, service, adapters, start } = harness(t);
  const { callback } = start('googleAds');
  const connected = await service.callback(owner, tenant, 'googleAds', callback.href);
  assert.ok(connected.ok);
  const prior = connected.connection.revision;
  let refreshCalls = 0;
  const baseRefresh = adapters.googleAds.refresh;
  adapters.googleAds.refresh = async (...args) => { refreshCalls++; return baseRefresh(...args); };
  const peer = new FixtureProviderConnections(store, Buffer.alloc(32, 11), config, adapters);
  const results = await Promise.all([
    service.refresh(owner, tenant, 'googleAds', prior),
    peer.refresh(owner, tenant, 'googleAds', prior),
  ]);
  assert.deepEqual(results.map(result => result.ok), [true, false]);
  assert.equal(refreshCalls, 1);
  const wrongKey = new FixtureProviderConnections(store, Buffer.alloc(32, 12), config, adapters);
  const revision = service.status(owner, tenant, 'googleAds')!.revision;
  assert.equal((await wrongKey.refresh(owner, tenant, 'googleAds', revision)).ok, false);
  assert.equal(refreshCalls, 1);
  assert.equal(service.status(owner, tenant, 'googleAds')?.stage, 'reauthorize');
  assert.ok(!JSON.stringify(service.status(owner, tenant, 'googleAds')).includes('fixture-refresh'));
});

test('pending OAuth attempts cannot be redeemed under changed client or redirect configuration', async t => {
  const { store, service, adapters, start } = harness(t);
  const { callback } = start('analytics');
  const revisedClient = new FixtureProviderConnections(store, Buffer.alloc(32, 11),
    { ...config, applicationId: 'other-approved-fixture-client' }, adapters);
  assert.deepEqual(await revisedClient.callback(owner, tenant, 'analytics', callback.href), { ok: false, reason: 'denied' });
  const revisedCallback = 'https://other.example.test/oauth/callback';
  const redirected = new FixtureProviderConnections(store, Buffer.alloc(32, 11),
    { ...config, callbackUrl: revisedCallback }, adapters);
  assert.deepEqual(await redirected.callback(owner, tenant, 'analytics', revisedCallback + callback.search),
    { ok: false, reason: 'denied' });
  assert.equal((await service.callback(owner, tenant, 'analytics', callback.href)).ok, true);
});

test('fixture vault rejects insecure existing files and symlinks instead of opening them', t => {
  const dir = mkdtempSync(join(tmpdir(), 'track-b-vault-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const wide = join(dir, 'wide.sqlite');
  writeFileSync(wide, 'fixture sentinel');
  chmodSync(wide, 0o640);
  assert.throws(() => new LocalConnectionStore(wide), /private, owner-controlled/);
  const link = join(dir, 'link.sqlite');
  symlinkSync(wide, link);
  assert.throws(() => new LocalConnectionStore(link), { code: 'ELOOP' });
  assert.equal(readFileSync(wide, 'utf8'), 'fixture sentinel');
});
