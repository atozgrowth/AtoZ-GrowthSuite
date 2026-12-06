import assert from 'node:assert/strict';
import test from 'node:test';
import Fastify from 'fastify';
import { describeTool, toolNames, type ToolName } from './catalog.js';
import { createDemoIntegrations, fixtureOwner } from './fixtures.js';
import { FixtureGrantStore, disconnectGrant, authorizeGrant, rotateGrant, type GrantStore, type IntegrationGrant } from './grants.js';
import { executionSchema, privateFixtureIdentity, registerPrivateFixtureTools, type VerifiedMcpIdentity } from './private-tools.js';
import { integrationPortalCatalog } from './portal.js';
import { handlePrivateSdkFixture } from './private-sdk.js';
import { FixtureIntegrations, type Report } from './service.js';

const owner = { userId: fixtureOwner.id, role: 'owner' } as const;
const foreign = { userId: '3e7894b2-ff19-4ddb-a2ce-bc017625a46f', role: 'owner' } as const;
const expected = { issuer: 'https://auth.example.test/auth/v1', resource: 'https://mcp.example.test/mcp' };
const identities = (): VerifiedMcpIdentity => ({
  ...expected, actor: owner, clientId: 'fixture-client', scopes: ['openid'], expiresAt: Date.now() + 60000,
});
const assets = {
  website: 'website', googleAccount: 'google', searchSite: 'search',
  analyticsAccount: 'analytics', analyticsProperty: 'ga4', businessAccount: 'business',
  businessLocation: 'location-one', adsCustomer: 'ads',
};

function grants(): IntegrationGrant[] {
  const bindings = new Map<string, IntegrationGrant>();
  for (const name of toolNames) {
    const tool = describeTool(name);
    const assetId = assets[tool.assetKind];
    const key = tool.module + '/' + assetId;
    const prior = bindings.get(key);
    bindings.set(key, {
      workspaceId: owner.userId, ownerId: owner.userId, assetId, assetKind: tool.assetKind,
      module: tool.module, providerAccountId: 'fixture-provider', ownershipVerified: true,
      credentialRef: 'fixture-ref-1', permissions: [...(prior?.permissions ?? []), name], state: 'active',
      expiresAt: Date.now() + 60000, revision: 1,
    });
  }
  return [...bindings.values()];
}

type Options = Parameters<typeof registerPrivateFixtureTools>[0];
function harness(overrides: Partial<Omit<Options, 'register'>> = {}) {
  const tools = new Map<ToolName, { schema: Parameters<Options['register']>[1]; call: Parameters<Options['register']>[2] }>();
  const events: unknown[] = [];
  registerPrivateFixtureTools({
    register: (name, schema, call) => {
      assert.ok(!tools.has(name), 'tool registration must be unique');
      tools.set(name, { schema, call });
    },
    identity: identities(), fixtureToolsEnabled: () => true, toolEnabled: () => true,
    service: createDemoIntegrations(event => events.push(event)), grants: new FixtureGrantStore(grants()),
    ...overrides,
  });
  return { tools, events };
}

test('private request identity requires verified token, exact issuer and audience, owner, scope and expiry', async () => {
  const verify = async (token: string) => token === 'fixture-token' ? identities() : null;
  assert.equal((await privateFixtureIdentity('Bearer fixture-token', expected, verify))?.actor.userId, owner.userId);
  for (const header of [undefined, 'Basic fixture-token', 'Bearer unknown', 'Bearer token forged']) {
    assert.equal(await privateFixtureIdentity(header, expected, verify), null);
  }
  for (const claims of [{ issuer: 'https://foreign.example.test' }, { resource: expected.resource + '/' },
    { scopes: [] }, { expiresAt: Date.now() - 1 }, { actor: { ...owner, role: 'admin' as const } }, { clientId: '' }]) {
    assert.equal(await privateFixtureIdentity('Bearer fixture-token', expected, async () => ({ ...identities(), ...claims })), null);
  }
  assert.equal(await privateFixtureIdentity('Bearer fixture-token', expected, async () => { throw new Error('fixture diagnostic'); }), null);
});

