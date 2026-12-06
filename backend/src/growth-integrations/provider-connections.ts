import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { connectionProviders, billingAllowed, googleOAuthProviders, type GoogleOAuthProvider } from './connection-providers.js';
import type { ConnectionStore } from './connection-store.js';
import type { IntegrationActor } from './grants.js';
import { sealAdsEnvelope, openAdsEnvelope, type AdsEnvelope } from './tenant-google-ads.js';

type Asset = { id: string; kind: 'account' | 'property' | 'site' | 'location'; label: string };
type Tokens = { accessToken: string; refreshToken: string; expiresAt: number; scopes: string[]; accountId: string; billing: string };
type Config = { applicationId: string; authorizationUrl: string; callbackUrl: string; issuer: string };
type Stage = 'sign_in' | 'exchanging' | 'select_assets' | 'connected' | 'refreshing' | 'reauthorize' | 'disconnected';
type Audit = { revision: number; event: Stage | 'revoked' | 'revoke_unconfirmed'; at: number };
type Pending = { digest: string; context: string; expiresAt: number; verifier: AdsEnvelope };
type Record = {
  id: string; revision: number; stage: Stage; pending?: Pending; token?: AdsEnvelope; tokenRevision?: number;
  expiresAt?: number; scopes?: string[]; assets?: Asset[]; selected?: string[]; billing?: string;
  remoteRevocation?: 'pending' | 'confirmed' | 'unconfirmed'; audit: Audit[];
};
export interface OfflineOAuthProvider {
  exchange(code: string, verifier: string, callback: string, signal: AbortSignal): Promise<Tokens>;
  refresh(token: string, signal: AbortSignal): Promise<Omit<Tokens, 'refreshToken'> & { refreshToken?: string }>;
  discover(accessToken: string, signal: AbortSignal): Promise<Asset[]>;
  revoke(token: string, signal: AbortSignal): Promise<void>;
}

const hash = (value: string) => createHash('sha256').update(value).digest();
const identifier = /^[A-Za-z0-9_:/.-]{1,200}$/;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const personalOwner = (actor: IntegrationActor, tenant: string) =>
  actor.role === 'owner' && actor.userId === tenant && uuid.test(tenant);

function httpsUrl(value: string) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.hash || url.search) throw new Error('Invalid provider configuration');
  return url;
}
const known = (provider: GoogleOAuthProvider) => googleOAuthProviders.includes(provider);
const boundedString = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 4096;
const failure = (reason: 'denied' | 'stale' | 'unavailable' | 'invalid_selection') => ({ ok: false, reason } as const);

async function providerCall<T>(run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([Promise.resolve().then(() => run(controller.signal)), new Promise<never>((_, reject) => {
      timer = setTimeout(() => { controller.abort(); reject(new Error('Provider deadline')); }, 3000);
    })]);
  } finally { clearTimeout(timer); }
}

function safeAssets(value: Asset[]) {
  if (!Array.isArray(value) || value.length > 100) throw new Error('Invalid discovery');
  const seen = new Set<string>();
  return value.map(({ id, kind, label }) => {
    if (typeof id !== 'string' || !identifier.test(id) || seen.has(id) ||
      !['account', 'property', 'site', 'location'].includes(kind) ||
      typeof label !== 'string' || label.length < 1 || label.length > 160 || /[\u0000-\u001f\u007f]/.test(label)) throw new Error('Invalid discovery');
    seen.add(id);
    return { id, kind, label };
  });
}

function view(record: Record) {
  return {
    mode: 'fixture' as const, stage: record.stage === 'connected' && (record.expiresAt ?? 0) <= Date.now() ? 'expired' as const : record.stage, revision: record.revision, scopes: record.scopes ?? [],
    expiresAt: record.expiresAt ?? null, assets: record.assets ?? [], selected: record.selected ?? [],
    billing: record.billing ?? 'unverified', remoteRevocation: record.remoteRevocation ?? null,
    audit: record.audit,
  };
}

