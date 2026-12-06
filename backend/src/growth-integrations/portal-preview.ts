import { randomBytes } from 'node:crypto';
import { LocalConnectionStore } from './connection-store.js';
import { FixtureProviderConnections } from './provider-connections.js';
import { googleProviderFixture, pageSpeedWebsiteFixture } from './provider-fixtures.js';
import { googleOAuthProviders, type GoogleOAuthProvider } from './connection-providers.js';
import { FixtureSupportGrants } from './support-grants.js';

export const portalFixtureOwners = ['10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002'] as const;
export const portalFixtureStaff = { role: 'admin', userId: '10000000-0000-4000-8000-000000000003' } as const;
const config = { applicationId: 'fixture-app', callbackUrl: 'https://app.example.test/oauth/callback',
  authorizationUrl: 'https://accounts.example.test/authorize', issuer: 'https://accounts.example.test' };

export type PreviewAction = {
  provider?: GoogleOAuthProvider;
  action: 'connect' | 'approve' | 'deny' | 'callback_failure' | 'unavailable' | 'select' | 'expire' | 'refresh' | 'disconnect' |
    'select_website' | 'request_support' | 'authorize_support' | 'complete_support' | 'revoke_support';
  revision?: number;
  assets?: string[];
};

function ownerPreview(userId: string, store: LocalConnectionStore, staff: { role: 'admin'; userId: string }) {
  const owner = { role: 'owner', userId } as const;
  const pending = new Map<GoogleOAuthProvider, URL>();
  const outcomes = new Map<GoogleOAuthProvider, 'permission_denied' | 'callback_failed' | 'provider_unavailable'>();
  const adapters = {
    googleAds: googleProviderFixture('googleAds', () => challenge('googleAds')),
    analytics: googleProviderFixture('analytics', () => challenge('analytics')),
    searchConsole: googleProviderFixture('searchConsole', () => challenge('searchConsole')),
    business: googleProviderFixture('business', () => challenge('business')),
  };
  function challenge(provider: GoogleOAuthProvider) {
    return pending.get(provider)?.searchParams.get('code_challenge') ?? '';
  }
  const service = new FixtureProviderConnections(store, randomBytes(32), config, adapters);
  const support = new FixtureSupportGrants(store);
  let ticket: ReturnType<typeof support.request> = null;
  let busy = false;
  let websiteRevision = 0;
  let websiteSelected = false;
  const website = pageSpeedWebsiteFixture('https://fixture.example.org/')!;

  const snapshot = () => ({
    mode: 'fixture' as const,
    website: { assetId: website.assetId, origin: website.origin, revision: websiteRevision, selected: websiteSelected },
    providers: googleOAuthProviders.map(provider => ({ provider, connection: service.status(owner, userId, provider),
      outcome: outcomes.get(provider) ?? null })),
    support: ticket ? { stage: ticket.stage, area: ticket.area, revision: ticket.revision, expiresAt: ticket.expiresAt ?? null,
      audit: ticket.audit.map(({ at, state }) => ({ at, state })) } : null,
  });

  const execute = async ({ action, provider, revision, assets }: PreviewAction) => {
    if (action === 'select_website') {
      if (revision !== websiteRevision || !assets || assets.length > 1 ||
        (assets.length === 1 && assets[0] !== website.assetId)) return false;
      websiteRevision++;
      websiteSelected = assets.length === 1;
      return true;
    }
    if (action === 'request_support') {
      if (ticket && ['requested', 'authorized'].includes(ticket.stage)) return false;
      ticket = support.request(owner, userId, 'setup');
      return Boolean(ticket);
    }
    if (action === 'authorize_support' || action === 'complete_support' || action === 'revoke_support') {
      if (!ticket || revision !== ticket.revision) return false;
      if (action === 'complete_support' && !support.read(staff, userId, ticket.id)) return false;
      const next = action === 'authorize_support'
        ? support.authorize(owner, userId, ticket.id, revision, staff, 900000)
        : support.end(owner, userId, ticket.id, revision, action === 'complete_support');
      if (!next) return false;
      ticket = next;
      return true;
    }
    if (!provider || !googleOAuthProviders.includes(provider)) return false;
    const current = service.status(owner, userId, provider);
    if (action === 'connect') {
      if (revision !== (current?.revision ?? 0)) return false;
      const started = service.begin(owner, userId, provider);
      if (!started.ok) return false;
      pending.set(provider, new URL(started.authorizationUrl));
      outcomes.delete(provider);
      return true;
    }
    if (!current || revision !== current.revision) return false;
    if (action === 'select') return service.select(owner, userId, provider, revision, assets ?? []).ok;
    if (action === 'expire') return service.simulateAccessExpiry(owner, userId, provider, revision);
    if (action === 'refresh') {
      if (current.stage !== 'expired') return false;
      const result = await service.refresh(owner, userId, provider, revision);
      if (!result.ok) outcomes.set(provider, 'provider_unavailable');
      return true;
    }
    if (action === 'disconnect') {
      const disconnected = await service.disconnect(owner, userId, provider, revision);
      if (!disconnected.ok) return false;
      pending.delete(provider);
      outcomes.delete(provider);
      return true;
    }
    const auth = pending.get(provider);
    if (!auth || current.stage !== 'sign_in') return false;
    if (action === 'deny' || action === 'unavailable') {
      const result = await service.disconnect(owner, userId, provider, revision);
      if (!result.ok) return false;
      outcomes.set(provider, action === 'deny' ? 'permission_denied' : 'provider_unavailable');
    } else if (action === 'approve' || action === 'callback_failure') {
      const url = new URL(config.callbackUrl);
      url.search = new URLSearchParams({ state: auth.searchParams.get('state')!, iss: config.issuer,
        code: action === 'approve' ? 'fixture-code' : 'invalid-fixture-code' }).toString();
      const result = await service.callback(owner, userId, provider, url.href);
      if (!result.ok) outcomes.set(provider, 'callback_failed');
    } else return false;
    pending.delete(provider);
    return true;
  };
  return { snapshot, supportFor() {
    return ticket ? support.read(staff, userId, ticket.id) : null;
  }, async act(action: PreviewAction) {
    if (busy) return false;
    busy = true;
    try { return await execute(action); } finally { busy = false; }
  } };
}

/** Only trusted launchers provide a fixed synthetic identity allowlist. State is in memory. */
export function createPortalPreview(ownerIds: readonly string[] = portalFixtureOwners, staff = {
  role: portalFixtureStaff.role, userId: String(portalFixtureStaff.userId),
}) {
  const store = new LocalConnectionStore(':memory:');
  const owners = new Map(ownerIds.map(id => [id, ownerPreview(id, store, staff)]));
  return { get: (id: string) => owners.get(id), supportFor(id: string) {
    return id === staff.userId
      ? [...owners.values()].flatMap(owner => {
        const ticket = owner.supportFor();
        return ticket ? [ticket] : [];
      }) : [];
  }, close: () => store.close() };
}