test('private registry discovers all 19 tools and verifies structured success and failure schemas', async t => {
  const accepted = await privateFixtureIdentity('Bearer fixture-token', expected, async () => identities());
  assert.ok(accepted);
  const { tools, events } = harness({ identity: accepted });
  assert.deepEqual([...tools.keys()], toolNames);
  const validator = Fastify({ ajv: { customOptions: { coerceTypes: false, removeAdditional: false } } });
  t.after(() => validator.close());
  const inputSchema = tools.get('seo.audit')!.schema.inputSchema;
  validator.post('/input', { schema: { body: inputSchema } }, () => ({ okay: true }));
  validator.post('/output', { schema: { body: executionSchema } }, () => ({ okay: true }));
  await validator.ready();
  for (const [name, { schema }] of tools) {
    const definition = describeTool(name);
    assert.deepEqual(schema.annotations, { readOnlyHint: true, destructiveHint: false, openWorldHint: false });
    assert.equal(definition.enabled, false);
    assert.equal(definition.requiresApproval, false);
    const input = { assetId: assets[definition.assetKind] };
    assert.equal((await validator.inject({ method: 'POST', url: '/input', payload: input })).statusCode, 200);
    // A separate backend slot per case keeps the fixture rate counter from aliasing tests.
    const { tools: isolated, events: audit } = harness({ identity: accepted });
    const result = await isolated.get(name)!.call(input);
    assert.equal(result.structuredContent?.receipt.status, 'completed', name);
    assert.equal(result.structuredContent?.receipt.mode, 'fixture');
    assert.equal((await validator.inject({ method: 'POST', url: '/output', payload: result.structuredContent })).statusCode, 200, name);
    assert.equal(audit.length, 1);
    assert.ok(!JSON.stringify(audit).includes('fixture-ref-1'));
    assert.ok(!JSON.stringify(audit).includes('"rows"'));
  }
  const input = { assetId: 'website', userId: foreign.userId };
  assert.equal((await validator.inject({ method: 'POST', url: '/input', payload: input })).statusCode, 400);
  const result = await tools.get('seo.audit')!.call(input);
  assert.equal(result.isError, true);
  assert.equal(result.structuredContent?.receipt.status, 'invalid_input');
  assert.equal((await validator.inject({ method: 'POST', url: '/output', payload: result.structuredContent })).statusCode, 200);
  assert.equal(events.length, 1);
});

test('private registration and stale call handles honor feature flags and expired or non-owner identities', async () => {
  assert.equal(harness({ fixtureToolsEnabled: () => false }).tools.size, 0);
  assert.equal(harness({ identity: { ...identities(), expiresAt: 0 } }).tools.size, 0);
  assert.equal(harness({ identity: { ...identities(), actor: { ...owner, role: 'admin' } } }).tools.size, 0);
  let enabled = true;
  const { tools, events } = harness({ toolEnabled: name => enabled && name === 'seo.audit' });
  assert.deepEqual([...tools.keys()], ['seo.audit']);
  enabled = false;
  assert.equal((await tools.get('seo.audit')!.call({ assetId: 'website' })).isError, true);
  assert.equal(events.length, 0);
});

test('grant lookup rejects stale grants, unverified ownership, wrong provider capability and cross-tenant access', async () => {
  const baseline = grants().find(grant => grant.assetId === 'website')!;
  const store = new FixtureGrantStore([baseline]);
  assert.ok(await authorizeGrant(store, owner, owner.userId, 'seo.audit', 'website'));
  assert.equal(await authorizeGrant(store, foreign, owner.userId, 'seo.audit', 'website'), null);
  assert.equal(await authorizeGrant(store, { ...owner, role: 'admin' }, owner.userId, 'seo.audit', 'website'), null);
  for (const overrides of [{ expiresAt: 0 }, { ownershipVerified: false }, { permissions: [] }, { assetKind: 'adsCustomer' as const }]) {
    const result = await harness({ grants: new FixtureGrantStore([{ ...baseline, ...overrides }]) })
      .tools.get('seo.audit')!.call({ assetId: 'website' });
    assert.equal(result.structuredContent?.receipt.status, 'denied');
    assert.equal(result.structuredContent?.receipt.attempts, 0);
  }
});

