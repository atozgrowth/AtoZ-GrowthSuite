# Track B private portal lifecycle candidate

## Deployed baseline

The owner reported passing deployed synthetic customer and admin API sign-in, panels, tenant and role denial, sign-out, the PostgreSQL peer role and tenant RLS, and systemd credential readability. All 19 deployed MCP tools passed with separate receipts, anonymous and foreign-grant denial, and denial after removal of the dedicated grant. The deployed stage used 352 MiB of disk. The running revision remains `f4fb8f27b9d4fe62ee460662fbafe3e368a4bc74`.

## Why the preview returned 404

The dedicated private backend registered the portal without its optional fixture preview. That left `preview: null` and omitted the POST route. The dedicated portal proxy also omitted the preview path from its narrow forwarding allowlist. The UI already supported the same fixture contract. The correction connects the existing in-memory implementation to just the two fixed synthetic stage owners and the existing designated synthetic admin. The loopback proxy forwards only POST on the exact workspace preview path. The backend still authenticates and checks owner identity, allowed assets and revisions. Customer simulations use fixture adapters only. Admin access remains read-only apart from the existing owner-authorized support view. The normal application launcher retains its existing development-only fixture gate. PostgreSQL persistence, provider OAuth, live integrations and MCP remain unchanged.

## Candidate verification and update

The targeted browser candidate test starts the compiled backend and portal on an isolated CI runner, signs in through the UI, exercises fixture approval, asset selection, expiry, refresh, disconnect and reconnect, and checks customer and admin boundaries. It never reuses deployed credentials or contacts providers. Passing this test is candidate acceptance. The owner verifies the actual deployed browser after any separately approved update.

The private update installs a new immutable release using the corrected parent permissions, switches only the stage `current` symlink and restarts the stage backend and portal. Expect a brief portal interruption and sign-in again because stage sessions are held in memory. The new preview state is also in memory. No database migration, PostgreSQL or MCP restart, credential change or key rotation is necessary. Persisted records stay in place. Rollback atomically points `current` back to `f4fb8f27b9d4fe62ee460662fbafe3e368a4bc74` and restarts those same two units.

Minimum smoke checks after approval are the three loopback health endpoints, the running revision, customer sign-in and fixture connect/asset/expiry/refresh/disconnect actions, customer rejection at the admin route, admin integration registry access, and visible disabled live controls. Confirm the MCP and PostgreSQL units kept their existing processes. The SSH command and customer/admin URLs are in the [deployed staging handoff](deployed-staging-acceptance.md).

**Production release remains NO-GO.**
