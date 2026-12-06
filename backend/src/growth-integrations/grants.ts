import { describeTool, isToolName, type AssetKind, type ToolName } from './catalog.js';

export type IntegrationActor = { userId: string; role: 'owner' | 'member' | 'admin' };
export type IntegrationGrant = {
  workspaceId: string;
  ownerId: string;
  module: ReturnType<typeof describeTool>['module'];
  providerAccountId: string;
  ownershipVerified: boolean;
  assetId: string;
  assetKind: AssetKind;
  credentialRef: string | null;
  revision: number;
  permissions: readonly ToolName[];
  expiresAt: number;
  state: 'active' | 'revoked';
};

export interface GrantStore {
  load(workspaceId: string, module: IntegrationGrant['module'], assetId: string): Promise<IntegrationGrant | null>;
  /** Atomic revision check, increment, permission removal and credential detachment. */
  revoke(binding: IntegrationGrant): Promise<boolean>;
}

function validGrant(grant: IntegrationGrant, workspaceId: string, module: IntegrationGrant['module'], assetId: string) {
  return grant.workspaceId === workspaceId && grant.ownerId === workspaceId && grant.module === module &&
    grant.assetId === assetId && grant.ownershipVerified === true && grant.providerAccountId.length > 0 &&
    grant.state === 'active' && Number.isSafeInteger(grant.revision) && grant.revision > 0 &&
    Number.isSafeInteger(grant.expiresAt) && grant.expiresAt > Date.now();
}

export async function authorizeGrant(store: GrantStore, actor: IntegrationActor, workspaceId: string,
  tool: ToolName, assetId: string) {
  if (actor.role !== 'owner' || actor.userId !== workspaceId) return null;
  const definition = describeTool(tool);
  const grant = await store.load(workspaceId, definition.module, assetId);
  return grant && validGrant(grant, workspaceId, definition.module, assetId) &&
    grant.assetKind === definition.assetKind && grant.permissions.includes(tool) ? grant : null;
}

export function sameGrant(before: IntegrationGrant, after: IntegrationGrant | null) {
  return after !== null && before.revision === after.revision &&
    before.providerAccountId === after.providerAccountId && before.credentialRef === after.credentialRef;
}

export async function disconnectGrant(store: GrantStore, actor: IntegrationActor, workspaceId: string,
  module: IntegrationGrant['module'], assetId: string, revision: number) {
  if (actor.role !== 'owner' || actor.userId !== workspaceId) return false;
  const current = await store.load(workspaceId, module, assetId);
  // Expired connections can still be disconnected.
  return Boolean(current && current.workspaceId === workspaceId && current.ownerId === actor.userId &&
    current.module === module && current.assetId === assetId && current.state === 'active' &&
    current.revision === revision && await store.revoke(current));
}

type CredentialRotation = Pick<IntegrationGrant, 'permissions' | 'credentialRef' | 'expiresAt'>;
export interface GrantLifecycleStore extends GrantStore {
  /** Atomically supersedes the prior revision. The new reference is owned by this binding. */
  replace(binding: IntegrationGrant, replacement: CredentialRotation): Promise<boolean>;
}

/** Replacement input must come from the server's provider verification and credential vault. */
export async function rotateGrant(store: GrantLifecycleStore, actor: IntegrationActor, binding: IntegrationGrant,
  replacement: CredentialRotation) {
  if (actor.role !== 'owner' || actor.userId !== binding.workspaceId ||
    !validGrant(binding, binding.workspaceId, binding.module, binding.assetId)) return false;
  const current = await store.load(binding.workspaceId, binding.module, binding.assetId);
  if (!current || !validGrant(current, binding.workspaceId, binding.module, binding.assetId) || !sameGrant(binding, current)) return false;
  if (!Number.isSafeInteger(replacement.expiresAt) || replacement.expiresAt <= Date.now() ||
    (replacement.credentialRef !== null && !/^fixture-ref-[a-z0-9-]{1,64}$/i.test(replacement.credentialRef)) ||
    (current.credentialRef !== null && replacement.credentialRef === null) ||
    replacement.permissions.length === 0 || new Set(replacement.permissions).size !== replacement.permissions.length ||
    !replacement.permissions.every(name => isToolName(name) && current.permissions.includes(name) &&
      describeTool(name).module === current.module && describeTool(name).assetKind === current.assetKind)) return false;
  return store.replace(current, { ...replacement, permissions: [...replacement.permissions] });
}

const key = (value: Pick<IntegrationGrant, 'workspaceId' | 'module' | 'assetId'>) =>
  JSON.stringify([value.workspaceId, value.module, value.assetId]);

/** In-memory contract double. Replace with a server-owned transactional repository for deployment. */
export class FixtureGrantStore implements GrantLifecycleStore {
  private readonly records = new Map<string, IntegrationGrant>();

  constructor(grants: readonly IntegrationGrant[]) {
    for (const grant of structuredClone(grants)) {
      const id = key(grant);
      if (this.records.has(id)) throw new Error('Duplicate fixture grant');
      this.records.set(id, grant);
    }
  }

  async load(workspaceId: string, module: IntegrationGrant['module'], assetId: string) {
    return structuredClone(this.records.get(key({ workspaceId, module, assetId })) ?? null);
  }

  async replace(binding: IntegrationGrant, replacement: CredentialRotation) {
    const id = key(binding);
    const current = this.records.get(id);
    if (!current || !validGrant(current, binding.workspaceId, binding.module, binding.assetId) ||
      !sameGrant(binding, current) || !Number.isSafeInteger(current.revision + 1)) return false;
    this.records.set(id, { ...current, ...structuredClone(replacement), revision: current.revision + 1 });
    return true;
  }

  async revoke(binding: IntegrationGrant) {
    const id = key(binding);
    const current = this.records.get(id);
    if (!current || current.ownerId !== binding.ownerId || current.state !== 'active' || current.revision !== binding.revision ||
      !Number.isSafeInteger(current.revision + 1)) return false;
    this.records.set(id, { ...current, revision: current.revision + 1, state: 'revoked', permissions: [], credentialRef: null });
    return true;
  }
}
