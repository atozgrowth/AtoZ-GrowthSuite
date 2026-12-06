import { McpServer, WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { executionSchema, privateFixtureIdentity, registerPrivateFixtureTools, type VerifiedMcpIdentity } from './private-tools.js';
import { inputSchema } from './catalog.js';

type Registry = Omit<Parameters<typeof registerPrivateFixtureTools>[0], 'register' | 'identity'>;

const sdkInput = z.fromJSONSchema(JSON.parse(JSON.stringify(inputSchema)));
const { if: _if, then: _then, else: _else, ...schemaWithoutBranches } = executionSchema;
// The original registry also validates the status/report relationship before serving a receipt.
const sdkOutput = z.fromJSONSchema(JSON.parse(JSON.stringify(schemaWithoutBranches)));

/** SDK acceptance seam for synthetic Web requests. No listener and no shared gateway registration. */
export async function handlePrivateSdkFixture(request: Request,
  options: Registry & { issuer: string; resource: string; verify(token: string): Promise<VerifiedMcpIdentity | null> }) {
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } });
  if (request.url !== options.resource) return new Response(null, { status: 404 });
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(options.resource).origin) return new Response(null, { status: 403 });
  const identity = await privateFixtureIdentity(request.headers.get('authorization') ?? undefined, options, options.verify);
  if (!identity) return Response.json({ error: 'invalid_token' }, { status: 401 });
  const server = new McpServer({ name: 'Growth Suite fixture acceptance', version: '0.1.0' });
  const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true, maxRequestBodySize: 64 * 1024 });
  registerPrivateFixtureTools({ ...options, identity, register: (name, metadata, call) => {
    server.registerTool(name, { description: metadata.description, annotations: metadata.annotations,
      inputSchema: sdkInput, outputSchema: sdkOutput }, async args => call(args));
  } });
  try {
    await server.connect(transport);
    return await transport.handleRequest(request);
  } finally { await server.close(); }
}
