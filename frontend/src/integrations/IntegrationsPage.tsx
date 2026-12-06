import { useEffect, useState } from "react";
import { useAuth } from "../auth/useAuth";
import { workspaceRequest } from "../workspace/api";
import { AdminIntegrationPanel, CustomerIntegrationPanel, type Integration } from "./IntegrationPanels";

type Asset = { id: string; kind: string; label: string };
type Connection = {
  stage: string; revision: number; expiresAt: number | null; assets: Asset[];
  selected: string[]; scopes: string[]; billing: string; remoteRevocation: string | null;
  audit: { at: number; event: string }[];
};
type Preview = {
  mode: "fixture";
  website?: { assetId: string; origin: string; revision: number; selected: boolean };
  providers: { provider: string; connection: Connection | null; outcome: string | null }[];
  support: { stage: string; revision: number; expiresAt: number | null; audit: { at: number; state: string }[] } | null;
};
type Payload = {
  integrations: Integration[]; preview: Preview | null;
  authorizedPreviewSupport?: { id: string; area: string; expiresAt: number }[];
  billing: { name: string; owner: string; usage: null }[];
};
type Action = { action: string; provider?: string; revision?: number; assets?: string[] };
type Run = (action: Action) => void;

const names: Record<string, string> = {
  googleAds: "Google Ads", analytics: "Google Analytics 4", searchConsole: "Google Search Console", business: "Google Business Profile",
};
const stages: Record<string, string> = {
  sign_in: "Authorization pending", exchanging: "Authorizing", select_assets: "Select business assets",
  connected: "Connected in preview", disconnected: "Disconnected in preview", expired: "Credentials expired",
  refreshing: "Refreshing", reauthorize: "Reauthorization required",
};
const outcomes: Record<string, string> = {
  permission_denied: "Permissions were denied in the preview.",
  callback_failed: "The simulated callback failed. Reconnect to try again.",
  provider_unavailable: "The simulated provider is unavailable.",
};
const button = "button secondary";

function AssetPicker({ connection, busy, save }: { connection: Connection; busy: boolean; save: (assets: string[]) => void }) {
  const [selected, setSelected] = useState(connection.selected);
  return <fieldset disabled={busy}>
    <legend>Business assets</legend>
    {connection.assets.length === 0 && <p>No assets are available for this connection.</p>}
    {connection.assets.map(asset => <label key={asset.id} className="integration-asset">
      <input type="checkbox" checked={selected.includes(asset.id)} onChange={event => {
        setSelected(event.target.checked ? [...selected, asset.id] : selected.filter(id => id !== asset.id));
      }} /> {asset.label} ({asset.kind})
    </label>)}
    <button type="button" className={button} disabled={!selected.length || selected.length > 25} onClick={() => save(selected)}>Save selected assets</button>
  </fieldset>;
}