/** Offline application-layer flow. Configure only synthetic adapters and keys. Never registered as a route. */
export class FixtureProviderConnections {
  private readonly key: Buffer;
  private readonly config: Config;
  private readonly configContext: string;

  constructor(private readonly store: ConnectionStore, key: Uint8Array, config: Config,
    private readonly adapters: { [P in GoogleOAuthProvider]: OfflineOAuthProvider }) {
    this.key = Buffer.from(key);
    this.config = { ...config };
    this.configContext = hash(JSON.stringify([
      config.applicationId, config.authorizationUrl, config.callbackUrl, config.issuer,
    ])).toString('hex');
    if (key.byteLength !== 32 || !identifier.test(config.applicationId)) throw new Error('Invalid fixture configuration');
    for (const url of [config.authorizationUrl, config.callbackUrl, config.issuer]) {
      if (!httpsUrl(url).hostname.endsWith('.example.test')) throw new Error('Fixture URL required');
    }
  }

  private load(tenant: string, provider: GoogleOAuthProvider) {
    return this.store.read<Record>(tenant, 'oauth:' + provider);
  }

  private save(tenant: string, provider: GoogleOAuthProvider, before: Record | null,
    change: Omit<Partial<Record>, 'id' | 'revision' | 'audit'> & { stage: Stage }, event: Audit['event'] = change.stage) {
    const revision = (before?.revision ?? 0) + 1;
    const next: Record = {
      ...before, ...change, id: before?.id ?? randomUUID(), revision,
      audit: [...(before?.audit ?? []).slice(-49), { revision, at: Date.now(), event }],
    };
    return this.store.compareAndSet(tenant, 'oauth:' + provider, revision - 1, next) ? next : null;
  }

  private tokens(value: Tokens, provider: GoogleOAuthProvider) {
    const required = connectionProviders[provider].scopes;
    if (!value || !boundedString(value.accessToken) || !boundedString(value.refreshToken) ||
      !Number.isSafeInteger(value.expiresAt) || value.expiresAt <= Date.now() || value.expiresAt > Date.now() + 86400000 ||
      typeof value.accountId !== 'string' || !identifier.test(value.accountId) ||
      !Array.isArray(value.scopes) || value.scopes.length !== required.length ||
      !required.every(scope => value.scopes.includes(scope)) || (!billingAllowed(value.billing) || (provider === 'googleAds' && value.billing !== 'customer_verified'))) throw new Error('Invalid provider authorization');
    return { accessToken: value.accessToken, refreshToken: value.refreshToken, expiresAt: value.expiresAt,
      accountId: value.accountId, scopes: [...required], billing: value.billing };
  }

  private open(tenant: string, record: Record, provider: GoogleOAuthProvider) {
    if (!record.token || !record.tokenRevision) throw new Error('Credential unavailable');
    return openAdsEnvelope(this.key, tenant, record.id, `provider:${provider}:token:${record.tokenRevision}`, record.token) as Tokens;
  }

  status(actor: IntegrationActor, tenant: string, provider: GoogleOAuthProvider) {
    if (!personalOwner(actor, tenant) || !known(provider)) return null;
    const record = this.load(tenant, provider);
    return record ? view(record) : null;
  }

  begin(actor: IntegrationActor, tenant: string, provider: GoogleOAuthProvider) {
    if (!personalOwner(actor, tenant) || !known(provider)) return failure('denied');
    let before = this.load(tenant, provider);
    if (before && (before.remoteRevocation === 'pending' || ['exchanging', 'refreshing', 'connected', 'select_assets'].includes(before.stage))) return failure('stale');
    if (!before) before = { id: randomUUID(), revision: 0, stage: 'disconnected', audit: [] };
    const state = randomBytes(32).toString('base64url');
    const verifier = randomBytes(32).toString('base64url');
    const pending = { digest: hash(state).toString('hex'), context: this.configContext, expiresAt: Date.now() + 300000,
      verifier: sealAdsEnvelope(this.key, tenant, before.id, `provider:${provider}:pkce:${before.revision + 1}`, verifier) };
    const next = this.save(tenant, provider, before, { stage: 'sign_in', pending, token: undefined, tokenRevision: undefined,
      assets: undefined, selected: undefined, scopes: undefined, expiresAt: undefined, billing: undefined, remoteRevocation: undefined });
    if (!next) return failure('stale');
    const url = httpsUrl(this.config.authorizationUrl);
    url.search = new URLSearchParams({ response_type: 'code', client_id: this.config.applicationId, redirect_uri: this.config.callbackUrl,
      state, scope: connectionProviders[provider].scopes.join(' '), code_challenge_method: 'S256',
      code_challenge: hash(verifier).toString('base64url') }).toString();
    return { ok: true, mode: 'fixture', authorizationUrl: url.href } as const;
  }

