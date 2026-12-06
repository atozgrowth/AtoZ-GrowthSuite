const analytics = 'https://www.googleapis.com/auth/analytics.readonly';
const search = 'https://www.googleapis.com/auth/webmasters.readonly';
const business = 'https://www.googleapis.com/auth/business.manage';
const ads = 'https://www.googleapis.com/auth/adwords';

const definitions = {
  'seo.audit': ['M02', 'website', ''],
  'seo.pageSpeed': ['M02', 'website', ''],
  'searchConsole.sites': ['M06', 'googleAccount', search],
  'searchConsole.performance': ['M06', 'searchSite', search],
  'analytics.accounts': ['M04', 'googleAccount', analytics],
  'analytics.properties': ['M04', 'analyticsAccount', analytics],
  'analytics.report': ['M04', 'analyticsProperty', analytics],
  'business.accounts': ['M03', 'googleAccount', business],
  'business.locations': ['M03', 'businessAccount', business],
  'business.profile': ['M03', 'businessLocation', business],
  'business.reviews': ['M03', 'businessLocation', business],
  'business.performance': ['M03', 'businessLocation', business],
  'business.replyDraft': ['M03', 'businessLocation', business],
  'business.postDraft': ['M03', 'businessLocation', business],
  'googleAds.accounts': ['M05', 'googleAccount', ads],
  'googleAds.campaignReport': ['M05', 'adsCustomer', ads],
  'googleAds.searchTerms': ['M05', 'adsCustomer', ads],
  'googleAds.adCopyDraft': ['M05', 'adsCustomer', ads],
  'googleAds.campaignDraft': ['M05', 'adsCustomer', ads],
} as const;

export type ToolName = keyof typeof definitions;
export type AssetKind = (typeof definitions)[ToolName][1];

export const inputSchema = {
  type: 'object', additionalProperties: false, required: ['assetId'],
  properties: { assetId: { type: 'string', pattern: '^[A-Za-z0-9_-]{1,80}$' } },
} as const;

export const reportSchema = {
  type: 'object', additionalProperties: false, required: ['columns', 'rows', 'recommendations'],
  properties: {
    columns: { type: 'array', minItems: 1, maxItems: 24, items: { type: 'string', pattern: '^[A-Za-z][A-Za-z0-9_]{0,63}$' } },
    rows: { type: 'array', maxItems: 100, items: { type: 'array', maxItems: 24, items: {
      anyOf: [{ type: 'number' }, { type: 'string', maxLength: 500 }, { type: 'null' }],
    } } },
    recommendations: { type: 'array', maxItems: 20, items: { type: 'string', pattern: '^[a-z][a-z0-9_]{0,79}$' } },
  },
} as const;

export const toolNames = Object.freeze(Object.keys(definitions) as ToolName[]);
export function isToolName(value: string): value is ToolName {
  return Object.hasOwn(definitions, value);
}

export function describeTool(name: ToolName) {
  const [module, assetKind, scope] = definitions[name];
  return {
    name, module, version: '0.1.0', assetKind, permission: name,
    tenantScope: 'verified-personal-workspace',
    oauthScopes: scope ? [scope] : [],
    requiresApproval: false,
    approvalPolicy: 'future-provider-mutations-disabled',
    classification: 'read-only',
    inputSchema, outputSchema: reportSchema,
    verification: 'fixture-schema-and-asset-binding',
    errors: ['denied', 'unavailable', 'invalid_input', 'rate_limited', 'timed_out'],
    enabled: false, connectionStatus: 'disconnected', providerMode: 'fixture-only',
    liveSetup: {
      M02: 'Verify website ownership and approve bounded crawler egress or PageSpeed project usage.',
      M03: 'Obtain Business Profile API approval and confirm permitted third-party access.',
      M04: 'Verify Google OAuth consent and grant access to the GA4 property.',
      M05: 'Verify Google OAuth consent, Cloud project API access and authorized Ads customer access.',
      M06: 'Verify Google OAuth consent and grant access to the Search Console property.',
    }[module],
  } as const;
}
