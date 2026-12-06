import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { createAuthenticate } from '../auth/authenticate.js';
import { fixtureOwner } from '../growth-integrations/fixtures.js';

export const secondOwner = 'fad5613a-7f68-482f-9952-acdd14849eb0';
export const stageAdmin = '5a455f31-5ce6-430f-95ca-20da5517af2d';
export const portalOrigin = 'http://127.0.0.1:43124';
const lifetime = 3600;
const digest = (value: string) => createHash('sha256').update(value).digest();
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const portalUsers = [
  { id: fixtureOwner.id, email: 'customer@stage.example.test', role: 'owner' },
  { id: secondOwner, email: 'customer-two@stage.example.test', role: 'owner' },
  { id: stageAdmin, email: 'admin@stage.example.test', role: 'admin' },
] as const;

export function registerStageAuth(app: FastifyInstance, secrets: readonly string[]) {
  if (secrets.length !== portalUsers.length || new Set(secrets).size !== secrets.length ||
    secrets.some(secret => !tokenPattern.test(secret))) throw new Error('Invalid stage portal credentials');
  const users = portalUsers.map(({ id, email, role }) => ({
    id, email, role: 'authenticated', aud: 'authenticated', app_metadata: { role },
    user_metadata: {}, created_at: '2026-12-06T00:00:00.000Z',
  }));
  const passwords = secrets.map(digest);
  const sessions = new Map<string, { user: typeof users[number]; expires: number }>();
  const get = (token: string | undefined) => {
    if (!token || !tokenPattern.test(token)) return null;
    const key = digest(token).toString('hex');
    const session = sessions.get(key);
    if (!session || session.expires <= Date.now()) { sessions.delete(key); return null; }
    return { key, ...session };
  };
  const authenticate = createAuthenticate(async token => {
    const session = get(token);
    return { data: { user: session?.user ?? null }, error: null };
  });
  const bearer = (header: string | undefined) => header?.match(/^Bearer (\S+)$/i)?.[1];
  const allowedOrigin = (origin: string | undefined) => !origin || origin === portalOrigin;
  app.post('/auth/v1/token', { bodyLimit: 2048 }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    if (!allowedOrigin(request.headers.origin)) return reply.code(403).send({ msg: 'Origin denied' });
    const body = request.body as { email?: unknown; password?: unknown } | undefined;
    if ((request.query as { grant_type?: string }).grant_type !== 'password' ||
      typeof body?.email !== 'string' || typeof body.password !== 'string' || !tokenPattern.test(body.password)) {
      return reply.code(400).send({ msg: 'Invalid sign-in' });
    }
    const candidate = digest(body.password);
    const user = users.find((user, index) => timingSafeEqual(candidate, passwords[index]) && user.email === body.email);
    if (!user) return reply.code(401).send({ msg: 'Invalid sign-in' });
    for (const [key, session] of sessions) {
      if (session.expires <= Date.now() || session.user.id === user.id) sessions.delete(key);
    }
    const access = randomBytes(32).toString('base64url');
    const expires = Date.now() + lifetime * 1000;
    sessions.set(digest(access).toString('hex'), { user, expires });
    return { access_token: access, token_type: 'bearer', expires_in: lifetime,
      refresh_token: randomBytes(32).toString('base64url'), user };
  });
  app.get('/auth/v1/user', async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const session = allowedOrigin(request.headers.origin) && get(bearer(request.headers.authorization));
    return session ? session.user : reply.code(401).send({ msg: 'Invalid or expired session' });
  });
  app.post('/auth/v1/logout', async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    if (!allowedOrigin(request.headers.origin)) return reply.code(403).send({ msg: 'Origin denied' });
    const session = get(bearer(request.headers.authorization));
    if (session) sessions.delete(session.key);
    return reply.code(204).send();
  });
  return authenticate;
}
