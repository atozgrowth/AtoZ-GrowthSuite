import type { FastifyInstance, FastifyReply } from 'fastify';
import type { AuthenticatedRequest, authenticate } from '../auth/authenticate.js';
import { billingCategories, workspaceIntegrationCatalog } from './portal.js';
import type { createPortalPreview, PreviewAction } from './portal-preview.js';

type Preview = ReturnType<typeof createPortalPreview>;
const actions: PreviewAction['action'][] = ['connect', 'approve', 'deny', 'callback_failure', 'unavailable', 'select',
  'expire', 'refresh', 'disconnect', 'select_website', 'request_support', 'authorize_support', 'complete_support', 'revoke_support'];

export async function registerIntegrationPortalRoutes(app: FastifyInstance, auth: typeof authenticate, preview?: Preview) {
  const workspace = '/api/workspaces/:workspaceId/integrations';
  const owner = (request: AuthenticatedRequest) =>
    request.user?.id === (request.params as { workspaceId: string }).workspaceId ? request.user.id : null;
  const denied = (reply: FastifyReply) => reply.code(403).send({ success: false, message: 'Integration workspace unavailable.' });
  const catalog = () => ({ integrations: workspaceIntegrationCatalog(), billing: billingCategories });

  app.get(workspace, { preHandler: auth }, async (request: AuthenticatedRequest, reply) => {
    const userId = owner(request);
    if (!userId) return denied(reply);
    return reply.header('Cache-Control', 'no-store').send({ ...catalog(), preview: preview?.get(userId)?.snapshot() ?? null });
  });

  app.get('/api/admin/integrations', { preHandler: auth }, async (request: AuthenticatedRequest, reply) => {
    if (request.user?.app_metadata?.role !== 'admin') return denied(reply);
    return reply.header('Cache-Control', 'no-store').send({ ...catalog(), preview: null,
      readiness: 'offline_only', support: 'scoped_owner_authorization_required',
      authorizedPreviewSupport: preview?.supportFor(request.user.id) ?? [] });
  });

  if (!preview) return;
  app.addHook('onClose', async () => preview.close());
  app.post(workspace + '/preview', { preHandler: auth, bodyLimit: 4096 }, async (request: AuthenticatedRequest, reply) => {
    const userId = owner(request);
    const fixture = userId ? preview.get(userId) : null;
    if (!fixture) return denied(reply);
    const body = request.body;
    if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).some(key => !['action', 'provider', 'revision', 'assets'].includes(key))) {
      return reply.code(400).send({ message: 'Invalid preview action.' });
    }
    const action = body as PreviewAction;
    if (!actions.includes(action.action) ||
      (action.revision !== undefined && (!Number.isSafeInteger(action.revision) || action.revision < 0)) ||
      (action.assets !== undefined && (!Array.isArray(action.assets) || action.assets.length > 25 ||
        !action.assets.every(id => typeof id === 'string' && id.length > 0 && id.length <= 200)))) {
      return reply.code(400).send({ message: 'Invalid preview action.' });
    }
    try {
      const ok = await fixture.act(action);
      return reply.header('Cache-Control', 'no-store').code(ok ? 200 : 409).send({ preview: fixture.snapshot() });
    } catch { return reply.code(503).send({ message: 'Preview unavailable.' }); }
  });
}
