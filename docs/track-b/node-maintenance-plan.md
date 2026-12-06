# Owner-authorized Node runtime maintenance plan

Observed December 6, 2026. Shared shell Node is 22.23.2. Both current Dockerfiles use the floating node:22-alpine build line and the backend runtime uses it as well. Existing build and test evidence is for the observed shell version. Deployed image and Track A runtime versions were not inferred from source.

The official 22.23.5 LTS security release is the minimum verified November fix level on the 22.x line. The active-line advisories include high-severity HTTP/2 issues and fixes for TLS policy isolation, proxy credential redaction and the underlying SQLite library. Verify the latest supported patched 22.x artifact and checksum again before execution. Npm advisories do not clear the Node runtime. [Official 22.23.5 LTS release](https://nodejs.org/en/blog/release/v22.23.5) · [November security advisories](https://nodejs.org/en/blog/vulnerability/november-2026-security-releases/)

1. Obtain explicit owner approval for scope, timing and target. Prefer a digest-pinned isolated build/runtime artifact for Track B staging. No shared runtime replacement is required to validate Batch 05.
2. Inventory current image digests, service entrypoints, health checks, lockfile compatibility and Track A dependency on shared Node with the relevant owner. Preserve rollback artifacts, previous runtime/launch references and approved service snapshots.
3. Verify official checksums/signatures and image provenance. Build sequentially under the patched version, run backend and frontend build/test, SQLite reopen and vault tests, official MCP SDK tests, browser regression and both audits. Compare loader/native behavior, startup and health on an isolated target. Check the pinned SDK and frontend Node engine requirements against the candidate.
4. Schedule a separately authorized maintenance window if shared services need any replacement. Set timing, duration and rollback threshold with both track owners. Drain requests and workers, avoid parallel restarts, and verify Track A independently. Revert service references/image digest and restore verified artifacts if health, auth, portal, provider or gateway behavior regresses. A rollback to an older runtime restores availability and requires reassessment before exposure.

No runtime install, Dockerfile edit, service restart or maintenance window was performed in Batch 04.
