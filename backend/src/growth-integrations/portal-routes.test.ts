import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import Fastify from 'fastify';
import { createAuthenticate } from '../auth/authenticate.js';
import { registerIntegrationPortalRoutes } from './portal-routes.js';
import { createPortalPreview, portalFixtureOwners, portalFixtureStaff } from './portal-preview.js';

const [owner, other] = portalFixtureOwners;
const outsider = '10000000-0000-4000-8000-000000000009';
const path = (user = owner as string) => '/api/workspaces/' + user + '/integrations';

async function harness(t: TestContext, enable = false) {
  const app = Fastify();
  t.after(() => app.close());
  await registerIntegrationPortalRoutes(app, createAuthenticate(async token => {
    const id = { owner, other, outsider, admin: outsider, staff: portalFixtureStaff.userId }[token];
    return { data: { user: id ? { id, app_metadata: (token === 'admin' || token === 'staff') ? { role: 'admin' } : {} } : null }, error: null };
  }), enable ? createPortalPreview() : undefined);
  const get = (url: string, actor?: string) => app.inject({ url, headers: actor ? { authorization: 'Bearer ' + actor } : {} });
  const action = (payload: object, actor = 'owner', url = path()) =>
    app.inject({ url: url + '/preview', method: 'POST', headers: { authorization: 'Bearer ' + actor }, payload });
  return { get, action };
}

test('portal exposes six disabled cards by default and requires workspace and admin authorization', async t => {
  const { get, action } = await harness(t);
  assert.equal((await get(path())).statusCode, 401);
  assert.equal((await get(path(other), 'owner')).statusCode, 403);
  assert.equal((await get(path(owner), 'admin')).statusCode, 403);
  assert.equal((await get('/api/admin/integrations', 'owner')).statusCode, 403);
  const approved = await get('/api/admin/integrations', 'admin');
  assert.equal(approved.statusCode, 200);
  assert.equal(approved.json().preview, null);
  const response = await get(path(), 'owner');
  assert.equal(response.headers['cache-control'], 'no-store');
  const data = response.json();
  assert.equal(data.preview, null);
  assert.equal(data.integrations.length, 6);
  assert.ok(data.integrations.every((integration: { featureEnabled: boolean }) => integration.featureEnabled === false));
  assert.deepEqual(data.billing.map((item: { usage: unknown }) => item.usage), Array(7).fill(null));
  assert.equal((await action({ action: 'connect', provider: 'analytics', revision: 0 })).statusCode, 404);
});

test('preview actions protect same-ID assets across workspaces and revisions through the OAuth lifecycle', async t => {
  const { action, get } = await harness(t, true);
  assert.equal((await action({ action: 'connect', provider: 'analytics', revision: 0 }, 'outsider', path(outsider))).statusCode, 403);
  assert.equal((await action({ action: 'connect', provider: 'analytics', revision: 0 }, 'other')).statusCode, 403);
  assert.equal((await action({ action: 'connect', provider: 'pageSpeed', revision: 0 })).statusCode, 409);
  assert.equal((await action({ action: 'connect', provider: 'analytics', revision: 0, owner: other })).statusCode, 400);
  const perform = async (actionName: string, revision: number, actor = 'owner', assets?: string[]) => {
    const response = await action({ action: actionName, provider: 'analytics', revision, assets }, actor, path(actor === 'owner' ? owner : other));
    assert.equal(response.statusCode, 200, response.body);
    assert.ok(!/fixture-(?:access|refresh)|authorizationUrl|code_challenge|verifier/.test(response.body));
    return response.json().preview.providers.find((item: { provider: string }) => item.provider === 'analytics');
  };
  async function connect(actor: string) {
    const start = await perform('connect', 0, actor);
    assert.equal(start.connection.stage, 'sign_in');
    const accepted = await perform('approve', start.connection.revision, actor);
    assert.equal(accepted.connection.stage, 'select_assets');
    assert.equal((await action({ action: 'select', provider: 'analytics', revision: accepted.connection.revision, assets: ['foreign'] },
      actor, path(actor === 'owner' ? owner : other))).statusCode, 409);
    return perform('select', accepted.connection.revision, actor, ['accounts/11', 'properties/1234']);
  }
  const first = await connect('owner');
  const second = await connect('other');
  assert.equal(first.connection.stage, 'connected');
  assert.deepEqual(first.connection.selected, second.connection.selected);
  const expired = await perform('expire', first.connection.revision);
  assert.equal(expired.connection.stage, 'expired');
  const refreshed = await perform('refresh', expired.connection.revision);
  assert.equal(refreshed.connection.stage, 'connected');
  assert.equal((await action({ action: 'select', provider: 'analytics', revision: first.connection.revision, assets: ['properties/1234'] })).statusCode, 409);
  const revoked = await perform('disconnect', refreshed.connection.revision);
  assert.equal(revoked.connection.remoteRevocation, 'confirmed');
  const retained = (await get(path(other), 'other')).json().preview.providers.find((item: { provider: string }) => item.provider === 'analytics');
  assert.equal(retained.connection.stage, 'connected');
  assert.equal(retained.connection.revision, second.connection.revision);
});