  async callback(actor: IntegrationActor, tenant: string, provider: GoogleOAuthProvider, rawUrl: string) {
    if (!personalOwner(actor, tenant) || !known(provider)) return failure('denied');
    let state: string;
    let code: string;
    try {
      if (rawUrl.length > 8192) return failure('denied');
      const url = new URL(rawUrl);
      const query = url.searchParams;
      if (url.hash || url.origin + url.pathname !== this.config.callbackUrl || url.username || url.password ||
        query.size !== 3 || query.getAll('state').length !== 1 || query.getAll('code').length !== 1 ||
        query.getAll('iss').length !== 1 || query.get('iss') !== this.config.issuer) return failure('denied');
      state = query.get('state')!;
      code = query.get('code')!;
      if (!/^[A-Za-z0-9_-]{43}$/.test(state) || !boundedString(code)) return failure('denied');
    } catch { return failure('denied'); }
    const before = this.load(tenant, provider);
    if (!before || before.stage !== 'sign_in' || !before.pending || before.pending.context !== this.configContext || before.pending.expiresAt <= Date.now() ||
      !timingSafeEqual(hash(state), Buffer.from(before.pending.digest, 'hex'))) return failure('denied');
    const claimed = this.save(tenant, provider, before, { stage: 'exchanging', pending: undefined });
    if (!claimed) return failure('stale');
    try {
      const verifier = openAdsEnvelope(this.key, tenant, before.id, `provider:${provider}:pkce:${before.revision}`, before.pending.verifier);
      if (typeof verifier !== 'string') throw new Error('Invalid verifier');
      const adapter = this.adapters[provider];
      const tokens = this.tokens(await providerCall(signal => adapter.exchange(code, verifier, this.config.callbackUrl, signal)), provider);
      if (this.load(tenant, provider)?.revision !== claimed.revision) return failure('stale');
      const assets = safeAssets(await providerCall(signal => adapter.discover(tokens.accessToken, signal)));
      return this.storeTokens(tenant, provider, claimed, tokens, assets, []);
    } catch {
      this.save(tenant, provider, claimed, { stage: 'reauthorize' });
      return failure('unavailable');
    }
  }

  private storeTokens(tenant: string, provider: GoogleOAuthProvider, before: Record, tokens: Tokens, assets: Asset[], selected: string[]) {
    const tokenRevision = before.revision + 1;
    const token = sealAdsEnvelope(this.key, tenant, before.id, `provider:${provider}:token:${tokenRevision}`, tokens);
    const next = this.save(tenant, provider, before, { stage: selected.length ? 'connected' : 'select_assets',
      token, tokenRevision, assets, selected, scopes: tokens.scopes, expiresAt: tokens.expiresAt, billing: tokens.billing });
    return next ? { ok: true, connection: view(next) } as const : failure('stale');
  }

  select(actor: IntegrationActor, tenant: string, provider: GoogleOAuthProvider, revision: number, ids: readonly string[]) {
    if (!personalOwner(actor, tenant) || !known(provider)) return failure('denied');
    const before = this.load(tenant, provider);
    if (!before || before.revision !== revision || !['select_assets', 'connected'].includes(before.stage) ||
      !before.expiresAt || before.expiresAt <= Date.now()) return failure('stale');
    if (!Array.isArray(ids) || !ids.length || ids.length > 25 || new Set(ids).size !== ids.length ||
      !ids.every(id => before.assets?.some(asset => asset.id === id))) return failure('invalid_selection');
    const next = this.save(tenant, provider, before, { stage: 'connected', selected: [...ids] });
    return next ? { ok: true, connection: view(next) } as const : failure('stale');
  }

