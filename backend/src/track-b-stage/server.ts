import { createHash, timingSafeEqual } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import helmet from '@fastify/helmet';
import pg from 'pg';
import { registerWorkspaceRoutes } from '../workspace/routes.js';
import { registerIntegrationPortalRoutes } from '../growth-integrations/portal-routes.js';
import { createPortalPreview } from '../growth-integrations/portal-preview.js';
import { fixtureOwner, createDemoIntegrations } from '../growth-integrations/fixtures.js';
import { handlePrivateSdkFixture } from '../growth-integrations/private-sdk.js';
import { StageRepository } from './repository.js';
import { portalOrigin, registerStageAuth, secondOwner, stageAdmin } from './auth.js';

const loopback = '127.0.0.1';
const backendOrigin = 'http://127.0.0.1:43125';
const mcpResource = 'http://127.0.0.1:43126/mcp';
const stageOwners = [fixtureOwner.id, secondOwner];
const ports = { portal: 43124, backend: 43125, mcp: 43126 };
const sha = (value: string) => createHash('sha256').update(value).digest();

function makeServer() {
  const app = Fastify({ bodyLimit: 65536, requestTimeout: 10000, connectionTimeout: 10000,
    logController: new Fastify.LogController({ disableRequestLogging: true }), logger: true });
  app.addHook('onRequest', async request => {
    // The Supabase client sends an empty JSON POST for logout.
    if (request.method === 'POST' && request.url.split('?')[0] === '/auth/v1/logout' &&
      !request.headers['transfer-encoding'] && !(Number(request.headers['content-length']) > 0)) {
      delete request.headers['content-type'];
    }
  });
  app.setErrorHandler((error: { statusCode?: number }, _request, reply) => {
    const code = error.statusCode;
    return code && code >= 400 && code < 500 ? reply.code(code).send({ error: 'Invalid stage request' }) :
      reply.code(503).send({ error: 'Stage service unavailable' });
  });
  app.get('/health', async () => ({ status: 'ok', environment: 'track-b-mvp-private', synthetic: true }));
  return app;
}

export async function stageBackend(secrets: string[]) {
  const app = makeServer();
  await app.register(helmet);
  const auth = registerStageAuth(app, secrets);
  await registerWorkspaceRoutes(app, auth);
  await registerIntegrationPortalRoutes(app, auth, createPortalPreview(stageOwners, { role: 'admin', userId: stageAdmin }));
  return app;
}

export function stageMcp(grants: StageRepository, secrets: string[]) {
  if (secrets.length !== stageOwners.length || new Set(secrets).size !== secrets.length ||
    secrets.some(secret => !/^[A-Za-z0-9_-]{43}$/.test(secret))) throw new Error('Invalid stage MCP credentials');
  const app = makeServer();
  const expiresAt = Date.now() + 8 * 3600_000;
  const hashes = secrets.map(sha);
  const issuer = backendOrigin;
  const service = createDemoIntegrations(event => app.log.info({ audit: event }, 'Synthetic MCP receipt'), stageOwners);
  app.post('/mcp', async (request, reply) => {
    if (request.headers.host !== '127.0.0.1:43126') return reply.code(403).send();
    if (!request.headers['content-type']?.startsWith('application/json')) return reply.code(415).send();
    const headers = new Headers();
    for (const name of ['origin', 'accept', 'authorization', 'content-type', 'mcp-protocol-version']) {
      const value = request.headers[name];
      if (typeof value === 'string') headers.set(name, value);
    }
    const result = await handlePrivateSdkFixture(new Request(mcpResource, {
      method: 'POST', headers, body: JSON.stringify(request.body),
    }), {
      issuer, resource: mcpResource, service, grants, fixtureToolsEnabled: () => true, toolEnabled: () => true,
      verify: async token => {
        const hash = sha(token);
        const index = hashes.findIndex(candidate => timingSafeEqual(candidate, hash));
        return index === -1 ? null : {
          actor: { userId: stageOwners[index], role: 'owner' }, issuer, resource: mcpResource,
          clientId: 'track-b-synthetic-mcp', expiresAt, scopes: ['openid'],
        };
      },
    });
    for (const [name, value] of result.headers) reply.header(name, value);
    return reply.code(result.status).send(result.body ? Buffer.from(await result.arrayBuffer()) : undefined);
  });
  return app;
}

