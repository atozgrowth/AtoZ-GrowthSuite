import { describeTool } from './catalog.js';

export const googleOAuthProviders = ['googleAds', 'analytics', 'searchConsole', 'business'] as const;
export type GoogleOAuthProvider = typeof googleOAuthProviders[number];

export const connectionProviders = {
  googleAds: { label: 'Google Ads', level: 1, billing: 'customer', scopes: describeTool('googleAds.accounts').oauthScopes, approval: 'cloud_project_access' },
  analytics: { label: 'Google Analytics', level: 1, billing: 'customer', scopes: describeTool('analytics.accounts').oauthScopes, approval: 'oauth_verification' },
  searchConsole: { label: 'Google Search Console', level: 1, billing: 'customer', scopes: describeTool('searchConsole.sites').oauthScopes, approval: 'oauth_verification' },
  business: { label: 'Google Business Profile', level: 1, billing: 'customer', scopes: describeTool('business.accounts').oauthScopes, approval: 'api_and_third_party_policy' },
  pageSpeed: { label: 'PageSpeed Insights', level: 2, billing: 'unverified', approval: 'project_quota_and_ownership' },
  chatgpt: { label: 'ChatGPT', level: 2, billing: 'customer', approval: 'workspace_plan_and_admin' },
  meta: { label: 'Meta Ads and Meta business assets', level: 1, billing: 'customer', approval: 'app_review_and_business_verification' },
  apify: { label: 'Apify', level: 2, billing: 'customer', approval: 'actor_terms_and_limits' },
  n8n: { label: 'n8n', level: 3, billing: 'customer', approval: 'licensing_and_workflow_case' },
  make: { label: 'Make', level: 2, billing: 'customer', approval: 'workspace_ownership' },
  zapier: { label: 'Zapier', level: 2, billing: 'customer', approval: 'workspace_ownership' },
  elevenLabs: { label: 'ElevenLabs', level: 2, billing: 'customer', approval: 'account_and_voice_rights' },
  voice: { label: 'Voice providers', level: 3, billing: 'unverified', approval: 'provider_and_voice_rights' },
  paidApis: { label: 'Other paid APIs', level: 3, billing: 'unverified', approval: 'direct_customer_billing' },
} as const;

export function billingAllowed(evidence: unknown): boolean {
  return evidence === 'customer_verified' || evidence === 'nonbillable_verified';
}
