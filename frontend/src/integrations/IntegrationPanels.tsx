export type Integration = {
  id: string;
  name: string;
  description: string;
  setup: string;
  availability: 'coming_soon';
  connection: 'disconnected';
  readiness: 'fixture_verified';
  capabilities: readonly { id: string; label: string }[];
  providerPermissions: readonly string[];
  externalApproval: 'required' | 'unverified';
  featureEnabled: false;
  providerConfiguration: 'unverified';
  connectionHealth: 'unverified';
  operations: { connect: false; disconnect: false; revoke: false };
  onboarding?: {
    level: 1 | 2 | 3;
    billingOwner: 'customer' | 'unverified';
    approvalGate: string;
    setupComplete: false;
    supportRequest: 'unavailable';
    selectedAssets: readonly string[];
    grantedScopes: readonly string[];
  };
  security?: { credentialStorage: 'offline_fixture'; auditVisibility: 'unavailable'; supportAccess: 'customer_authorization_required' };
  lastVerifiedActivity: null;
  usage: null;
  audit: null;
};

const setupLabels = { 1: 'One-click OAuth', 2: 'Guided technical connection', 3: 'Expert-assisted setup' } as const;

type Props = { integrations: readonly Integration[] };

export function CustomerIntegrationPanel({ integrations }: Props) {
  return <section className="panel dashboard-panel" aria-label="Integrations">
    <h2>Integrations</h2>
    <div className="integration-grid">{integrations.map(integration => <article className="module-card" key={integration.id}>
      <h3>{integration.name}</h3>
      <p><span className="unavailable-badge">Coming soon</span> Disconnected</p>
      <p>{integration.description}</p>
      <p>{integration.setup}</p>
      {integration.onboarding && <>
        <dl>
          <dt>Setup</dt><dd>{setupLabels[integration.onboarding.level]}</dd>
          <dt>Billing</dt><dd>{integration.onboarding.billingOwner === 'customer' ? 'Customer-owned account required' : 'Billing ownership unverified'}</dd>
          <dt>Connection health</dt><dd>Unverified</dd>
          <dt>Last verified activity</dt><dd>None recorded</dd>
          <dt>Selected assets and granted permissions</dt><dd>Available after connection</dd>
        </dl>
        <div role="group" aria-label={integration.name + ' connection actions'}>
          <button className="button secondary" disabled>Connect</button>
          <button className="button secondary" disabled>Request setup support</button>
        </div>
      </>}

      <details>
        <summary>Capabilities and permissions</summary>
        <ul>{integration.capabilities.map(capability => <li key={capability.id}>{capability.label}</li>)}</ul>
        <p>{integration.providerPermissions.length ? 'Planned Google OAuth scopes' : 'No Google OAuth scopes required'}</p>
        {integration.providerPermissions.length > 0 && <ul>{integration.providerPermissions.map(scope => <li key={scope}><code>{scope}</code></li>)}</ul>}
      </details>
      <p className="muted">Activity and usage will be available after connection.</p>
    </article>)}</div>
  </section>;
}

export function AdminIntegrationPanel({ integrations }: Props) {
  return <section className="panel dashboard-panel" aria-label="Integration registry">
    <h2>Integration registry</h2>
    <div className="integration-grid">{integrations.map(integration => <article className="module-card" key={integration.id}>
      <h3>{integration.name}</h3>
      <dl>
        <dt>Feature flag</dt><dd>Disabled</dd>
        <dt>Provider configuration and connection health</dt><dd>Unverified</dd>
        <dt>Permission and approval review</dt><dd>{integration.setup}</dd>
        <dt>Onboarding status</dt><dd>Awaiting provider verification</dd>
        <dt>Revocation evidence</dt><dd>Unavailable</dd>
        <dt>Acceptance</dt><dd>Offline fixtures verified</dd>
        {integration.security && <>
          <dt>Support access</dt><dd>Customer authorization required</dd>
          <dt>Credential verification</dt><dd>Offline fixtures only</dd>
        </>}
        <dt>Live audit and usage</dt><dd>Unavailable</dd>
      </dl>
    </article>)}</div>
  </section>;
}
