# Track B Batch 02 development report

**Development review GO for isolated acceptance. Production release NO-GO.** All 19 tools have private fixture registration and execution evidence. Grants and portal surfaces are offline. Live gateway, provider, database and ChatGPT acceptance remain pending.

## Workspace, baseline and scope

Verified December 6, 2026. Existing Track B worktree on `feature/track-b-seo-google-integrations` at `c273b85f304c33aa89e2fc896eb637fa3b9ef76c`, with Batch 01 source and reports present and untracked. Configured remote is `atozgrowth/AtoZ-GrowthSuite`. Cached and verified remote main matched through the read-only owner connector. Ubuntu 24.04.5 LTS, `atozadmin`, Codex CLI 0.174.0, Node 22.23.2 and npm 10.9.8. Workspace-write and automatic review governed commands. Model settings are session-supplied and were not independently queried from credential/configuration stores.

Reconciled the five Batch 01 modules and 19 contracts. Preserved an original source archive and reran the inherited cases. Verified the Ads parser and OAuth adapter are byte-identical to their source branch files. The [resource registry](track-b/project-resource-registry.md) records approved accounts and scopes. Supabase organization, Cloudflare account/zone and other external provider identities remain unverified. No access to the Academy LMS project occurred.

## Reuse and dependencies

| Component reviewed | Decision and boundary |
| --- | --- |
| `origin/codex/tenant-ads-adapter` `fae3a85` | Actual reuse from Batch 01 retained. Original report parser and OAuth PKCE/encrypted revision contract byte-compared and retested. Internal Growth Suite component. |
| `origin/codex/postgres-ads-vault` `3c047dc` | Reviewed private connection, OAuth state and envelope tables and revision checks. Reused design in the fixture contract. Existing SQL was not vendored or applied. |
| `origin/codex/provider-ai-bridge` `034dea3` | Proposal-only bridge and usage pattern. Fixed local draft fixtures need no model call. |
| `origin/codex/agent-foundation` `00bd584` | Existing personal workspace, deadline and receipt patterns retained through the Batch 01 runner. |
| `origin/codex/development-automation` `4c813ba` | Reviewed synthetic environment/test conventions and used current test entry points. |
| [Owner Ads MCP](https://github.com/atozgrowth/atoz-google-ads-mcp) `e747af3392a18b0b6290feedf4674f8880b3909a` | Connector reverified owner, private repo and reviewed commit. Private ledger, verification and staging gateway remain candidates. Commercial distribution rights, dependencies and API compatibility are unverified. No source imported. |
| [OpenSEO](https://github.com/every-app/open-seo) | Public repository review, MIT with notice obligations. Bundled dashboard and richer datasets were unnecessary. Crawler extraction needs source pinning, matching authorization/SSRF controls, dependency review and data rights. |
| [OpenGMB](https://github.com/synectus/OpenGMB) | Public repository review, MIT. Multi-location workflow reference. Separate Docker/PostgreSQL/Next.js stack adds overhead and the same GBP access policy applies. |
| [Google Analytics MCP](https://github.com/googleanalytics/google-analytics-mcp/blob/main/pyproject.toml) | Official manifest reviewed at 1.1.0. Apache-2.0 generally permits commercial use with notices. Python 3.10+, Data SDK 0.23.3 and Admin SDK 0.30.2. Candidate pending credential isolation and dependency review. |
| [Official Ads MCP](https://developers.google.com/google-ads/api/docs/developer-toolkit/mcp-server) and Google REST clients | Reviewed as future transports. Prefer the owner's approved read paths first. Existing REST-shaped Search Console and PageSpeed fixtures remain sufficient for this batch. |
| Growth Suite Dependabot `32d53944ce8930d7ff53e3a5bc26a6c35ff00a37` | Actually reused the reviewed two-file patch. React Router and DOM wrapper 7.18.4 → 7.18.5, set-cookie-parser 2.7.2 → 2.7.3. MIT per lockfile. No other dependency changed. |

No third-party SEO or MCP code was installed. External source revision, maintenance depth and full source-level security review remain adoption gates for unvendored candidates. New custom code is limited to the fixture grant store, gateway registration adapter, crawler safeguards, portal projection and tests. Used cloud runtime and OpenAI documentation guidance without installing skills.

## Module acceptance

| Module | Status |
| --- | --- |
| M02 Website SEO | Two private fixture tools for technical audit and PageSpeed. Added explicit origin scoping, verified socket peer and deadline around DNS/transport. Lab and CrUX fixtures stay separate. |
| M03 Business Profile | Seven registered fixture read/draft tools and synthetic per-location permissions. Approval and third-party access review remain mandatory. |
| M04 GA4 | Three registered fixture account/property/report tools. Bounded comparisons and shared execution schema. |
| M05 Ads | Five registered account/report/search-term/ad-copy/campaign-draft fixture tools. Existing parser and OAuth contract retained. Project-level Ads access and test customer acceptance remain pending. |
| M06 Search Console | Two registered property/report fixture tools. Shared parser available to SEO. |

The private harness follows the existing WordPress gateway's per-request authenticated tool-registration pattern. Track A source was inspected read-only. The harness injects synthetic verified claims, checks exact issuer/resource, expiry, client, scope and personal owner role, captures all 19 tool registrations and calls each under synthetic grants. Fastify injection validates request/result schemas. It exercises read-only annotations, disabled and stale handles, sanitized errors, scoped metadata-only audit/receipts, cancellation and rate limits. The existing service caps attempts at 12 per minute and one in-flight operation per workspace. This is handler/registration acceptance. SDK wire negotiation, OAuth exchange and ChatGPT were outside this test boundary.

Grant checks bind owner/workspace, module, verified provider account assertion, asset, expiry and allowed tool. The runner checks before work and before disclosure. Fixture compare-and-set methods cover concurrent disconnect, credential-reference rotation, reduced permissions, stale revisions, hostile role/tenant and in-flight revocation. No live credential revocation or durable database implementation exists. The [persistence proposal](track-b/grant-persistence.md) describes atomic revision management, encrypted references, policy/grant isolation, audit, compatibility and rollback without introducing a migration.

The customer component shows disconnected status, supported capabilities, planned permissions and setup requirements. The admin component shows disabled flags, unverified provider configuration/health, approval requirements and offline acceptance. Both reuse existing dashboard classes and consume a catalog projection with no fabricated usage, audit totals or live activity. Connect, disconnect and revoke actions remain disabled in the portal. No production portal routing or API was added.

Crawler acceptance covers mapped IPv6 and private/reserved ranges, mixed DNS answers, a pinned address and wrong-peer rejection, approved-origin enforcement, same-origin redirects, DNS/transport deadlines, size and no decompression, malicious markup/XML, page and depth caps and output redaction. A real ephemeral loopback connection verified rejection when the socket peer differed from the DNS pin. Success coverage uses transport doubles. Full parser standards coverage, JavaScript rendering, broad crawling and licensed keyword/backlink/competitor data remain deferred. Require approved staging egress and ownership verification before using a real public target.

[Provider requirements and acceptance steps](track-b/provider-readiness.md) record current Google APIs, scopes, access, quotas, policy and cost boundaries and ChatGPT workspace compatibility. Pro read/fetch and Business/Enterprise/Edu full web MCP are documented subject to permissions. Plus capability and live authenticated acceptance remain unverified.

## Security, tests and resources

- Backend TypeScript build passed. Full backend tests passed **82/82**, zero failures/skips. Initial sandbox loopback probe returned EPERM. The first approved run exposed a teardown bug in the new socket test. The final run exercised the real rejection reason and closed only test-owned sockets.
- Frontend tests passed **14/14**. TypeScript/Vite build passed with the inherited 541.08 kB minified chunk warning. Existing Playwright suite passed **37/37** with one worker, cached headless Chromium, read-only cached runtime libraries, synthetic providers and temporary localhost Vite. The isolated new panels were render-tested separately.
- Backend advisory check reported zero vulnerabilities. Frontend initially reported two high-severity React Router advisories. Applied the narrow 7.18.5 patch and post-upgrade audit reported zero vulnerabilities. Scoped registry lookups and locked tarball downloads were approved after sandbox DNS failures. No lifecycle scripts ran. [SSR denial-of-service advisory](https://github.com/advisories/GHSA-2rq8-3rm6-2w8f) · [Deserialization advisory](https://github.com/advisories/GHSA-qhgm-jj2j-75wj)
- Local Node 22.23.2 predates the official 22.23.4 security release. npm audits cover package advisories. A supported security-patched Node build must be verified in the eventual staging and production runtime. The shared VPS runtime was outside update scope. [Node.js security release](https://nodejs.org/en/blog/vulnerability/october-2026-security-releases)
- Secret-form scan over new TypeScript and test files found no matches. Synthetic error tests covered redaction. No credentials, environment files or auth stores were scanned.
- VPS had 2 vCPU, 7.8 GiB RAM, 6.5 GiB available RAM and 77 GiB available disk at the last check. Dependency trees took about 70 MiB backend and 106 MiB frontend. Build output was about 304 KiB and 576 KiB. No persistent listener, host install/update, container change or shared service restart.

## Files, recovery and preservation

Modified `backend/src/growth-integrations/crawl.ts` and `service.ts`. Added `grants.ts`, `private-tools.ts`, `private-tools.test.ts`, `portal.ts` and `crawl-security.test.ts` in that directory. Frontend adds `src/integrations/IntegrationPanels.tsx` and `test/integration-panels.test.mjs` and patches the manifest and lockfile. Documentation is this report, `TRACK_B_RESUME.md` and `docs/track-b/`. [Source archives, manifest and restoration procedure](track-b/recovery.md)

Track A stayed on `local/activation-source-checkpoint-20261129` at `074d8f90ec171aaaa9da532c31699253181181d3`. Observed before/after tracked diff SHA-256 `ff5a62eed280ecf1fbbd7d75d7f86dda3b2b914b7521ffe62a4c74f851efe74e` and status SHA-256 `79c881d06a32441ca6bd6da4ad9e94a5d13644a4b1907f09206b1fea41659067` matched. Track B made no changes to Track A files, processes or branch. Production routing, databases, provider state, DNS, shared credential configuration and deployment were untouched.

No commit, branch change, push or merge. The Track B index and common Git objects/refs are outside writable scope. Working changes and source-only recovery archives are preserved.

## Outstanding approval and next batch sequence

1. Review the file manifest and authorize staging only the reviewed files and one local commit on the existing Track B branch. Shared index and ref writes are the scoped requirement. Refresh remote main read-only first.
2. Authorize private gateway staging acceptance. Adapt the registry seam to the existing SDK and validate protected-resource discovery, client registration, actual token verification, identity policy, structured output and audited grant checks with two approved test identities.
3. Authorize disposable database acceptance for server-only RLS, atomic grants, durable audit/quotas and credential revoke/delete. Verify organization, environment and asset ownership before any external access.
4. Follow each provider acceptance sequence. Keep GBP gated on project approval and the third-party programmatic policy, and Ads gated on project-level API access and an authorized test account. Restrict crawler egress to a named approved staging target.
5. Verify the intended ChatGPT workspace and private client, then review portal wiring, runtime and dependency security, kill switch, recovery and customer acceptance. Keep production release NO-GO until these gates pass.
