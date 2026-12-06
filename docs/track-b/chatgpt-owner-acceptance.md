# Owner-operated private ChatGPT acceptance

## Documented compatibility

ChatGPT web supports full custom MCP for Business and Enterprise/Edu with the required administrator controls. Pro documents custom read/fetch support. Plus custom MCP eligibility for this integration is unverified. Choose a named authorized workspace with an existing qualifying plan. Preserve owner/admin enablement, authorized developer settings, Enterprise/Edu RBAC and workspace usage policy. No subscription purchase or upgrade is part of acceptance. [OpenAI plan and access requirements](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt)

Use approved private HTTPS Streamable HTTP connectivity through a Secure MCP Tunnel where the workspace supports it. No public endpoint is needed for this test. Validate OIDC or OAuth issuer discovery, RFC 9728 protected resource, issuer, exact resource audience, supported registration method, S256 PKCE, redirect, error challenge and required scopes. Provider tokens stay at the gateway. Configure exact origin and tenant allowlists. Write tools remain absent. ChatGPT may request user confirmation for sensitive actions, but it cannot replace backend consent or a grant. [OpenAI connection procedure](https://developers.openai.com/plugins/deploy/connect-chatgpt) · [MCP OAuth requirements](https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization)

## Acceptance sequence

1. Confirm the workspace/account owner, private stage identifiers, token issuer, planned scopes, allowed synthetic tenants, and expiration and rollback plan. Obtain separate named authorization for workspace connection. Stage needs durable roles and patched runtime first.
2. Verify SDK initialization and discovery from the stage within the approved boundary. Start with a single named read tool and record canonical resource, SDK/Node versions, accepted protocol and stripped receipt. Widen the synthetic acceptance allowlist only after the first read and all deny checks pass.
3. In ChatGPT web, open Plugins → Add custom MCP server. Choose the owner-approved Secure MCP Tunnel and configure OAuth. Create a private test plugin, confirm tool metadata before enabling, authorize using the first designated synthetic test identity and repeat scoped execution with a second authorized test identity.
4. Test wrong issuer/resource, expired session, malformed input, wrong tenant, wrong asset, duplicate request/asset IDs, rate limit, provider timeout, disabled flags and revoked grant. Each denial has a safe error or metadata-only receipt. Any successful unauthorized call is an immediate stop.
5. For all synthetic acceptance tools, verify schema-valid structured results under the expected fixture labels. No report should include provider secrets. A specific live read requires separate account/provider access approval. GBP or PageSpeed tools denied under production feature gates must stay denied.
6. Revoke the tenant grant and associated token authorization, confirm a stale client receives denial, remove the plugin/test connection and tunnel mapping, and archive only sanitized test evidence. Roll back the stage allowlist and private flags. No ChatGPT connection was created during Batch 05.

| Tool | Expected result for the existing synthetic asset |
| --- | --- |
| seo.audit | website → bounded metrics for one page, structured findings and synthetic link condition. |
| seo.pageSpeed | website → Lighthouse and eligible CrUX metrics distinguish lab from field. |
| business.accounts | google → authorized synthetic account IDs only. |
| business.locations | business → two fixture locations. |
| business.profile | location-one → profile completeness/field checks. |
| business.reviews | location-one → rating and unanswered aggregate. |
| business.performance | location-one → bounded date and metric rows. |
| business.replyDraft | location-one → draft-only reply text, zero publishing. |
| business.postDraft | location-one → draft-only post, zero publishing. |
| analytics.accounts | google → synthetic Analytics account/resource. |
| analytics.properties | analytics → allowed GA4 property. |
| analytics.report | ga4 → structured current and previous-range traffic, engagement and event rows. |
| googleAds.accounts | google → allowed synthetic customer. |
| googleAds.campaignReport | ads → paused campaign metrics with synthetic spend in micros, no external cost. |
| googleAds.searchTerms | ads → fixture search terms and performance. |
| googleAds.adCopyDraft | ads → draft-only text, no ad created. |
| googleAds.campaignDraft | ads → draft configuration with no effective budget or provider mutation. |
| searchConsole.sites | google → authorized property/resource and permission. |
| searchConsole.performance | search → fixture query/page, clicks, impressions, CTR and position across ranges. |

These are synthetic acceptance expectations. Actual ChatGPT tool exposure and plan capability must be observed in the named workspace.