export async function stagePortal(dist: string) {
  const app = makeServer();
  await app.register(helmet);
  const appShell = await readFile(join(dist, 'index.html'));
  const assets = new Set(await readdir(join(dist, 'assets')));
  const allowed = /^\/(?:api\/(?:workspaces\/[0-9a-f-]{36}(?:\/integrations)?|admin\/(?:integrations|overview))|auth\/v1\/(?:token|user|logout))$/;
  const preview = /^\/api\/workspaces\/[0-9a-f-]{36}\/integrations\/preview$/;
  app.all('/*', async (request, reply) => {
    if (request.headers.host !== '127.0.0.1:43124' ||
      (request.headers.origin && request.headers.origin !== portalOrigin)) return reply.code(403).send();
    const url = new URL(request.url, portalOrigin);
    if (url.origin !== portalOrigin) return reply.code(403).send();
    if (allowed.test(url.pathname) || (request.method === 'POST' && preview.test(url.pathname))) {
      if (request.method !== 'GET' && request.method !== 'POST') return reply.code(405).send();
      const target = new URL(url.pathname + url.search, backendOrigin);
      const headers = new Headers();
      for (const name of ['authorization', 'origin']) {
        const value = request.headers[name];
        if (typeof value === 'string') headers.set(name, value);
      }
      if (request.method === 'POST') headers.set('Content-Type', 'application/json');
      const upstream = await fetch(target, { method: request.method, headers, redirect: 'error',
        signal: AbortSignal.timeout(3000), body: request.method === 'POST' ? JSON.stringify(request.body ?? {}) : undefined });
      reply.header('Cache-Control', 'no-store');
      const contentType = upstream.headers.get('content-type');
      if (contentType) reply.header('Content-Type', contentType);
      return reply.code(upstream.status).send(upstream.body ? Buffer.from(await upstream.arrayBuffer()) : undefined);
    }
    if (request.method !== 'GET' || /^\/(?:api|auth\/v1)(?:\/|$)/.test(url.pathname)) return reply.code(404).send();
    const asset = url.pathname.match(/^\/assets\/([a-zA-Z0-9_.-]+\.(?:js|css|svg|png|woff2))$/)?.[1];
    if (asset && assets.has(asset)) {
      const types: Record<string, string> = { js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml',
        png: 'image/png', woff2: 'font/woff2' };
      return reply.type(types[asset.split('.').at(-1)!]).send(await readFile(join(dist, 'assets', asset)));
    }
    return reply.type('text/html').send(appShell);
  });
  return app;
}

async function credential(name: string) {
  const directory = process.env.CREDENTIALS_DIRECTORY;
  if (!directory || !directory.startsWith('/')) throw new Error('Systemd credential directory required');
  return readFile(join(directory, name));
}

async function main() {
  const mode = process.argv[2];
  if (process.env.TRACK_B_ENVIRONMENT !== 'track-b-mvp-private' ||
    !['backend', 'portal', 'mcp', 'seed'].includes(mode)) throw new Error('Private stage configuration required');
  let app: FastifyInstance;
  if (mode === 'backend') {
    app = await stageBackend((await credential('portal-identities')).toString().trim().split('\n'));
  } else if (mode === 'portal') {
    app = await stagePortal('/srv/atoz-track-b-mvp/current/frontend/dist');
  } else {
    const pool = new pg.Pool({
      host: '/srv/atoz-track-b-mvp/run/postgres', database: 'atoz_track_b_mvp',
      user: 'track_b_runtime', port: 5432, password: () => Promise.reject(new Error('Stage requires peer authentication')),
      max: 4, connectionTimeoutMillis: 1500, statement_timeout: 2000,
      idle_in_transaction_session_timeout: 3000,
    });
    pool.on('error', () => console.error('Stage database idle connection ended'));
    const key = await credential('vault-key');
    const repository = new StageRepository(pool, key);
    await repository.verifyRole();
    if (mode === 'seed') {
      try { for (const owner of stageOwners) await repository.seed(owner); }
      finally { await pool.end(); key.fill(0); }
      return;
    }
    app = stageMcp(repository, (await credential('mcp-identities')).toString().trim().split('\n'));
    app.addHook('onClose', async () => { await pool.end(); key.fill(0); });
  }
  for (const signal of ['SIGTERM', 'SIGINT'] as const) process.once(signal, () => { void app.close(); });
  await app.listen({ host: loopback, port: ports[mode as keyof typeof ports] });
}

if (process.argv[1]?.endsWith('/track-b-stage/server.js')) {
  void main().catch(() => { console.error('Track B stage startup failed'); process.exit(1); });
}