test('preview separates denied permissions, failed callback, outage and customer support consent', async t => {
  const { action, get } = await harness(t, true);
  let revision = 0;
  for (const [name, outcome] of [['deny', 'permission_denied'], ['callback_failure', 'callback_failed'], ['unavailable', 'provider_unavailable']]) {
    const initial = await action({ action: 'connect', provider: 'business', revision });
    assert.equal(initial.statusCode, 200);
    const started = initial.json().preview.providers.at(-1).connection;
    const response = await action({ action: name, provider: 'business', revision: started.revision });
    assert.equal(response.statusCode, 200);
    const entry = response.json().preview.providers.at(-1);
    assert.equal(entry.outcome, outcome);
    revision = entry.connection.revision;
  }
  const ticket = (await action({ action: 'request_support' })).json().preview.support;
  assert.equal(ticket.stage, 'requested');
  assert.equal((await action({ action: 'complete_support', revision: ticket.revision })).statusCode, 409);
  const approved = (await action({ action: 'authorize_support', revision: ticket.revision })).json().preview.support;
  assert.equal(approved.stage, 'authorized');
  assert.ok(approved.expiresAt > Date.now());
  const unassigned = (await get('/api/admin/integrations', 'admin')).json();
  assert.equal(unassigned.preview, null);
  assert.deepEqual(unassigned.authorizedPreviewSupport, []);
  const staff = (await get('/api/admin/integrations', 'staff')).json();
  assert.equal(staff.authorizedPreviewSupport.length, 1);
  assert.deepEqual(Object.keys(staff.authorizedPreviewSupport[0]).sort(), ['area', 'expiresAt', 'id']);
  assert.ok(!JSON.stringify(staff.authorizedPreviewSupport).includes(owner));
  assert.equal((await get(path(other), 'other')).json().preview.support, null);
  const complete = (await action({ action: 'complete_support', revision: approved.revision })).json().preview.support;
  assert.deepEqual(complete.audit.map((entry: { state: string }) => entry.state), ['requested', 'authorized', 'completed']);
  assert.equal(complete.expiresAt, null);
  assert.deepEqual((await get('/api/admin/integrations', 'staff')).json().authorizedPreviewSupport, []);
});

test('preview websites must be authorized and stale website selections cannot overwrite the current revision', async t => {
  const { get, action } = await harness(t, true);
  assert.equal((await action({ action: 'select_website', revision: 0, assets: ['outside'] })).statusCode, 409);
  const selected = await action({ action: 'select_website', revision: 0, assets: ['website'] });
  assert.equal(selected.statusCode, 200);
  assert.equal(selected.json().preview.website.selected, true);
  assert.equal((await get(path(other), 'other')).json().preview.website.selected, false);
  assert.equal((await action({ action: 'select_website', revision: 0, assets: [] })).statusCode, 409);
});
