---
name: track-b-mcp-contract-review
description: Verify an offline Growth Suite MCP integration contract, especially tenant collisions, stale grants and receipt redaction. Use for Track B registry, fixture and authorization changes.
---

Read the local project resource registry and current checkpoint before selecting the contract. Trace one tool from registration through scope checks to the structured output and audit event.

When reviewing tenant isolation, seed two synthetic owners with the **same asset ID** and distinct results. Exercise both through the existing private harness. Remove access for one owner and verify the other owner's result still works. Check the receipt and metadata-only audit without logging report rows or credential references.

Reuse the existing test runner and TypeScript build. For the private fixture seam, run these from the Track B root:

```sh
(cd backend && node --import ./test/setup.mjs --import tsx src/growth-integrations/private-tools.test.ts)
npm --prefix backend run build
```

Use existing local dependencies. Stop at a prerequisite that would require external access or new authorization. Record fixture and live evidence separately in the checkpoint.
