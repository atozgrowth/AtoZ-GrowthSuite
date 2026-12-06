# Track B Batch 05 private staging readiness

| Decision | Status |
| --- | --- |
| Isolated development review | **GO**. Patched runtime, official SDK, portal and disposable database fixture acceptance passed. |
| Deployed private staging acceptance | **NO-GO**. No named private target or deployed runtime and repository-role acceptance. |
| Live provider acceptance | **NO-GO**. Provider identity, app approvals, billing and actual customer-owned assets remain unverified. |
| Production release | **NO-GO**. Staging, real authorization, provider and ChatGPT gates remain open. |

## Reconciliation, scope and preservation

Verified December 6, 2026, as `atozadmin` in the existing Track B worktree on `feature/track-b-seo-google-integrations`. HEAD/cached origin/main both equal `c273b85f304c33aa89e2fc896eb637fa3b9ef76c` with divergence zero. Configured origin `atozgrowth/AtoZ-GrowthSuite`. No fetch or reflog changes. Workspace-write and automatic review governed execution. Shared Git admin metadata is outside the writable root and the index is empty. No commit, push or merge.

Verified the four previous source archives and reviewed their checkpoints, authority registry, schema proposal, private testing instructions and Agentic AI decisions. Current source retains the Batch 04 customer/admin integrations, isolated credential/support preview, 19 read-only MCP tools, cross-tenant same-asset regression and disabled live flags. Previous build and test counts are historical. Reused the project-local MCP contract review workflow, official SDK, existing Ads AES-GCM envelope and SQLite fixture architecture. No runtime framework, dependency manifest or lockfile changes were introduced by Batch 05.

Track A remained on `local/activation-source-checkpoint-20261129`, HEAD `074d8f90ec171aaaa9da532c31699253181181d3`. Observed before/after tracked diff SHA-256 `ff5a62eed280ecf1fbbd7d75d7f86dda3b2b914b7521ffe62a4c74f851efe74e` and status SHA-256 `79c881d06a32441ca6bd6da4ad9e94a5d13644a4b1907f09206b1fea41659067` matched. No Track A writes or runtime changes. Production, hosted Supabase, provider accounts, actual OAuth, ChatGPT plugins, DNS/Cloudflare, Academy LMS and billing were untouched. No shared service, proxy or deployment changed.

## Patched Node runtime

