import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import type { PoolClient } from 'pg';
import { describeTool, isToolName, type ToolName } from '../growth-integrations/catalog.js';
import type { GrantStore, IntegrationGrant } from '../growth-integrations/grants.js';
import { openAdsEnvelope, sealAdsEnvelope } from '../growth-integrations/tenant-google-ads.js';

const schema = 'growth_integrations_private';
const providers = { M02: 'seo', M03: 'business', M04: 'analytics', M05: 'googleAds', M06: 'searchConsole' } as const;
const keyId = 'track-b-mvp/vault/credential-envelope/v1';
const connectionLifetime = 3600_000 * 24 * 30;
const stageScope = 'synthetic.fixture.read';

export const fixtureAssets: Record<ToolName, string> = {
  'seo.audit': 'website', 'seo.pageSpeed': 'website',
  'searchConsole.sites': 'google', 'searchConsole.performance': 'search',
  'analytics.accounts': 'google', 'analytics.properties': 'analytics', 'analytics.report': 'ga4',
  'business.accounts': 'google', 'business.locations': 'business', 'business.profile': 'location-one',
  'business.reviews': 'location-one', 'business.performance': 'location-one',
  'business.replyDraft': 'location-one', 'business.postDraft': 'location-one',
  'googleAds.accounts': 'google', 'googleAds.campaignReport': 'ads', 'googleAds.searchTerms': 'ads',
  'googleAds.adCopyDraft': 'ads', 'googleAds.campaignDraft': 'ads',
};

type Module = IntegrationGrant['module'];
type Binding = { owner: string; connection: string; ref: string; revision: number };
type Lease = Binding & { lease: string };

export class StageRepository implements GrantStore {
  constructor(private readonly db: pg.Pool, private readonly key: Buffer) {
    if (key.length !== 32) throw new Error('Invalid stage envelope key');
  }

  async verifyRole() {
    const { rows: [role] } = await this.db.query(`
      select current_database() as db, current_user as identity, rolsuper, rolbypassrls,
        has_schema_privilege(current_user, '${schema}', 'CREATE') as schema_create
      from pg_roles where rolname=current_user`);
    if (role?.db !== 'atoz_track_b_mvp' || role.identity !== 'track_b_runtime' ||
      role.rolsuper || role.rolbypassrls || role.schema_create) throw new Error('Invalid stage database role');
  }

  private async transaction<T>(owner: string, run: (db: PoolClient) => Promise<T>) {
    const db = await this.db.connect();
    let discard = false;
    try {
      await db.query('begin');
      await db.query("select set_config('track_b.owner', $1, true)", [owner]);
      const result = await run(db);
      await db.query('commit');
      return result;
    } catch (error) {
      try { await db.query('rollback'); } catch { discard = true; }
      throw error;
    } finally {
      db.release(discard);
    }
  }

  private seal(binding: Binding, value: string) {
    return Buffer.from(JSON.stringify(sealAdsEnvelope(this.key, binding.owner, binding.connection,
      `stage:${binding.ref}:${binding.revision}`, { value })));
  }

  private async writeEnvelope(db: PoolClient, binding: Binding, value: string) {
    await db.query(`insert into ${schema}.credential_envelopes
      (owner_id,connection_id,credential_ref,credential_revision,key_id,envelope) values ($1,$2,$3,$4,$5,$6)`,
      [binding.owner, binding.connection, binding.ref, binding.revision, keyId, this.seal(binding, value)]);
  }

  private async audit(db: PoolClient, binding: Binding, event: 'connected' | 'revoked') {
    await db.query(`insert into ${schema}.audit_events (owner_id,subject_id,revision,actor_id,event)
      values ($1,$2,$3,$1,$4)`, [binding.owner, binding.connection, binding.revision, event]);
  }

  async seed(owner: string) {
    await this.transaction(owner, async db => {
      for (const module of Object.keys(providers) as Module[]) {
        const provider = providers[module];
        const binding = { owner, connection: randomUUID(), ref: randomUUID(), revision: 1 };
        const result = await db.query(`insert into ${schema}.connections
          (owner_id,connection_id,provider,provider_account_id,revision,stage,billing_evidence,scopes,credential_ref,expires_at)
          values ($1,$2,$3,$4,1,'connected',$5,$6,$7,$8) on conflict (owner_id,provider) do nothing`,
          [owner, binding.connection, provider, 'synthetic-' + provider,
            provider === 'googleAds' ? 'customer_verified' : 'nonbillable_verified', [stageScope], binding.ref,
            new Date(Date.now() + connectionLifetime)]);
        if (!result.rowCount) continue;
        await this.writeEnvelope(db, binding, 'synthetic-fixture');
        const assets = new Map<string, ToolName[]>();
        for (const [tool, asset] of Object.entries(fixtureAssets)) {
          if (isToolName(tool) && describeTool(tool).module === module)
            assets.set(asset, [...(assets.get(asset) ?? []), tool]);
        }
        for (const [asset, permissions] of assets) {
          await db.query(`insert into ${schema}.asset_grants
            (owner_id,connection_id,asset_key,asset_kind,granted_revision,permissions) values ($1,$2,$3,$4,1,$5)`,
            [owner, binding.connection, asset, describeTool(permissions[0]).assetKind, permissions]);
        }
        await this.audit(db, binding, 'connected');
      }
    });
  }

