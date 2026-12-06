import { describeTool, toolNames, reportSchema, inputSchema, type ToolName } from './catalog.js';
import { authorizeGrant, sameGrant, type GrantStore, type IntegrationActor, type IntegrationGrant } from './grants.js';
import type { FixtureIntegrations } from './service.js';

const statuses = ['completed', 'denied', 'unavailable', 'invalid_input', 'rate_limited', 'timed_out'] as const;
export const executionSchema = {
  type: 'object', additionalProperties: false, required: ['receipt'],
  properties: {
    receipt: {
      type: 'object', additionalProperties: false, required: ['id', 'tool', 'mode', 'status', 'attempts', 'durationMs', 'verified'],
      properties: {
        id: { type: 'string' }, tool: { enum: toolNames }, mode: { const: 'fixture' }, status: { enum: statuses },
        attempts: { type: 'integer', minimum: 0, maximum: 1 }, durationMs: { type: 'integer', minimum: 0 }, verified: { type: 'boolean' },
      },
    },
    report: reportSchema,
  },
  if: { properties: { receipt: { type: 'object', properties: { status: { const: 'completed' } } } } },
  then: { required: ['report'], properties: { receipt: { type: 'object', properties: { verified: { const: true } } } } },
  else: { not: { required: ['report'] }, properties: { receipt: { type: 'object', properties: { verified: { const: false } } } } },
} as const;

export type VerifiedMcpIdentity = {
  actor: IntegrationActor;
  issuer: string;
  resource: string;
  expiresAt: number;
  scopes: readonly string[];
  clientId: string;
};

// Authentication is supplied by the existing gateway after cryptographic verification.
// The private harness injects synthetic claims rather than decoding unverified tokens.
export async function privateFixtureIdentity(
  authorization: string | undefined,
  expected: { issuer: string; resource: string },
  verify: (token: string) => Promise<VerifiedMcpIdentity | null>,
) {
  const token = authorization?.match(/^Bearer ([^\s]{1,8192})$/i)?.[1];
  if (!token) return null;
  try {
    const identity = await verify(token);
    if (!identity || identity.issuer !== expected.issuer || identity.resource !== expected.resource ||
      !Number.isSafeInteger(identity.expiresAt) || identity.expiresAt <= Date.now() ||
      !identity.scopes.includes('openid') || !identity.clientId ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(identity.actor.userId) ||
      identity.actor.role !== 'owner') return null;
    return structuredClone(identity);
  } catch { return null; }
}

type Execution = Awaited<ReturnType<FixtureIntegrations['execute']>>;
type ToolResult = { content: [{ type: 'text'; text: string }]; structuredContent?: Execution; isError?: true };
type Register = (name: ToolName, metadata: {
  description: string;
  inputSchema: typeof inputSchema;
  outputSchema: typeof executionSchema;
  annotations: { readOnlyHint: true; destructiveHint: false; openWorldHint: false };
}, call: (args: unknown) => Promise<ToolResult>) => void;

const unavailable = (): ToolResult => ({ isError: true, content: [{ type: 'text', text: 'Fixture tool unavailable.' }] });

/** Private fixture registration seam for the existing per-authenticated-request SDK registry. No transport. */
export function registerPrivateFixtureTools(options: {
  register: Register;
  identity: VerifiedMcpIdentity;
  fixtureToolsEnabled: () => boolean;
  toolEnabled: (tool: ToolName) => boolean;
  grants: GrantStore;
  service: FixtureIntegrations;
}) {
  const { register, fixtureToolsEnabled, toolEnabled, grants, service } = options;
  const { actor, expiresAt } = structuredClone(options.identity);
  const enabled = (name: ToolName) => actor.role === 'owner' && expiresAt > Date.now() &&
    fixtureToolsEnabled() === true && toolEnabled(name) === true;
  for (const name of toolNames) {
    if (!enabled(name)) continue;
    const definition = describeTool(name);
    register(name, { description: 'Offline fixture only. ' + definition.liveSetup, inputSchema, outputSchema: executionSchema,
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false } }, async args => {
      if (!enabled(name)) return unavailable();
      let revision: IntegrationGrant | null = null;
      const result = await service.execute({ id: actor.userId }, actor.userId, name, args, async (assetId, tool) => {
        if (!enabled(name)) return false;
        const current = await authorizeGrant(grants, actor, actor.userId, tool, assetId);
        if (!enabled(name) || !current) return false;
        if (revision) return sameGrant(revision, current);
        revision = structuredClone(current);
        return true;
      });
      return { content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result,
        ...(result.receipt.verified ? {} : { isError: true as const }) };
    });
  }
}