  authorizeAsset(actor: IntegrationActor, tenant: string, provider: GoogleOAuthProvider, assetId: string, revision: number) {
    if (!personalOwner(actor, tenant) || !known(provider)) return false;
    const record = this.load(tenant, provider);
    return Boolean(record?.stage === 'connected' && record.revision === revision &&
      (record.expiresAt ?? 0) > Date.now() && billingAllowed(record.billing) && record.selected?.includes(assetId));
  }

  async refresh(actor: IntegrationActor, tenant: string, provider: GoogleOAuthProvider, revision: number) {
    if (!personalOwner(actor, tenant) || !known(provider)) return failure('denied');
    const before = this.load(tenant, provider);
    if (!before || before.revision !== revision || !['select_assets', 'connected'].includes(before.stage)) return failure('stale');
    const claimed = this.save(tenant, provider, before, { stage: 'refreshing' });
    if (!claimed) return failure('stale');
    try {
      const prior = this.open(tenant, before, provider);
      const adapter = this.adapters[provider];
      const response = await providerCall(signal => adapter.refresh(prior.refreshToken, signal));
      const tokens = this.tokens({ ...response, refreshToken: response.refreshToken ?? prior.refreshToken }, provider);
      if (tokens.accountId !== prior.accountId) throw new Error('Account changed');
      if (this.load(tenant, provider)?.revision !== claimed.revision) return failure('stale');
      const assets = safeAssets(await providerCall(signal => adapter.discover(tokens.accessToken, signal)));
      const selected = (before.selected ?? []).filter(id => assets.some(asset => asset.id === id &&
        before.assets?.some(prior => prior.id === id && prior.kind === asset.kind)));
      return this.storeTokens(tenant, provider, claimed, tokens, assets, selected);
    } catch {
      this.save(tenant, provider, claimed, { stage: 'reauthorize', token: undefined, tokenRevision: undefined,
        expiresAt: undefined, scopes: undefined, assets: undefined, selected: undefined, billing: undefined });
      return failure('unavailable');
    }
  }

  simulateAccessExpiry(actor: IntegrationActor, tenant: string, provider: GoogleOAuthProvider, revision: number) {
    if (!personalOwner(actor, tenant) || !known(provider)) return false;
    const before = this.load(tenant, provider);
    if (!before || before.revision !== revision || before.stage !== 'connected') return false;
    return Boolean(this.save(tenant, provider, before, { stage: 'connected', expiresAt: Date.now() - 1 }));
  }

  async disconnect(actor: IntegrationActor, tenant: string, provider: GoogleOAuthProvider, revision: number) {
    if (!personalOwner(actor, tenant) || !known(provider)) return failure('denied');
    const before = this.load(tenant, provider);
    if (!before || before.revision !== revision || before.stage === 'disconnected') return failure('stale');
    const next = this.save(tenant, provider, before, { stage: 'disconnected', pending: undefined, token: undefined,
      tokenRevision: undefined, assets: undefined, selected: undefined, expiresAt: undefined, scopes: undefined, billing: undefined,
      remoteRevocation: before.token ? 'pending' : undefined });
    if (!next) return failure('stale');
    if (!before.token) return { ok: true, connection: view(next) } as const;
    let remoteRevocation: 'confirmed' | 'unconfirmed' = 'unconfirmed';
    try {
      const credential = this.open(tenant, before, provider);
      await providerCall(signal => this.adapters[provider].revoke(credential.refreshToken, signal));
      remoteRevocation = 'confirmed';
    } catch { /* Local revocation already committed. */ }
    const final = this.save(tenant, provider, next, { stage: 'disconnected', remoteRevocation },
      remoteRevocation === 'confirmed' ? 'revoked' : 'revoke_unconfirmed');
    return final ? { ok: true, connection: view(final) } as const : failure('stale');
  }
}
