# Proposed Track B Git integration

HEAD and cached origin/main both resolve to c273b85f304c33aa89e2fc896eb637fa3b9ef76c with zero local cached divergence. No fetch, rebase, reset, merge, stage, commit or push ran. The common Git metadata is outside the writable worktree. Current changes are the preserved Batch 01–04 source plus the Batch 05 review, security and disposable acceptance changes.

The exact proposed commit allowlist is `.track-b-recovery/BATCH-05-COMMIT-PATHS.txt`. The recovery checksum manifest pins those source files. Recovery directories, including this allowlist, are not intended for the commit. Allowlisted groups are backend manifests/SDK/integrations/entrypoint and tests, frontend manifests/portal/routes/tests, and readiness SQL/scripts plus documentation/checkpoints. Package edits are prior approved batches. No secrets, runtime archives, browser output, database instances, dependencies or build artifacts belong in Git.

After explicit owner authorization, verify branch, HEAD, cached base, exact manifest, and an empty pre-existing index. If the upstream changed since this read, record the difference and seek owner direction. Use the existing branch. One possible sequence is backend integration, frontend portals, then database acceptance and release documentation. Build and test each combined revision where cross-file dependencies matter. An authorized single commit is also suitable.

For a separately authorized single commit, the exact staging and review operations are:

```sh
git status --short --branch
git rev-parse HEAD origin/main
git diff --cached --quiet
sha256sum -c .track-b-recovery/BATCH-05-PATHS.sha256
git --literal-pathspecs add --pathspec-from-file=.track-b-recovery/BATCH-05-COMMIT-PATHS.txt
git diff --cached --name-only
git diff --cached --check
git diff --cached --stat
git commit -m "Prepare Track B integrations for private staging acceptance"
```

Compare the staged list to the allowlist and inspect the staged content for credentials before committing. These commands require scoped approval for Git administrative paths. No global config or other branch changes are needed.

After a separate authorization to publish remotely, query the approved repo and branch read-only and verify the base, then push only the existing Track B branch to origin without force. Use `git ls-remote --heads origin refs/heads/main refs/heads/feature/track-b-seo-google-integrations` and, after confirming the authorized target, `git push origin HEAD:refs/heads/feature/track-b-seo-google-integrations`. Open a draft PR from that branch into main with the Batch 05 report and isolated test evidence. Use a reviewed local body file with `gh pr create --repo atozgrowth/AtoZ-GrowthSuite --draft --base main --head feature/track-b-seo-google-integrations --title "Track B private staging readiness" --body-file <approved-body-file>`. No merge, deployment or production release follows automatically.
