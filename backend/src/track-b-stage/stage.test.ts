import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { createClient } from '@supabase/supabase-js';
import pg from 'pg';
import { stageBackend, stageMcp } from './server.js';
import { portalOrigin, secondOwner } from './auth.js';
import { StageRepository, fixtureAssets } from './repository.js';
import { fixtureOwner } from '../growth-integrations/fixtures.js';
import { toolNames } from '../growth-integrations/catalog.js';

test('stage uses Supabase client contract and rejects foreign workspace, role escalation and stale sessions', async () => {
  const secrets = Array.from({ length: 3 }, () => randomBytes(32).toString('base64url'));
  const app = await stageBackend(secrets);
  const client = createClient(portalOrigin, 'synthetic-stage-public', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async (input, options) => {
      const request = new Request(input, options);
      const url = new URL(request.url);
      assert.equal(url.origin, portalOrigin);
      const response = await app.inject({ method: request.method as 'GET' | 'POST', url: url.pathname + url.search,
        headers: Object.fromEntries(request.headers), payload: request.body ? await request.text() : undefined });
      return new Response(response.statusCode === 204 ? null : response.rawPayload as BodyInit,
        { status: response.statusCode, headers: response.headers as Record<string, string> });
    } },
  });
  try {
    const wrong = await client.auth.signInWithPassword({ email: 'admin@stage.example.test', password: secrets[0] });
    assert.ok(wrong.error);
    const signed = await client.auth.signInWithPassword({ email: 'customer@stage.example.test', password: secrets[0] });
    assert.ifError(signed.error);
    const token = signed.data.session!.access_token;
    const headers = { authorization: 'Bearer ' + token };
    assert.equal((await client.auth.getUser(token)).data.user?.id, fixtureOwner.id);
    const own = '/api/workspaces/' + fixtureOwner.id + '/integrations';
    assert.equal((await app.inject({ url: own })).statusCode, 401);
    const catalog = await app.inject({ url: own, headers });
    assert.equal(catalog.statusCode, 200);
    assert.equal(catalog.json().preview.mode, 'fixture');
    const action = { action: 'connect', provider: 'analytics', revision: 0 };
    const post = (workspaceId: string, authorization?: string) => app.inject({ method: 'POST',
      url: '/api/workspaces/' + workspaceId + '/integrations/preview', payload: action,
      headers: authorization ? { authorization } : {} });
    assert.equal((await post(fixtureOwner.id)).statusCode, 401);
    assert.equal((await post(secondOwner, headers.authorization)).statusCode, 403);
    assert.equal((await post(fixtureOwner.id, headers.authorization)).statusCode, 200);
    assert.equal((await app.inject({ url: '/api/workspaces/' + secondOwner + '/integrations', headers })).statusCode, 403);
    assert.equal((await app.inject({ url: '/api/admin/integrations', headers })).statusCode, 403);
    assert.ifError((await client.auth.signOut({ scope: 'local' })).error);
    assert.equal((await app.inject({ url: own, headers })).statusCode, 401);
    const admin = await client.auth.signInWithPassword({ email: 'admin@stage.example.test', password: secrets[2] });
    assert.ifError(admin.error);
    const adminAuthorization = 'Bearer ' + admin.data.session!.access_token;
    const registry = await app.inject({ url: '/api/admin/integrations', headers: { authorization: adminAuthorization } });
    assert.equal(registry.statusCode, 200);
    assert.equal(registry.json().preview, null);
    assert.equal((await post(admin.data.user!.id, adminAuthorization)).statusCode, 403);
  } finally { await app.close(); }
});

test('restricted PostgreSQL adapter, encrypted rotation and all 19 staging MCP calls', {
  skip: !process.env.TRACK_B_TEST_SOCKET,
}, async () => {
  const host = process.env.TRACK_B_TEST_SOCKET!;
  assert.match(host, /^\/tmp\/track-b-stage-test\.[A-Za-z0-9]+$/);
  const pool = new pg.Pool({ host, user: 'track_b_runtime', database: 'atoz_track_b_mvp', max: 4 });
  const key = randomBytes(32);
  const repo = new StageRepository(pool, key);
  const secrets = [randomBytes(32).toString('base64url'), randomBytes(32).toString('base64url')];
  const app = stageMcp(repo, secrets);
  const call = (owner: number, method: string, params: unknown = {}) => app.inject({
    method: 'POST', url: '/mcp', headers: { host: '127.0.0.1:43126', authorization: 'Bearer ' + secrets[owner],
      accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-06-18' },
    payload: { jsonrpc: '2.0', id: 11, method, params },
  });
  try {
    await repo.verifyRole();
    await Promise.all([repo.seed(fixtureOwner.id), repo.seed(secondOwner)]);
    assert.equal((await pool.query('select owner_id from growth_integrations_private.connections')).rowCount, 0);
    await assert.rejects(pool.query("select * from growth_integrations_private.revocation_jobs"), /permission denied/);
    const before = (await repo.load(fixtureOwner.id, 'M03', 'business'))!;
    const second = (await repo.load(secondOwner, 'M03', 'business'))!;
    assert.notEqual(before.credentialRef, second.credentialRef);
    const contested = await Promise.all([repo.claimRefresh(before), repo.claimRefresh(before)]);
    const winner = contested.filter(value => value !== null);
    assert.equal(winner.length, 1);
    await assert.rejects(new StageRepository(pool, randomBytes(32)).completeRefresh(winner[0]));
    assert.equal(await new StageRepository(pool, key).completeRefresh(winner[0]), true);
    const rotated = (await repo.load(fixtureOwner.id, 'M03', 'business'))!;
    assert.equal(rotated.revision, before.revision + 1);
    assert.notEqual(rotated.credentialRef, before.credentialRef);
    assert.equal(await repo.revoke(before), false);
    assert.equal((await call(0, 'initialize', { protocolVersion: '2025-06-18', capabilities: {},
      clientInfo: { name: 'acceptance', version: '1' } })).statusCode, 200);
    const discovery = (await call(0, 'tools/list')).json();
    assert.deepEqual(discovery.result.tools.map((tool: { name: string }) => tool.name).sort(), [...toolNames].sort());
    const check = async (tool: typeof toolNames[number], index: number) => {
      const response = await call(index, 'tools/call', { name: tool, arguments: { assetId: fixtureAssets[tool] } });
      assert.equal(response.json().result.structuredContent.receipt.verified, true, tool);
      return response.json().result.structuredContent.receipt.id;
    };
    for (let index = 0; index < toolNames.length; index += 2) {
      const first = check(toolNames[index], 0);
      if (toolNames[index + 1]) {
        const ids = await Promise.all([first, check(toolNames[index + 1], 1)]);
        assert.notEqual(ids[0], ids[1]);
      } else await first;
    }
    const stale = (await repo.claimRefresh(rotated))!;
    assert.ok(stale);
    assert.equal(await repo.revoke(rotated), true);
    assert.equal(await repo.completeRefresh(stale), false);
    await repo.seed(fixtureOwner.id);
    assert.equal(await repo.load(fixtureOwner.id, 'M03', 'business'), null);
    assert.ok(await repo.load(secondOwner, 'M03', 'business'));
    const denied = await call(0, 'tools/call', { name: 'business.locations', arguments: { assetId: 'business' } });
    assert.equal(denied.json().result.structuredContent.receipt.status, 'denied');
  } finally { await app.close(); await pool.end(); key.fill(0); }
});