  async load(workspaceId: string, module: Module, assetId: string): Promise<IntegrationGrant | null> {
    return this.transaction(workspaceId, async db => {
      const { rows: [row] } = await db.query(`select c.*, a.asset_kind, a.permissions
        from ${schema}.connections c join ${schema}.asset_grants a using (owner_id,connection_id)
        where c.owner_id=$1 and c.provider=$2 and a.asset_key=$3 and a.granted_revision=c.revision
          and c.stage='connected' and c.expires_at>now() and c.scopes=array[$4]::text[]`,
      [workspaceId, providers[module], assetId, stageScope]);
      if (!row) return null;
      return { workspaceId, ownerId: row.owner_id, module, providerAccountId: row.provider_account_id,
        ownershipVerified: true, assetId, assetKind: row.asset_kind, credentialRef: row.credential_ref,
        revision: Number(row.revision), permissions: row.permissions.filter(isToolName),
        expiresAt: row.expires_at.getTime(), state: 'active' };
    });
  }

  async revoke(grant: IntegrationGrant) {
    if (grant.ownerId !== grant.workspaceId) return false;
    return this.transaction(grant.ownerId, async db => {
      const { rows: [row] } = await db.query(`update ${schema}.connections
        set revision=revision+1, stage='disconnected', credential_ref=null, expires_at=null
        where owner_id=$1 and provider=$2 and revision=$3 and stage='connected' and credential_ref=$4
        returning connection_id,revision`, [grant.ownerId, providers[grant.module], grant.revision, grant.credentialRef]);
      if (!row) return false;
      await db.query(`delete from ${schema}.refresh_leases where owner_id=$1 and connection_id=$2`, [grant.ownerId, row.connection_id]);
      await this.audit(db, { owner: grant.ownerId, connection: row.connection_id, revision: Number(row.revision), ref: '' }, 'revoked');
      return true;
    });
  }

  async claimRefresh(grant: IntegrationGrant): Promise<Lease | null> {
    if (grant.ownerId !== grant.workspaceId) return null;
    return this.transaction(grant.ownerId, async db => {
      const lease = randomUUID();
      const { rows: [row] } = await db.query(`select connection_id from ${schema}.connections
        where owner_id=$1 and provider=$2 and revision=$3 and credential_ref=$4 and stage='connected' for update`,
      [grant.ownerId, providers[grant.module], grant.revision, grant.credentialRef]);
      if (!row || !grant.credentialRef) return null;
      const result = await db.query(`insert into ${schema}.refresh_leases
        (owner_id,connection_id,connection_revision,lease_id,expires_at)
        values ($1,$2,$3,$4,now()+interval '15 seconds')
        on conflict (owner_id,connection_id) do update set connection_revision=excluded.connection_revision,
          lease_id=excluded.lease_id, expires_at=excluded.expires_at
        where refresh_leases.expires_at<=now()`, [grant.ownerId, row.connection_id, grant.revision, lease]);
      return result.rowCount === 1 ? { owner: grant.ownerId, connection: row.connection_id,
        ref: grant.credentialRef, revision: grant.revision, lease } : null;
    });
  }

  async completeRefresh(previous: Lease) {
    return this.transaction(previous.owner, async db => {
      const { rows: [row] } = await db.query(`select e.envelope from ${schema}.connections c
        join ${schema}.refresh_leases l using (owner_id,connection_id)
        join ${schema}.credential_envelopes e using (owner_id,connection_id,credential_ref)
        where c.owner_id=$1 and c.connection_id=$2 and c.revision=$3 and c.credential_ref=$4
          and l.lease_id=$5 and l.connection_revision=c.revision and l.expires_at>now() and c.stage='connected'
          and e.key_id=$6 and e.credential_revision=c.revision for update of c,l`,
      [previous.owner, previous.connection, previous.revision, previous.ref, previous.lease, keyId]);
      if (!row) return false;
      const opened = openAdsEnvelope(this.key, previous.owner, previous.connection,
        `stage:${previous.ref}:${previous.revision}`, JSON.parse(row.envelope.toString())) as { value: string };
      const next = { ...previous, revision: previous.revision + 1, ref: randomUUID() };
      await this.writeEnvelope(db, next, opened.value);
      await db.query(`update ${schema}.connections set revision=$3, credential_ref=$4, expires_at=$5
        where owner_id=$1 and connection_id=$2`, [next.owner, next.connection, next.revision, next.ref,
        new Date(Date.now() + connectionLifetime)]);
      await db.query(`update ${schema}.asset_grants set granted_revision=$3
        where owner_id=$1 and connection_id=$2 and granted_revision=$4`,
      [next.owner, next.connection, next.revision, previous.revision]);
      await db.query(`delete from ${schema}.refresh_leases where owner_id=$1 and connection_id=$2`, [next.owner, next.connection]);
      await this.audit(db, next, 'connected');
      return true;
    });
  }
}
