import { connectionProviders } from './connection-providers.js';
import { describeTool, toolNames } from './catalog.js';

const modules = [
  ['M02', 'Website SEO', 'Review public site structure, links and performance.', 'Verify control of the website. PageSpeed and CrUX also require approved project usage.'],
  ['M03', 'Google Business Profile', 'Review business locations, profile details and performance.', 'Google API approval and third-party access review are required.'],
  ['M04', 'Google Analytics', 'Review GA4 traffic sources, landing pages and key events.', 'Verify OAuth consent and read access to the GA4 property.'],
  ['M05', 'Google Ads', 'Review campaigns, spend and search terms.', 'Verify Cloud project API access and the authorized Ads customer.'],
  ['M06', 'Google Search Console', 'Review how pages and queries perform in Google Search.', 'Verify OAuth consent and read access to the site property.'],
] as const;

const providerByModule = { M02: 'pageSpeed', M03: 'business', M04: 'analytics', M05: 'googleAds', M06: 'searchConsole' } as const;

const capabilityName = (tool: string) => {
  const name = tool.split('.')[1].replace(/[A-Z]/g, letter => ' ' + letter.toLowerCase());
  return name[0].toUpperCase() + name.slice(1);
};

export function integrationPortalCatalog() {
  return modules.map(([id, name, description, setup]) => {
    const tools = toolNames.map(describeTool).filter(tool => tool.module === id);
    const provider = connectionProviders[providerByModule[id]];
    return {
      id, name, description, setup,
      availability: 'coming_soon', connection: 'disconnected', readiness: 'fixture_verified',
      capabilities: tools.map(tool => ({ id: tool.name, label: capabilityName(tool.name) })),
      providerPermissions: [...new Set(tools.flatMap(tool => tool.oauthScopes))],
      externalApproval: id === 'M03' ? 'required' : 'unverified',
      featureEnabled: false,
      onboarding: { level: provider.level, billingOwner: provider.billing, approvalGate: provider.approval,
        setupComplete: false, supportRequest: 'unavailable', selectedAssets: [], grantedScopes: [] },
      security: { credentialStorage: 'offline_fixture', auditVisibility: 'unavailable', supportAccess: 'customer_authorization_required' },
      providerConfiguration: 'unverified',
      connectionHealth: 'unverified',
      operations: { connect: false, disconnect: false, revoke: false },
      lastVerifiedActivity: null,
      usage: null,
      audit: null,
    } as const;
  });
}

export const billingCategories = [
  ['Growth Suite subscription', 'Growth Suite'],
  ['ChatGPT subscription', 'Customer’s ChatGPT account'],
  ['Advertising spend', 'Customer’s ad account'],
  ['Automation subscriptions', 'Customer’s automation accounts'],
  ['External API and Apify usage', 'Customer’s provider account'],
  ['ElevenLabs and voice usage', 'Customer’s provider account'],
  ['Other third-party charges', 'Customer’s provider account when supported'],
].map(([name, owner]) => ({ name, owner, usage: null }));

export function workspaceIntegrationCatalog() {
  const [seo, ...google] = integrationPortalCatalog();
  const pageSpeed = {
    ...seo, id: 'pageSpeed', name: 'PageSpeed Insights', description: 'Review Lighthouse performance and eligible CrUX field data.',
    capabilities: seo.capabilities.filter(tool => tool.id === 'seo.pageSpeed'),
  };
  return [
    { ...seo, setup: 'Verify control of an authorized website before enabling audits.',
      capabilities: seo.capabilities.filter(tool => tool.id === 'seo.audit') },
    ...google, pageSpeed,
  ];
}
