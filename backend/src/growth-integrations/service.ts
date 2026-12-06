import { randomUUID } from 'node:crypto';
import type { VerifiedUser } from '../auth/authenticate.js';
import { describeTool, isToolName, type AssetKind, type ToolName } from './catalog.js';

type Cell = string | number | null;
export type Report = { columns: string[]; rows: Cell[][]; recommendations: string[] };
export type Status = 'completed' | 'denied' | 'unavailable' | 'invalid_input' | 'rate_limited' | 'timed_out';
export type Receipt = {
  id: string; tool?: ToolName; status: Status; attempts: number;
  durationMs: number; mode: 'fixture'; verified: boolean;
};
export type FixtureAsset = {
  id: string;
  kind: AssetKind;
  permissions: readonly ToolName[];
  reports?: Partial<Record<ToolName, Report>>;
};
type FixtureWorkspace = { userId: string; assets: readonly FixtureAsset[] };
type Audit = (event: Readonly<Receipt & { workspaceId?: string; assetId?: string }>) => void;
type FixtureRead = (tool: ToolName, asset: Readonly<FixtureAsset>, signal: AbortSignal) => Report | undefined | Promise<Report | undefined>;

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const assetIdPattern = /^[A-Za-z0-9_-]{1,80}$/;

function validateReport(report: Report | undefined): Report {
  if (!report || !Array.isArray(report.columns) || report.columns.length < 1 || report.columns.length > 24 ||
    !report.columns.every(column => typeof column === 'string' && /^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(column)) ||
    new Set(report.columns).size !== report.columns.length ||
    !Array.isArray(report.rows) || report.rows.length > 100 ||
    !report.rows.every(row => Array.isArray(row) && row.length === report.columns.length &&
      row.every(cell => cell === null || (typeof cell === 'number' && Number.isFinite(cell)) ||
        (typeof cell === 'string' && cell.length <= 500))) ||
    !Array.isArray(report.recommendations) || report.recommendations.length > 20 ||
    !report.recommendations.every(code => typeof code === 'string' && /^[a-z][a-z0-9_]{0,79}$/.test(code))) {
    throw new Error('Invalid fixture report');
  }
  // Rebuild the public envelope, excluding arbitrary provider properties.
  const output = { columns: [...report.columns], rows: report.rows.map(row => [...row]), recommendations: [...report.recommendations] };
  if (Buffer.byteLength(JSON.stringify(output)) > 65536) throw new Error('Report exceeds byte limit');
  return output;
}

/** Call only with identity from authenticate and server-owned fixture bindings. No routes or provider clients. */
export class FixtureIntegrations {
  private readonly workspaces = new Map<string, Map<string, FixtureAsset>>();
  private readonly usage = new Map<string, { window: number; attempts: number; inFlight: number }>();
  private readonly revoked = new WeakSet<FixtureAsset>();

  constructor(workspaces: readonly FixtureWorkspace[], private readonly audit: Audit,
    private readonly read: FixtureRead = (tool, asset) => asset.reports?.[tool], private readonly timeoutMs = 9000) {
    if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 9000) throw new Error('Invalid fixture timeout');
    for (const workspace of structuredClone(workspaces)) {
      if (!uuid.test(workspace.userId) || this.workspaces.has(workspace.userId)) throw new Error('Invalid fixture workspace');
      const assets = new Map<string, FixtureAsset>();
      for (const asset of workspace.assets) {
        if (!assetIdPattern.test(asset.id) || assets.has(asset.id)) throw new Error('Invalid fixture asset');
        assets.set(asset.id, asset);
      }
      this.workspaces.set(workspace.userId, assets);
    }
  }

  disconnect(user: VerifiedUser, workspaceId: string, assetId: string) {
    if (user.id !== workspaceId) return false;
    const assets = this.workspaces.get(workspaceId);
    const asset = assets?.get(assetId);
    if (!asset) return false;
    this.revoked.add(asset);
    return assets!.delete(assetId);
  }

  async execute(user: VerifiedUser, workspaceId: string, name: string, input: unknown, grant?: (assetId: string, tool: ToolName) => Promise<boolean>) {
    const id = randomUUID();
    const started = performance.now();
    const tool = isToolName(name) ? name : undefined;
    const owned = user.id === workspaceId && uuid.test(user.id);
    let attempts = 0;
    let verifiedAssetId: string | undefined;
    const finish = (status: Status, report?: Report) => {
      const receipt: Receipt = { id, tool, status, attempts, durationMs: Math.round(performance.now() - started),
        mode: 'fixture', verified: status === 'completed' };
      try {
        this.audit(Object.freeze({ ...receipt, workspaceId: owned ? workspaceId : undefined, assetId: verifiedAssetId }));
      } catch {
        return { receipt: { ...receipt, status: 'unavailable' as const, verified: false } };
      }
      return report ? { receipt, report } : { receipt };
    };
    if (!owned || !tool) return finish('denied');
    if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).join() !== 'assetId') return finish('invalid_input');
    const { assetId } = input as { assetId: unknown };
    if (typeof assetId !== 'string' || !assetIdPattern.test(assetId)) return finish('invalid_input');
    const asset = this.workspaces.get(workspaceId)?.get(assetId);
    const definition = describeTool(tool);
    if (!asset || asset.kind !== definition.assetKind || !asset.permissions.includes(tool)) return finish('denied');
    verifiedAssetId = asset.id;

    const window = Math.floor(Date.now() / 60000);
    const usage = this.usage.get(workspaceId) ?? { window, attempts: 0, inFlight: 0 };
    if (usage.window !== window) Object.assign(usage, { window, attempts: 0 });
    if (usage.attempts >= 12 || usage.inFlight >= 1) return finish('rate_limited');
    this.usage.set(workspaceId, usage);
    usage.attempts++;
    usage.inFlight++;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timedOut = Symbol('timeout');
    const denied = Symbol('denied');
    const expiry = new Promise<typeof timedOut>(resolve => {
      timer = setTimeout(() => { resolve(timedOut); controller.abort(); }, this.timeoutMs);
    });
    // Keep the slot occupied until the adapter settles, even if it ignores cancellation.
    const work = Promise.resolve().then(async () => {
      if (grant && !await grant(asset.id, tool)) return denied;
      if (controller.signal.aborted || this.revoked.has(asset)) return denied;
      attempts++;
      const report = await this.read(tool, structuredClone(asset), controller.signal);
      if (grant && !controller.signal.aborted && !await grant(asset.id, tool)) return denied;
      return report;
    }).finally(() => { usage.inFlight--; });
    try {
      const report = await Promise.race([work, expiry]);
      if (report === timedOut || controller.signal.aborted) return finish('timed_out');
      if (report === denied || this.revoked.has(asset)) return finish('denied');
      return finish('completed', validateReport(report));
    } catch {
      return finish('unavailable');
    } finally {
      clearTimeout(timer);
    }
  }
}