test('revision-checked disconnect rejects stale or foreign actors and withholds in-flight output', async () => {
  const store = new FixtureGrantStore(grants());
  let started!: () => void;
  let release!: (value: Report) => void;
  const entered = new Promise<void>(resolve => { started = resolve; });
  const waiting = new Promise<Report>(resolve => { release = resolve; });
  const service = new FixtureIntegrations([{ userId: owner.userId, assets: [
    { id: 'website', kind: 'website', permissions: ['seo.audit'] },
  ] }], () => {}, () => { started(); return waiting; });
  const { tools } = harness({ grants: store, service });
  const call = () => tools.get('seo.audit')!.call({ assetId: 'website' });
  const first = call();
  await entered;
  assert.equal((await call()).structuredContent?.receipt.status, 'rate_limited');
  assert.equal(await disconnectGrant(store, foreign, owner.userId, 'M02', 'website', 1), false);
  assert.equal(await disconnectGrant(store, owner, owner.userId, 'M02', 'website', 0), false);
  assert.deepEqual(await Promise.all([
    disconnectGrant(store, owner, owner.userId, 'M02', 'website', 1),
    disconnectGrant(store, owner, owner.userId, 'M02', 'website', 1),
  ]), [true, false]);
  release({ columns: ['sample'], rows: [[1]], recommendations: [] });
  const result = await first;
  assert.equal(result.structuredContent?.receipt.status, 'denied');
  assert.equal(result.structuredContent?.report, undefined);
  const record = await store.load(owner.userId, 'M02', 'website');
  assert.deepEqual([record?.revision, record?.credentialRef, record?.permissions], [2, null, []]);
});

test('grant revision and permission changes in flight withhold results and datastore errors are sanitized', async () => {
  const original = grants().find(grant => grant.assetId === 'website')!;
  for (const replacement of [{ ...original, revision: 2 }, { ...original, permissions: [] }]) {
    let reads = 0;
    const store: GrantStore = { load: async () => ++reads === 1 ? original : replacement, revoke: async () => false };
    const result = await harness({ grants: store }).tools.get('seo.audit')!.call({ assetId: 'website' });
    assert.equal(result.structuredContent?.receipt.status, 'denied');
    assert.equal(result.structuredContent?.report, undefined);
  }
  const store: GrantStore = { load: async () => { throw new Error('sensitive-db-diagnostic'); }, revoke: async () => false };
  const failure = await harness({ grants: store }).tools.get('seo.audit')!.call({ assetId: 'website' });
  assert.equal(failure.structuredContent?.receipt.status, 'unavailable');
  assert.ok(!JSON.stringify(failure).includes('sensitive-db-diagnostic'));
});

test('private deadlines cancel the provider and expose a bounded receipt', async () => {
  let cancelled = false;
  const service = new FixtureIntegrations([{ userId: owner.userId, assets: [
    { id: 'website', kind: 'website', permissions: ['seo.audit'] },
  ] }], () => {}, (_tool, _asset, signal) => new Promise(resolve => {
    signal.addEventListener('abort', () => { cancelled = true; resolve(undefined); }, { once: true });
  }), 25);
  const result = await harness({ service }).tools.get('seo.audit')!.call({ assetId: 'website' });
  assert.equal(result.structuredContent?.receipt.status, 'timed_out');
  assert.equal(cancelled, true);
  assert.equal(result.structuredContent?.report, undefined);
});

test('portal metadata covers the same five modules and never projects fixture data as connected', () => {
  const catalog = integrationPortalCatalog();
  assert.equal(catalog.length, 5);
  assert.deepEqual(catalog.flatMap(item => item.capabilities.map(capability => capability.id)).sort(), [...toolNames].sort());
  for (const item of catalog) {
    assert.equal(item.connection, 'disconnected');
    assert.equal(item.availability, 'coming_soon');
    assert.equal(item.featureEnabled, false);
    assert.deepEqual(item.operations, { connect: false, disconnect: false, revoke: false });
    assert.equal(item.audit, null);
    assert.equal(item.usage, null);
    assert.equal(item.lastVerifiedActivity, null);
  }
  assert.equal(catalog.find(item => item.id === 'M03')?.externalApproval, 'required');
});