function FixturePreview({ preview, busy, run }: { preview: Preview; busy: boolean; run: Run }) {
  const support = preview.support;
  return <section className="panel dashboard-panel" aria-label="Fixture onboarding preview">
    <h2>Fixture onboarding preview</h2>
    <p>These scenarios use synthetic accounts and assets. They do not sign in to Google or incur charges.</p>
    <div className="integration-grid">
      {preview.providers.map(({ provider, connection, outcome }) => {
        const stage = connection?.stage ?? "disconnected";
        const send = (action: string, assets?: string[]) => run({ action, provider, revision: connection?.revision ?? 0, assets });
        return <article key={provider} className="module-card">
          <h3>{names[provider]}</h3>
          <p role="status">{stages[stage] ?? "Unavailable"}</p>
          {outcome && <p role="alert">{outcomes[outcome] ?? "Preview action unavailable."}</p>}
          {["disconnected", "reauthorize"].includes(stage) && <button className={button} disabled={busy} onClick={() => send("connect")}>
            {connection ? "Reconnect preview" : "Connect preview"}</button>}
          {stage === "sign_in" && <div className="integration-actions">
            <button className={button} disabled={busy} onClick={() => send("approve")}>Simulate sign-in and approve</button>
            <button className={button} disabled={busy} onClick={() => send("deny")}>Deny permissions</button>
            <button className={button} disabled={busy} onClick={() => send("callback_failure")}>Simulate callback failure</button>
            <button className={button} disabled={busy} onClick={() => send("unavailable")}>Simulate provider outage</button>
          </div>}
          {connection && ["select_assets", "connected"].includes(stage) &&
            <AssetPicker key={connection.revision} connection={connection} busy={busy} save={ids => send("select", ids)} />}
          {connection?.scopes.length ? <details><summary>Granted preview permissions</summary>
            <ul>{connection.scopes.map(scope => <li key={scope}>{scope}</li>)}</ul></details> : null}
          {stage === "connected" && <button className={button} disabled={busy} onClick={() => send("expire")}>Simulate expiry</button>}
          {stage === "expired" && <button className={button} disabled={busy} onClick={() => send("refresh")}>Refresh preview credentials</button>}
          {connection && stage !== "disconnected" &&
            <button className={button} disabled={busy} onClick={() => send("disconnect")}>Disconnect preview</button>}
          {connection?.remoteRevocation && <p>Preview revocation: {connection.remoteRevocation}</p>}
          {connection?.audit.length ? <p>Last preview activity: {new Date(connection.audit.at(-1)!.at).toLocaleString()}</p> : null}
        </article>;
      })}
    </div>
    {preview.website && <section>
      <h3>Authorized website preview</h3>
      <p>{preview.website.origin} · {preview.website.selected ? "Selected for the preview" : "Available to select"}</p>
      <button className={button} disabled={busy} onClick={() => {
        const site = preview.website!;
        run({ action: "select_website", revision: site.revision, assets: site.selected ? [] : [site.assetId] });
      }}>{preview.website.selected ? "Remove preview website" : "Select preview website"}</button>
    </section>}
    <h3>Technical setup support</h3>
    {support && <p role="status">Preview request: {support.stage}{support.expiresAt ? ` · Access until ${new Date(support.expiresAt).toLocaleString()}` : ""}</p>}
    {(!support || ["completed", "revoked"].includes(support.stage)) &&
      <button className={button} disabled={busy} onClick={() => run({ action: "request_support" })}>Request preview support</button>}
    {support?.stage === "requested" &&
      <button className={button} disabled={busy} onClick={() => run({ action: "authorize_support", revision: support.revision })}>Authorize 15-minute setup access</button>}
    {support && ["requested", "authorized"].includes(support.stage) &&
      <button className={button} disabled={busy} onClick={() => run({ action: "revoke_support", revision: support.revision })}>Revoke preview support</button>}
    {support?.stage === "authorized" &&
      <button className={button} disabled={busy} onClick={() => run({ action: "complete_support", revision: support.revision })}>Verify preview setup complete</button>}
    {support?.audit.length ? <details><summary>Support audit history</summary>
      <ul>{support.audit.map(({ at, state }, index) => <li key={index}>{state} · {new Date(at).toLocaleString()}</li>)}</ul></details> : null}
  </section>;
}

function Portal({ path, token, admin }: { path: string; token: string; admin: boolean }) {
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    document.title = (admin ? "Integration registry" : "Integrations") + " · A2Z GrowthSuite";
    const abort = new AbortController();
    void workspaceRequest<Payload>(path, token, abort.signal)
      .then(result => { if (!abort.signal.aborted) setData(result); })
      .catch(() => { if (!abort.signal.aborted) setError("Integration information is unavailable."); });
    return () => abort.abort();
  }, [admin, path, token, reload]);
  async function run(action: Action) {
    setBusy(true); setError("");
    try {
      const result = await workspaceRequest<{ preview: Preview }>(path + "/preview", token, undefined, action);
      setData(previous => previous && ({ ...previous, preview: result.preview }));
    } catch {
      setError("Preview action could not be completed. Current status has been requested.");
      setReload(value => value + 1);
    } finally { setBusy(false); }
  }
  return <div className="page-stack">
    <header className="page-header"><div><h1>{admin ? "Provider integrations" : "Manage integrations"}</h1>
      <p>{admin ? "Review provider approvals, configuration and release readiness." : "Review connection requirements and authorized business assets."}</p></div></header>
    {error && <p className="alert error" role="alert">{error}</p>}
    {!data && !error && <p role="status">Loading integrations…</p>}
    {data && (admin ? <>
      <AdminIntegrationPanel integrations={data.integrations} />
      <section className="panel dashboard-panel"><h2>Authorized setup support</h2>
        {data.authorizedPreviewSupport?.length ? <ul>{data.authorizedPreviewSupport.map(ticket =>
          <li key={ticket.id}>Preview {ticket.area} access until {new Date(ticket.expiresAt).toLocaleString()}</li>)}</ul>
          : <p>No setup requests are visible to this account.</p>}
      </section>
    </> : <>
      <CustomerIntegrationPanel integrations={data.integrations} />
      {data.preview?.mode === "fixture" && <FixturePreview preview={data.preview} busy={busy} run={action => { void run(action); }} />}
      <section className="panel dashboard-panel"><h2>Billing ownership</h2>
        <dl>{data.billing.map(item => <div key={item.name}><dt>{item.name}</dt><dd>{item.owner}</dd></div>)}</dl>
        <p>Live usage and charges are unavailable.</p>
      </section>
    </>)}
  </div>;
}

export function CustomerIntegrationsPage() {
  const { user, session } = useAuth();
  return user && session ? <Portal key={session.access_token} path={`/workspaces/${encodeURIComponent(user.id)}/integrations`}
    token={session.access_token} admin={false} /> : null;
}
export function AdminIntegrationsPage() {
  const { session } = useAuth();
  return session ? <Portal key={session.access_token} path="/admin/integrations" token={session.access_token} admin /> : null;
}
