# Batch 05 private staging acceptance

This is a configuration worksheet and a future procedure. It is neither an active environment nor authorization to connect an account. Production and the shared WordPress gateway are outside this procedure.

## Disabled baseline

| Setting | Required future value or decision |
| --- | --- |
| Server bind | Loopback or isolated private interface, verified with the owner. |
| Gateway resource | Exact private HTTPS MCP resource URL, or owner-authorized Secure MCP Tunnel. Use one canonical URL. |
| Token issuer and audience | Verified staging issuer and exact MCP resource. Pin issuer discovery, check OAuth scopes, client ID, signature and expiry, and deny foreign identities. |
| Browser origins | Exact approved frontend origin or explicit transport-origin rule. |
| OAuth callback | Exact registered staging HTTPS callback. No live or alternate project callback. |
| Database target | Named disposable PostgreSQL or isolated staging DB different from existing hosted production. |
| Vault | Separate stage key ID and injected credentials under server-only policy. No secret values in this worksheet. |
| Tool policy | All 19 allowlisted reads at the candidate stage. Explicit opt-in of one selected acceptance tool. Mutations disabled. |
| Provider policies | All live disabled until named account, approval, quotas and owner-paid billing are verified. |
| Portal flags | Keep TRACK_B_PORTAL_FIXTURES unset in staging and production. Use it only with NODE_ENV=development and HOST=127.0.0.1 for the synthetic owners. |

## Order of operations after authorization

1. Verify owner, repo revision, target environment, resource registry identities and pinned patched Node artifact. Back up the disposable target before migration tests. Keep production approvals independent.
2. Run baseline fixture checks and the PostgreSQL harness. Then validate the restricted gateway/store roles, token refresh lease fencing, transactional audit, RLS, outbox idempotency and recovery across a crash.
3. Reuse the existing gateway per-request registry and official SDK. Verify protected-resource and authorization-server discovery, challenge, exact token issuer/resource, client scope and expiry. Never forward gateway credentials to providers. Keep credential errors and logs redacted.
4. Establish isolated Streamable HTTP with the official test client in the approved staging boundary. Validate initialization, discovery of the intended allowlist, input and output schemas, read-only annotations, identical RPC IDs on separate sessions/tenants, rejection of stale selection and credentials, timeouts/rate bounds and audited receipts. Confirm disabled tools, wrong audience, foreign owner/asset and revoked grant fail closed. Confirm any timeout/refresh races cannot resurrect a connection.
5. Verify test provider ownership and applicable approval and billing. Enable only the named test read operation. Complete OAuth with customer-owned test identities, select two assets where available, verify granted scopes and provider readback, disconnect and confirm both local and remote revocation. Record uncertain remote outcomes separately.
6. After separate authorization, connect the intended ChatGPT workspace privately using the supported tunnel or approved method. Allow an owner/admin to approve the plugin, verify intended discovery and read-only use, capture sanitized receipts, and verify foreign account and revoked-grant denials. Remove the test connection/tunnel, disable the grant and confirm clean rollback. No public exposure is authorized. [OpenAI private MCP connection guidance](https://developers.openai.com/plugins/deploy/connect-chatgpt)
7. Confirm customer and admin portal authorization, fixture flag disabled, legitimate support assignment and expiry, hidden cross-tenant rows, and usage/billing disclosure. Release decisions require owner review of actual evidence.

## Disposable PostgreSQL

From Track B, point TRACK_B_PG_BIN to an approved local PostgreSQL bin directory and run `bash scripts/readiness/test-track-b-postgres.sh`. Expect exit 77 with the missing prerequisite on a client-only host. The script creates its own new private Unix socket, no TCP listener and no hosted URL. It tests isolated DDL, composite parent integrity, identical asset IDs, browser-role denial, revocation constraints and concurrent revision CAS. A future production adapter still needs transaction/lease/outbox integration tests and restore/retention review. Back up only the new staging schema and vault state using approved secure storage before migrating, verify restore in a separate disposable instance, and roll back application flags first while preserving audit and unresolved revocation records.

## Batch 06 proposed topology

Use a dedicated Track B stage on a separate container namespace or disposable host. Pin the exact current security-patched Node image digest for the build and runtime. Keep the portal build and backend on an internal network, requiring owner-approved private HTTPS ingress and exact-origin validation. Isolate PostgreSQL to an independent disposable target using a Unix socket or restricted private network. Stage database credentials, issuer keys, provider tokens, and envelope key IDs are independent from Track A and production. No live service URLs or secrets belong in Git.

Use an owner-approved private tunnel and admin ACL only for the staging gateway. Begin with all provider operations disabled and Track B portal fixtures unset. Set the approved staging issuer, MCP resource, provider callback, private database DSN, vault key reference, allowed workspace identities and feature allowlist via secure injection. Suggested initial resource budget is one vCPU, 1–2 GiB app memory, 0.5–1 GiB PostgreSQL and 2–5 GiB disk for app/database/logs, subject to actual staging capacity. Run builds and browser tests sequentially. Rate limits, downstream quotas and trusted-origin ingress are separate controls. Log bounded request IDs, outcome, timing, actor/tenant and audit metadata only. Never log Authorization, OAuth state, refresh token or report bodies. Monitor cross-tenant denials, duplicate attempts, expiry, queue backlogs, quota and restart health. Require a named owner before any actual staging access.

Roll back via the stage feature allowlist and tunnel first. Revoke test grants, stop the stage-only runtime, preserve encrypted backups and audit evidence, and restore the previous stage artifact only if it satisfies the runtime gate. No edits to shared reverse proxies, Cloudflare/DNS, track services or existing host runtime are required for this proposal.
