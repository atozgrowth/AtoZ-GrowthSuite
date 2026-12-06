import { createHash } from 'node:crypto';
import { connectionProviders, googleOAuthProviders, type GoogleOAuthProvider } from './connection-providers.js';
import type { OfflineOAuthProvider } from './provider-connections.js';

const assets = {
  googleAds: [{ id: 'customers/1234567890', kind: 'account', label: 'Synthetic Ads customer' }],
  analytics: [{ id: 'accounts/11', kind: 'account', label: 'Synthetic Analytics account' },
    { id: 'properties/1234', kind: 'property', label: 'Synthetic GA4 property' }],
  searchConsole: [{ id: 'sc-domain:fixture.example.org', kind: 'site', label: 'Synthetic domain property' }],
  business: [{ id: 'accounts/22', kind: 'account', label: 'Synthetic business account' },
    { id: 'locations/1', kind: 'location', label: 'Synthetic first location' },
    { id: 'locations/2', kind: 'location', label: 'Synthetic second location' }],
} as const;

export function googleProviderFixture(provider: GoogleOAuthProvider, expectedChallenge: () => string): OfflineOAuthProvider {
  const token = (rotation = false) => ({
    accessToken: 'fixture-access-' + provider + (rotation ? '-rotated' : ''),
    refreshToken: 'fixture-refresh-' + provider + (rotation ? '-rotated' : ''),
    expiresAt: Date.now() + 60000, accountId: 'fixture-account-' + provider,
    scopes: [...connectionProviders[provider].scopes], billing: 'customer_verified',
  });
  return {
    async exchange(code, verifier, _callback, signal) {
      signal.throwIfAborted();
      if (code !== 'fixture-code' || createHash('sha256').update(verifier).digest('base64url') !== expectedChallenge()) {
        throw new Error('Invalid synthetic exchange');
      }
      return token();
    },
    async refresh(credential, signal) {
      signal.throwIfAborted();
      if (![token().refreshToken, token(true).refreshToken].includes(credential)) throw new Error('Invalid synthetic refresh');
      return token(true);
    },
    async discover(credential, signal) {
      signal.throwIfAborted();
      if (![token().accessToken, token(true).accessToken].includes(credential)) throw new Error('Invalid synthetic access');
      return assets[provider].map(asset => ({ ...asset }));
    },
    async revoke(credential, signal) {
      signal.throwIfAborted();
      if (![token().refreshToken, token(true).refreshToken].includes(credential)) throw new Error('Invalid synthetic revoke');
    },
  };
}

export function googleProviderFixtures(expectedChallenge: () => string) {
  return Object.fromEntries(googleOAuthProviders.map(provider => [provider, googleProviderFixture(provider, expectedChallenge)])) as
    { [P in GoogleOAuthProvider]: OfflineOAuthProvider };
}

export function pageSpeedWebsiteFixture(verifiedOrigin: string) {
  return verifiedOrigin === 'https://fixture.example.org/'
    ? { mode: 'fixture', assetId: 'website', origin: verifiedOrigin, billing: 'unverified', enabled: false } as const
    : null;
}
