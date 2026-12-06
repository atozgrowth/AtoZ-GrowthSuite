# Growth Suite project resource registry

Scope recorded December 6, 2026. Verification is per account, project and asset. Unknown identifiers and unverified ownership block live access. This registry grants no new permission.

| Provider | Account, project and resource scope | Verification | Permitted this batch | Outstanding verification |
| --- | --- | --- | --- | --- |
| GitHub | `atozgrowth/AtoZ-GrowthSuite`, `feature/track-b-seo-google-integrations` | Local remote and branch verified. Owner connector used for read-only remote main. | Local worktree edits and read-only refs. | Scoped local Git index/ref authorization for commit. |
| GitHub Ads MCP | `atozgrowth/atoz-google-ads-mcp` | Owner and repo verified in Batch 01. Separate integration authority and licensing UNVERIFIED. | Review recorded commit evidence and approved source by read-only connector. | Confirm product/installation entitlement, dependency lock and runtime configuration scope. |
| Supabase | Growth Suite ref `vigfmclcbibesrorjmut` | Owner-designated. Organization, account and hosted authorization UNVERIFIED in Batch 02. | Offline source and fixture contracts only. | Verify organization, owner and disposable target before any authorized live check. |
| Cloudflare | `atozgrowth.net`, `app.atozgrowth.net`, `api.atozgrowth.net`, `mcp.atozgrowth.net`, `wp-test.atozgrowth.net` | Owner-designated. Account ID and zone ID UNVERIFIED. | Local architecture review only. | Verify account and zone IDs via separately authorized review. |
| Google Cloud and OAuth | Growth Suite OAuth app and approved Cloud project | Account, organization, project, OAuth client and verification UNVERIFIED. | Official docs and synthetic claims. | Verify identities, consent, redirect URIs and approved scopes. |
| Google Ads | Customer-owned test account and authorized manager/customer IDs | Asset and project API access UNVERIFIED. | Local fixtures and reused OAuth seam. | Confirm approved project access level and authorized customer binding. |
| GA4 and Search Console | Designated customer-owned test property and site | Accounts, properties and role bindings UNVERIFIED. | Local fixtures and public docs. | Verify consent and each provider-returned resource binding. |
| Business Profile | Authorized merchant locations and eligible Google project | Project approval, permitted access model, merchant and locations UNVERIFIED. | Offline fixtures. | Obtain project approval and written clarification of intended third-party access where needed. |
| PageSpeed and CrUX | Verified Growth Suite project and authorized public website origin | Project, quota and website ownership UNVERIFIED. | Local fixtures and controlled transport tests. | Verify project and URL ownership, quotas and egress rules. |
| Hostinger | Existing Track B worktree on shared VPS | Local runtime verified. Hosting account and plan IDs UNVERIFIED. | Workspace-local development. | Separate explicit authorization for account or service inspection. |
| n8n | Potential customer-owned or properly licensed workflow instance | Account, instance and SaaS usage rights UNVERIFIED. No checked-in integration was found. | Public documentation and source review only. | Verify instance owner and terms for the exact topology, workflow control and credentials before any connection. |
| Apify and AI inference providers | Potential customer-owned accounts and billing | Account, Actors/models, usage permissions and spend authority UNVERIFIED. | Public documentation review only. | Verify purpose, applicable site/provider terms, isolated billing owner, usage limits, data retention and deletion before any pilot. |
| Meta, WhatsApp and future providers | UNVERIFIED | UNVERIFIED | No account operations. | Verify business/app identity, tenant assets and permissions before use. |

Academy LMS repositories, Supabase projects, Cloudflare accounts and domains are outside this scope. No provider account switching, remote pushes, hosted database operations, DNS changes, API enablement, billing or provider mutations are authorized. Use opaque credential references in future server-side persistence and keep secrets out of this registry.

## Batch 03 fixture account and billing boundary

Central application OAuth client configuration is distinct from the customer provider account, asset grants and billing evidence. The offline implementation accepts only synthetic verified customer billing or explicitly verified nonbillable operation; the Ads fixture requires customer billing. PageSpeed project ownership and billing remain unverified. ChatGPT consumer subscriptions do not establish background API billing. Meta business accounts, Make, Zapier, ElevenLabs, voice and other paid API identities remain unverified and disabled. No account lookup or change was authorized by this registry update.

## Batch 04 portal and private staging scope

The workspace and admin integrations routes use the existing authenticated-owner and verified administrator checks. Read-only catalog response requires authorization. A loopback-development-only flag permits synthetic actions for two explicit fixture owners. Only the explicitly assigned synthetic staff identity can see an authorized unexpired preview support ticket. No default or live portal control can enable a provider. Future private gateway, PostgreSQL target, provider application ownership and customer billing remain separately unverified and require authorization.

## Batch 05 boundary

Official runtime downloads and synthetic PostgreSQL acceptance were isolated to temporary Track B paths. They confer no authority to access any configured Supabase, ChatGPT, provider or billing resource. The intended staging target remains unnamed. GBP and PageSpeed gates stayed disabled. [Batch 05 owner decisions](batch-05-owner-approval-package.md)