The shared Linux x64 Node is 22.23.2. The Node project published 22.23.5 LTS security updates on November 11 and had announced another 22.x security release for December 9, after this review. Current stage selection must recheck release evidence at execution. Official Linux x64 tarball SHA-256 `cdeb8670a0c81f51b4dc4ac61919f9b1ad917b304bf8221eb939570663d240f8` matched the checksum published in the official release. The binary was extracted and invoked only in a private Track B temporary directory with scoped subprocess PATH. No global changes, platform package installation or launcher setup. The published checksum was verified. No independent Node release-key signature verification was performed. [22.23.5 release](https://nodejs.org/en/blog/release/v22.23.5/) · [December security notice](https://nodejs.org/en/blog/vulnerability/december-2026-security-releases)

Shared runtime remains unpatched. Workspace-local extraction was sufficient for compatibility evidence. User-local installation would persist configuration outside this worktree. Disposable staging is preferred for provenance and the intended runtime gate. Coordinated shared maintenance needs independent owner approval and Track A impact review. The intended deployment artifact was not built, pinned or verified. [Runtime maintenance plan](track-b/node-maintenance-plan.md)

## Actual disposable PostgreSQL acceptance

Resolved the missing initdb by extracting the official Ubuntu Noble PostgreSQL server package 16.15-0ubuntu0.24.04.1 under Track B temporary storage. Verified Ubuntu archive InRelease signature against the installed Ubuntu archive keyring, SHA-256 of its Packages index and SHA-256 `d60ae76fb862cd4cca7bfdcdcdcc271c5e1d75f6b7915305ce2d962735a4b666` of the archive. Used installed psql as a client. No package scripts or system-wide installs. Shared Docker, existing DB services and hosted DBs were unnecessary. A remote staging DB is still an owner-scoped option for later integration.

The sandbox denied Unix socket binding with EPERM. Approved disposable runs completed under a dedicated non-root, mode-0700 temporary Unix socket with TCP disabled. The final run used patched Node for encrypted vault fixtures. PostgreSQL exercised:

- Initial schema application, preservation of independent preexisting sentinel data, composite tenant/connection FKs, shared asset IDs, uniqueness, denied browser-role access, RLS default checks and effective restricted fixture reader/vault/worker roles.
- Concurrent revision CAS and concurrent refresh lease claims with exactly one winning claim. A tenant-scoped transaction detached the credential, advanced revision, removed the lease and enqueued a revocation job. Stale refresh writes lost authority. A terminal unconfirmed revocation detached the job reference.
- Existing application AES-GCM helper encrypted fixture material before SQL insertion. The bounded vault role read ciphertext after the temporary server was stopped and reopened. Decryption with the correct synthetic scope succeeded. Wrong key and tenant failed. This demonstrates application envelope protection. It does not establish host volume encryption or production KMS.
- Transaction rollback, rolling back a schema drop, dropping the fixture schema and clean reapplication, with independently seeded data preserved. Temporary database and socket were removed. Test-only policies do not change the proposed default-deny production role configuration.

This is actual PostgreSQL acceptance for the proposed schema and transaction fixtures. A real application repository, provider worker, crash reconciliation and staging repository-role/KMS integration are still required. No deployed migration or provider refresh claim. [Acceptance runner](../scripts/readiness/test-track-b-postgres.sh) · [Connection persistence design](track-b/batch-03-connection-persistence.md)

## End-to-end security review and changes

| Boundary | Review and result |
| --- | --- |
| OAuth and redirect | Found pending state was scoped by tenant/provider but did not pin the initiating client/authorization/callback/issuer configuration. Added a context digest and test for changed client or redirect with preservation of the valid attempt. Kept one-use state, pinned callback, PKCE, issuer, expiration, scopes and account checks. Proposal now includes a 32-byte context digest. |
| Credential persistence | Found the SQLite fixture would open a pre-existing broader-permission file or a symlink. Require an owner-private regular file, one link and no symlink on open. Added negative tests. Keep isolated owner-controlled parent path, per-tenant provider/revision binding, encrypted token and verifier, and metadata-only logging. |
| Tenant, support and billing | Real portal routes retain verified owner/admin boundary, exact synthetic fixtures and loopback-only development gate. Shared IDs, stale revisions, revocation, scoped support consent, expiry, no secret disclosure and customer-owned billing still covered. Mobile browser also exercises support consent/revocation and disabled live controls. |
| SDK isolation and receipts | Official Streamable HTTP initialization, discovery and all 19 read-only tools passed. Independent per-request SDK instances isolate identical JSON-RPC IDs and assets across tenants. Auth, input/output, timeouts, quotas, stale features, revoked grants and sanitized receipts verified in fixture suites. No configured gateway or external client was reached. |
| Crawler and provider controls | Reviewed public-address checks, mixed DNS denial, pinning/socket-peer checks, same-origin redirects, byte bounds and deadlines. Real local mismatch and startup loopback regressions passed. Provider gates remain disabled. No external site or real provider tests. |

The [private staging architecture](track-b/private-staging-acceptance.md) covers isolated patched runtime, PostgreSQL, frontend/backend and MCP, secret injection, private HTTPS/access controls, logging, limits, rollback and Track A separation. The [owner ChatGPT checklist](track-b/chatgpt-owner-acceptance.md) covers intended plans, private endpoint reachability, OAuth discovery/registration, approvals, revocation and expected responses for all 19 reads. Actual ChatGPT acceptance was not performed.

The [Google and billing checklist](track-b/provider-readiness.md) records organization/project, app ownership, exact redirect/verification, API approvals, scopes, asset, quotas and customer billing. GBP centralized MCP use remains disabled pending written Google clarification and project approval. Scope includes indirect programmatic access, manual user requirements, explicit action consent, MCP/LLM recipients, cache/retention and revocation. PageSpeed's public analysis and optional API key are separate from approved automated project access and billing. CrUX quota is published separately. Both remain disabled. No Growth Suite-funded inference, advertising, automation, Actor, paid API or voice path was introduced.

## Verified results and resources

| Check | Actual result |
| --- | --- |
| Backend | **99 passed**, zero failed/skipped under isolated Node 22.23.5, including real loopback startup and crawler checks. |
| Frontend unit/render | **15 passed**, zero failed/skipped under patched Node. |
| Browser | **41 passed**, including new mobile portal support scenario, using patched Node for Playwright/Vite, cached Chromium, one worker and loopback-only mocked services. |
| Backend and frontend builds | Both passed under patched Node. Existing Vite warning for 552.19 kB minified chunk persisted. |
| Dependency audits | Both npm advisory lookups returned **zero vulnerabilities**. Initial DNS failure inside sandbox preceded scoped approved registry checks. Package audits do not cover the host runtime. |
| PostgreSQL | Final local runner passed using official extracted PostgreSQL 16.15. Initial sandbox socket bind failed as described. No hosted check was attempted. |

VPS sample showed two vCPU, 7.8 GiB RAM, about 6.5 GiB available RAM and 77 GiB disk. Isolated artifact plus extraction occupied about 149 MiB for Node and 59 MiB for PostgreSQL plus disposable data and browser scratch. Heavy tests ran sequentially. No persistent services or shared platform changes.

## Files, recovery and Batch 06

Changed provider connection and vault source/tests, added mobile browser coverage, refined the review-only PostgreSQL migration and added restricted role/lease/disconnect checks plus an envelope fixture under backend test. No previous source was deleted. Added the approval package, ChatGPT checklist, private stage and provider readiness updates, and Git integration instructions. The exact proposed allowlist is `.track-b-recovery/BATCH-05-COMMIT-PATHS.txt`. No binaries, database artifacts, credentials, archive files or generated test results should be staged. [Git integration and future owner commands](track-b/batch-05-git-integration.md)

The Batch 05 source-only archive, checksum and extraction manifest preserve the working files in the existing branch. All earlier recovery archives remain intact. [Recovery guide](track-b/recovery.md)

Batch 06 requires owner approval of a named private stage and its current patched immutable runtime; application PostgreSQL roles, repository/vault, KMS, backup and outbox acceptance; an authorized private gateway and two scoped test identities; provider-specific controlled account verification and customer billing; and owner-operated ChatGPT private acceptance. Resolve GBP policy and PageSpeed project/billing before enabling either. Keep deployment, remote Git and production approvals separate. [Consolidated owner approval package](track-b/batch-05-owner-approval-package.md)