test('fixture credential rotation narrows permissions atomically and rejects stale revisions or privilege expansion', async () => {
  const baseline = grants().find(grant => grant.assetId === 'website')!;
  const store = new FixtureGrantStore([baseline]);
  const replacement = { expiresAt: Date.now() + 10000, credentialRef: 'fixture-ref-next', permissions: ['seo.audit'] } as const;
  assert.equal(await rotateGrant(store, foreign, baseline, replacement), false);
  assert.equal(await rotateGrant(store, owner, baseline, { ...replacement, permissions: ['business.reviews'] }), false);
  assert.deepEqual(await Promise.all([
    rotateGrant(store, owner, baseline, replacement),
    rotateGrant(store, owner, baseline, replacement),
  ]), [true, false]);
  assert.equal(await authorizeGrant(store, owner, owner.userId, 'seo.pageSpeed', 'website'), null);
  const active = await authorizeGrant(store, owner, owner.userId, 'seo.audit', 'website');
  assert.equal(active?.revision, 2);
  assert.equal(active?.credentialRef, 'fixture-ref-next');
});

test('identical asset IDs remain isolated across two authorized owners before and after revocation', async () => {
  const binding = grants().find(grant => grant.assetId === 'website')!;
  const samples = [
    { actor: owner, value: 'fixture-first-owner', credentialRef: 'fixture-ref-first' },
    { actor: foreign, value: 'fixture-second-owner', credentialRef: 'fixture-ref-second' },
  ];
  const store = new FixtureGrantStore(samples.map(({ actor, credentialRef }) => ({
    ...binding, workspaceId: actor.userId, ownerId: actor.userId,
    providerAccountId: 'fixture-provider-' + actor.userId, credentialRef,
  })));
  const events: unknown[] = [];
  const service = new FixtureIntegrations(samples.map(({ actor, value }) => ({
    userId: actor.userId, assets: [{ id: binding.assetId, kind: 'website', permissions: ['seo.audit'],
      reports: { 'seo.audit': { columns: ['sample'], rows: [[value]], recommendations: [] } } }],
  })), event => events.push(event));
  const [callOwner, callForeign] = samples.map(({ actor }) => {
    const { tools } = harness({ grants: store, service, identity: { ...identities(), actor } });
    return () => tools.get('seo.audit')!.call({ assetId: binding.assetId });
  });

  const [first, second] = await Promise.all([callOwner(), callForeign()]);
  assert.deepEqual(first.structuredContent?.report?.rows, [[samples[0].value]]);
  assert.deepEqual(second.structuredContent?.report?.rows, [[samples[1].value]]);

  assert.equal(await disconnectGrant(store, owner, owner.userId, binding.module, binding.assetId, binding.revision), true);
  const [revoked, unaffected] = await Promise.all([callOwner(), callForeign()]);
  assert.equal(revoked.structuredContent?.receipt.status, 'denied');
  assert.equal(revoked.structuredContent?.report, undefined);
  assert.deepEqual(unaffected.structuredContent?.report?.rows, [[samples[1].value]]);
  assert.equal(events.length, 4);
  assert.deepEqual(new Set(events.map(event => (event as { workspaceId: string }).workspaceId)),
    new Set([owner.userId, foreign.userId]));
  const audit = JSON.stringify(events);
  for (const { value, credentialRef } of samples) {
    assert.ok(!audit.includes(value));
    assert.ok(!audit.includes(credentialRef));
  }
});

