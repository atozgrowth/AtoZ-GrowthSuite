import { randomUUID } from 'node:crypto';
import type { ConnectionStore } from './connection-store.js';
import type { IntegrationActor } from './grants.js';
import { personalOwner } from './provider-connections.js';

type Area = 'setup' | 'billing' | 'permissions';
type Stage = 'requested' | 'authorized' | 'completed' | 'revoked';
type Support = {
  id: string; revision: number; area: Area; stage: Stage; staffId?: string; expiresAt?: number;
  audit: { at: number; by: string; state: Stage }[];
};
const idPattern = /^[0-9a-f-]{36}$/i;

/** Fixture support grants reveal only a scoped setup ticket, with no impersonation or credential access. */
export class FixtureSupportGrants {
  constructor(private readonly store: ConnectionStore) {}

  request(owner: IntegrationActor, tenant: string, area: Area) {
    if (!personalOwner(owner, tenant) || !['setup', 'billing', 'permissions'].includes(area)) return null;
    const id = randomUUID();
    const ticket: Support = { id, revision: 1, stage: 'requested', area,
      audit: [{ at: Date.now(), by: owner.userId, state: 'requested' }] };
    return this.store.compareAndSet(tenant, 'support:' + id, 0, ticket) ? ticket : null;
  }

  private update(actor: IntegrationActor, tenant: string, id: string, revision: number,
    changes: Omit<Partial<Support>, 'id' | 'revision' | 'audit'> & { stage: Stage }) {
    const prior = this.store.read<Support>(tenant, 'support:' + id);
    if (!prior || prior.revision !== revision || prior.stage === 'revoked' || prior.stage === 'completed' ||
      (changes.stage === 'authorized' && prior.stage !== 'requested')) return null;
    const next = { ...prior, ...changes, revision: revision + 1,
      audit: [...prior.audit, { at: Date.now(), by: actor.userId, state: changes.stage }] };
    return this.store.compareAndSet(tenant, 'support:' + id, revision, next) ? next : null;
  }

  authorize(owner: IntegrationActor, tenant: string, id: string, revision: number, staff: IntegrationActor, durationMs: number) {
    if (!personalOwner(owner, tenant) || !idPattern.test(id) || staff.role !== 'admin' || !idPattern.test(staff.userId) ||
      !Number.isSafeInteger(durationMs) || durationMs < 1 || durationMs > 3600000) return null;
    return this.update(owner, tenant, id, revision, { stage: 'authorized', staffId: staff.userId, expiresAt: Date.now() + durationMs });
  }

  read(staff: IntegrationActor, tenant: string, id: string) {
    if (staff.role !== 'admin' || !idPattern.test(id)) return null;
    const record = this.store.read<Support>(tenant, 'support:' + id);
    if (!record || record.stage !== 'authorized' || record.staffId !== staff.userId ||
      !record.expiresAt || record.expiresAt <= Date.now()) return null;
    return { id, area: record.area, expiresAt: record.expiresAt };
  }

  end(owner: IntegrationActor, tenant: string, id: string, revision: number, completed = false) {
    if (!personalOwner(owner, tenant) || !idPattern.test(id)) return null;
    return this.update(owner, tenant, id, revision, { stage: completed ? 'completed' : 'revoked', staffId: undefined, expiresAt: undefined });
  }
}
