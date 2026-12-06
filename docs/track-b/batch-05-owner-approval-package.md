# Batch 05 owner approval package

**Decision requested:** authorize Batch 06 one stage at a time for named disposable and private environments. This document does not grant access. The Growth Suite project registry defines the allowed owner and scopes. Leave production, the shared WordPress gateway, Track A, the hosted Growth Suite database and Academy resources outside the approvals below.

## Mandatory gates

### 1. Patched staging runtime and isolated PostgreSQL repository acceptance

**Purpose and authorization.** Approve a named disposable staging host or project-local private environment, separate from Track A and hosted Supabase, for a current supported Node 22.x artifact and disposable PostgreSQL. Batch 05 proved official Node 22.23.5 and local PostgreSQL 16.15 only. A real staging image, worker roles and repository adapter remain unverified. Confirm the deployment image baseline again on the day of execution. The announced December 9 security release was still future on December 6. [Node archive](https://nodejs.org/en/download/archive/v22) · [December security notice](https://nodejs.org/en/blog/vulnerability/december-2026-security-releases)

**Steps.** For exact repeat of the local Linux x64 run, use the verified Node archive and the Ubuntu PostgreSQL package pinned below. Verify current publisher checksums and security notices before selecting the actual staging versions. The commands use a new temporary directory and do not install system packages or alter shared PATH configuration.

```sh
track_b_runtime=$(mktemp -d /tmp/track-b-approved-runtime.XXXXXX)
(
  cd "$track_b_runtime"
  curl --proto '=https' -fSLO https://nodejs.org/dist/v22.23.5/node-v22.23.5-linux-x64.tar.xz
  printf '%s  %s\n' cdeb8670a0c81f51b4dc4ac61919f9b1ad917b304bf8221eb939570663d240f8 node-v22.23.5-linux-x64.tar.xz | sha256sum -c -
  tar -xJf node-v22.23.5-linux-x64.tar.xz --no-same-owner node-v22.23.5-linux-x64/bin/node
  curl --proto '=https' -fSL https://archive.ubuntu.com/ubuntu/pool/main/p/postgresql-16/postgresql-16_16.15-0ubuntu0.24.04.1_amd64.deb -o postgresql-16.deb
  printf '%s  %s\n' d60ae76fb862cd4cca7bfdcdcdcc271c5e1d75f6b7915305ce2d962735a4b666 postgresql-16.deb | sha256sum -c -
  dpkg-deb -x postgresql-16.deb pg-root
)
env PATH="$track_b_runtime/node-v22.23.5-linux-x64/bin:/usr/bin:/bin" \
  TRACK_B_PG_BIN="$track_b_runtime/pg-root/usr/lib/postgresql/16/bin" \
  TRACK_B_PG_SHARE="$track_b_runtime/pg-root/usr/share/postgresql/16" \
  TRACK_B_PSQL_BIN=/usr/lib/postgresql/16/bin/psql \
  bash scripts/readiness/test-track-b-postgres.sh
```

For staging, verify the immutable runtime digest, build/test with the selected runtime, provision a new private database or approved disposable cluster, back it up, and validate application role grants, audit write boundaries, worker transactions, KMS rotation, restore, outbox fencing and scope behavior using synthetic records. The above runner installs transient test-only policies and is for a disposable cluster only.

**Resources, risks and rollback.** Batch 05 extracted approximately 149 MiB Node archive/binary and 59 MiB PostgreSQL package/tree plus a temporary data directory. Reserve 0.5 GiB scratch minimum and run sequentially. A proposed persistent stage requires separate sizing and any hosting cost approval. Runtime provenance, overbroad DB roles and selection of the wrong tenant/endpoint are key risks. Keep the private socket or ACL, dedicated stage secrets and least privilege. Expected Track A impact is none. Roll back stage flags and immutable references and remove only test-owned artifacts after guards and verified recovery. Do not roll back to an exposed vulnerable runtime. Success requires protected artifact and compatibility evidence, restricted repository-role tests and a clean database restore/revocation result.

### 2. Private gateway and portal staging

**Purpose and authorization.** Approve an explicit private stage environment ID, gateway OAuth issuer/resource, intended private ingress/tunnel and two named synthetic identities. No publication, DNS or reverse proxy changes. Reuse the existing SDK registration, account authorization and protected routes.

**Steps and criteria.** Follow the [private architecture and acceptance procedure](private-staging-acceptance.md). Verify stage key identity, OAuth metadata and issuer/audience, pin redirects and scopes, disable fixture portal flags, and start with live provider gates off. Rehearse discovery and safe errors, verify 19 synthetic read tools with restricted grants, concurrent isolation, denial, receipt redaction, rate/time limits, disable and revocation. Verify customer and admin portals with both test users and an explicitly time-limited support grant. Require threshold, rollback and retention owners.

**Resources, risks and rollback.** Initial budget one vCPU, around 1–2 GiB app RAM, 0.5–1 GiB Postgres and 2–5 GiB disk in the named test stage. No price or service was authorized. Risks are credential leakage, cross-project OAuth, privilege escalation and inadvertent public exposure. Verify private connectivity and redacted audit. Disable all stage tools, revoke test grants, remove the private mapping, roll back the stage artifact and preserve approved backups. No expected Track A impact.

### 3. Google account and billing gates

**Purpose and authorization.** Approve one named Growth Suite Google Cloud project and customer-owned test account/asset at a time, consent-scoped read-only operations and documented customer billing. GBP requires approval and explicit confirmation of programmatic third-party, storage and LLM handling. PageSpeed/CrUX must demonstrate website control and verified Cloud project/usage ownership. No ad spend or writes.

**Steps and criteria.** Follow the [provider checklist](provider-readiness.md). Verify identities, redirect URIs, scopes and API approvals, explicitly authorize consent, perform minimal read-only test with recorded quota and billing ownership, and disconnect and confirm local and remote revocation. GBP stays off without a compliant named model. PageSpeed stays off while ownership or cost is unknown. API enablement, OAuth app changes, paid quotas or projects require separate owner authorization if ever needed.

**Resources, risks and rollback.** Run bounded test assets and calls, no spending approval. External costs depend on customer plan, quotas and configuration. Cross-organization credentials, policy/retention failures and charges are material risks. Revoke test tokens and grants, disable stage capability and delete scoped provider test artifacts subject to allowed policy. No expected Track A impact. Pass only with truthful provider and quota evidence.

### 4. Owner-operated ChatGPT live acceptance

**Purpose and authorization.** Approve one named ChatGPT Business or Enterprise/Edu workspace, existing account and private stage connection. Pro read/fetch may be evaluated only when explicitly supported for the intended workspace. No subscription purchase or workspace-wide publish permission.

**Steps and criteria.** The owner follows the [ChatGPT procedure and 19-tool matrix](chatgpt-owner-acceptance.md) with qualified workspace controls and synthetic identities. Begin with one read operation, verify correct plugin scope and read-only discovery, deny revoked and foreign callers and capture redacted evidence. Use a private tunnel only after owner approval. Actual account and connector changes were not performed in this batch.

**Resources, risks and rollback.** Use existing authorized subscription. No API inference or execution spend approved. External exposure, retained consent and shared workspace access are risks. Remove the private plugin and tunnel, revoke grants and verify denial. No expected Track A impact.

## Source integration and optional work

- **Source review and Git authorization.** Approve only the reviewed manifest and scoped writes to the existing Track B index, objects and branch ref. A separate remote authorization is needed for pushing that branch or opening a draft PR. Follow the [Git instructions](batch-05-git-integration.md). Expected scope is source history only, minimal disk and no third-party costs or Track A ref change. If a review identifies an incorrect file before publication, stop and unstage only that authorized change. After an approved commit use a reviewed follow-up/revert, not a shared reset.
- **Optional shared Node maintenance.** Separate window, owner authorization and both tracks' impact review are required. Do not treat local compatibility as permission. Prefer the disposable stage artifact first. Follow the [runtime maintenance plan](node-maintenance-plan.md).
- **Production.** A separate explicit release approval package requires successful live staging, provider and ChatGPT checks, verified backups/rollback and owner acceptance. Batch 05 does not request or grant production deployment authority.