test('official MCP SDK negotiates and executes all 19 tools over isolated Streamable HTTP objects', async () => {
  const store = new FixtureGrantStore(grants());
  const events: unknown[] = [];
  const service = createDemoIntegrations(event => events.push(event));
  const verify = async (token: string) => {
    if (token === 'fixture-owner') return identities();
    if (token === 'fixture-foreign') return { ...identities(), actor: foreign };
    if (token === 'fixture-other-audience') return { ...identities(), resource: expected.resource + '/other' };
    return null;
  };
  const request = (method: string, params?: object, token = 'fixture-owner',
    current = service, origin?: string) => handlePrivateSdkFixture(new Request(expected.resource, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json', Accept: 'application/json, text/event-stream',
      'MCP-Protocol-Version': '2025-11-25', Authorization: 'Bearer ' + token,
      ...(origin ? { Origin: origin } : {}),
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, ...(params ? { params } : {}) }),
  }), { ...expected, verify, grants: store, service: current, toolEnabled: () => true, fixtureToolsEnabled: () => true });

  const init = await request('initialize', { protocolVersion: '2025-11-25', capabilities: {},
    clientInfo: { name: 'fixture-test', version: '1' } });
  assert.equal(init.status, 200);
  assert.equal((await init.json()).result.protocolVersion, '2025-11-25');
  const discovered = await (await request('tools/list')).json();
  assert.deepEqual(discovered.result.tools.map((tool: { name: string }) => tool.name), toolNames);
  for (const name of toolNames) {
    const definition = describeTool(name);
    const result = await (await request('tools/call', { name, arguments: { assetId: assets[definition.assetKind] } },
      'fixture-owner', createDemoIntegrations(event => events.push(event)))).json();
    assert.equal(result.result?.structuredContent?.receipt.status, 'completed', name + JSON.stringify(result));
    assert.equal(result.result.structuredContent.receipt.mode, 'fixture');
  }
  assert.equal(events.length, 19);
  assert.ok(!JSON.stringify(events).includes('fixture-ref'));
  assert.equal((await request('tools/list', {}, 'unknown')).status, 401);
  assert.equal((await request('tools/list', {}, 'fixture-other-audience')).status, 401);
  assert.equal((await request('tools/list', {}, 'fixture-owner', service, 'https://external.example.test')).status, 403);
  const params = { name: 'seo.audit', arguments: { assetId: 'website' } };
  const foreignResult = await (await request('tools/call', params, 'fixture-foreign')).json();
  assert.equal(foreignResult.result.isError, true);
  assert.equal(foreignResult.result.structuredContent.receipt.status, 'denied');
  const bad = await (await request('tools/call', { ...params, arguments: { assetId: 'website', foreign: true } })).json();
  assert.equal(bad.result?.isError ?? Boolean(bad.error), true);
  assert.equal(events.length, 20);
  assert.equal(await disconnectGrant(store, owner, owner.userId, 'M02', 'website', 1), true);
  const revoked = await (await request('tools/call', params)).json();
  assert.equal(revoked.result.structuredContent.receipt.status, 'denied');
});

test('concurrent stateless SDK requests with the same RPC and asset IDs do not share tenant responses', async () => {
  const binding = grants().find(grant => grant.assetId === 'website')!;
  const samples = [{ actor: owner, title: 'first fixture' }, { actor: foreign, title: 'second fixture' }];
  const store = new FixtureGrantStore(samples.map(({ actor }) => ({
    ...binding, workspaceId: actor.userId, ownerId: actor.userId,
  })));
  const service = new FixtureIntegrations(samples.map(({ actor, title }) => ({
    userId: actor.userId, assets: [{ kind: 'website', id: 'website', permissions: ['seo.audit'],
      reports: { 'seo.audit': { columns: ['title'], rows: [[title]], recommendations: [] } } }],
  })), () => {});
  const invoke = async (actor: typeof owner | typeof foreign, enabled = true) => {
    const response = await handlePrivateSdkFixture(new Request(expected.resource, {
      method: 'POST', headers: { Authorization: 'Bearer synthetic', 'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream', 'MCP-Protocol-Version': '2025-11-25' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 17, method: 'tools/call',
        params: { name: 'seo.audit', arguments: { assetId: 'website' } } }),
    }), { ...expected, verify: async () => ({ ...identities(), actor }), service,
      grants: store, toolEnabled: () => true, fixtureToolsEnabled: () => enabled });
    return response.json();
  };
  const [first, second] = await Promise.all(samples.map(({ actor }) => invoke(actor)));
  assert.deepEqual(first.result.structuredContent.report.rows, [['first fixture']]);
  assert.deepEqual(second.result.structuredContent.report.rows, [['second fixture']]);
  assert.equal(first.id, second.id);
  const disabled = await invoke(owner, false);
  assert.equal(disabled.result?.isError ?? Boolean(disabled.error), true);
});
