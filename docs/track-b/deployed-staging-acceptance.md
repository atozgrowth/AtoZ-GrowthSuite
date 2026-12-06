# Track B deployed staging acceptance

The owner installed CI-verified revision `f4fb8f27b9d4fe62ee460662fbafe3e368a4bc74` at `/srv/atoz-track-b-mvp`. The linked Track B source worktree remains at `c273b85f304c33aa89e2fc896eb637fa3b9ef76c` with its existing changes. This correction is source-only and does not change the installed release.

## Installer correction

The archive listed nested application paths without explicit `backend/` and `frontend/` parents. GNU tar created both missing directories as `0700` under the private installer umask. Root-owned copies then blocked the application identity, producing systemd `200/CHDIR`. The owner corrected just those two installed directories to mode `0750` with group `trackb-mvp`.

The [release helper](../../scripts/readiness/track-b-release-permissions.sh) emits explicit archive parents with mode `0750`. The owner installer uses the helper after copying a fresh release to enforce `root:trackb-mvp` and mode `0750` on exactly those parents. It then verifies that the effective service account can read the runtime entry, dependency and portal files and cannot write them or the application parents. The owner-specific installer stays local because it pins host-local archive paths and checksums.

Run `bash scripts/readiness/test-track-b-release-permissions.sh`. This targeted test reproduces the legacy `0700` parent modes under umask `077`, checks the installer correction and explicit archive metadata, and confirms the nested file permissions, bytes and dependency symlink are preserved.

## Verified on the installed revision

- Four stage units are active. Portal `127.0.0.1:43124`, backend `127.0.0.1:43125` and MCP `127.0.0.1:43126` returned the expected synthetic health response. PostgreSQL listens on `/srv/atoz-track-b-mvp/run/postgres/.s.PGSQL.5432` with no PostgreSQL TCP listener. The public listener inventory matched the prior snapshot.
- Application units use `trackb-mvp`, PostgreSQL uses `trackb-mvp-pg`, and all four use the dedicated slice with a one-CPU quota, 1.5 GiB memory high, 2 GiB memory maximum and 128 tasks. The slice used approximately 152 MiB and 39 tasks at inspection. Application units have loopback-only IP access and PostgreSQL is restricted to Unix sockets. Effective settings show `NoNewPrivileges=yes`, `ProtectSystem=strict`, `ProtectHome=yes` and `PrivateTmp=yes` for the stage units.
- Anonymous customer integration, admin integration and MCP calls each returned HTTP 401 through the deployed endpoints. The running systemd credential directories and unit configuration were checked without reading any values.
- Authenticated browser acceptance is pending. Chromium could not start with its sandbox enabled on the VPS. Scoped noninteractive sudo for the actual runtime peer role returned `sudo: a password is required`.
- The deployed compatibility launcher does not mount a synthetic lifecycle preview. The panels expose read-only setup status and disabled controls. Browser connection, asset selection, disconnect and expiry actions cannot be accepted on this revision. The privileged acceptance runner checks a dedicated synthetic asset grant on the deployed MCP endpoint before and after removal. Deployed authenticated MCP execution and revocation are pending the result of that run.
- Track A HEAD, tracked diff and worktree-status fingerprints matched the prior baseline. No change was made to the installed release, shared runtime, production, DNS, Cloudflare or hosted Supabase.

## Owner acceptance and rollback

From a private owner SSH terminal, run the workspace-local `scripts/readiness/accept-track-b-deployed-owner.sh`. The command uses narrowly scoped sudo as the two existing staging identities. It reads systemd credentials without printing them, uses the official SDK protocol schemas with the deployed SDK endpoint, verifies the runtime peer role and reports only pass/fail summaries. It adds one known synthetic grant and removes only that grant. Return the pass/fail lines only. Do not return any credential, token or database output.

Use Windows PowerShell `ssh.exe -N -o ExitOnForwardFailure=yes -o StrictHostKeyChecking=yes -L 127.0.0.1:43124:127.0.0.1:43124 atozadmin@178.16.139.145`. Compare the pinned ED25519 fingerprint with the owner-trusted record before connecting. Customer URL is `http://127.0.0.1:43124/workspace/3e7894b2-ff19-4ddb-a2ce-bc017625a46e/integrations` and admin URL is `http://127.0.0.1:43124/admin/integrations`. Read only the needed synthetic line from `/srv/atoz-track-b-mvp/credentials/portal-identities` in the owner's private terminal. Line 1 belongs to `customer@stage.example.test` and line 3 belongs to `admin@stage.example.test`.

Rollback, only on separate owner approval: `sudo /usr/bin/systemctl stop track-b-mvp-mcp.service track-b-mvp-portal.service track-b-mvp-backend.service track-b-mvp-postgres.service`. Check only those four units, confirm ports 43124–43126 and the dedicated socket are closed, retain the stage data and credential custody, and leave shared services alone. Rollback was not executed.

Private staging acceptance and production release are **NO-GO**. The stage uses the existing VPS, with $0 in additional recurring costs.
