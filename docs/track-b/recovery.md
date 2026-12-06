# Track B recovery

Keep the existing worktree and branch. Git metadata is outside the workspace-write boundary. A future local commit needs scoped approval to stage the reviewed file list in the Track B index and write objects and the existing Track B ref. Exclude recovery archives from the commit.

Recovery archives live in the worktree's `.track-b-recovery/` directory. The archive files are Git-ignored. The Batch 01 archive preserves the starting checkpoint, report and integration source. The Batch 02 archive preserves the complete Track B source, frontend manifests, tests and documentation. They exclude Git metadata, environment files, installed packages, build outputs, credentials and browser traces.

From the Track B root, verify and inspect the archives.

```sh
sha256sum -c .track-b-recovery/archives.sha256
tar -tzf .track-b-recovery/batch-02-source.tar.gz
```

If files need restoration, extract into a fresh temporary directory first and compare against the actual worktree. Restore only the intended files after checking for concurrent edits.

```sh
track_b_restore_dir=$(mktemp -d /tmp/track-b-restore.XXXXXX)
tar -xzf .track-b-recovery/batch-02-source.tar.gz -C "$track_b_restore_dir"
(cd "$track_b_restore_dir" && sha256sum -c PATHS.sha256)
```

Run the backend and frontend builds/tests. The inherited startup test needs temporary loopback. Set `TRACK_B_TEST_LOOPBACK=1` when allowed to exercise the crawler socket test as well. Review the [resource registry](project-resource-registry.md) before any external validation. Continue from [TRACK_B_RESUME.md](../../TRACK_B_RESUME.md).

## Batch 03 archive

The same verification workflow applies to `.track-b-recovery/batch-03-source.tar.gz`. Its source list and hashes are saved separately as `.track-b-recovery/BATCH-03-PATHS.sha256`, and the archive carries its own `PATHS.sha256` for extraction verification. The original Batch 02 manifest remains historical. Use a fresh directory and review the difference before restoring Batch 03 files. No database files or SDK installs are included.

## Batch 04 archive

Verify `.track-b-recovery/batch-04-source.tar.gz` using `archives.sha256`, and compare the current source against `BATCH-04-PATHS.sha256`. The archive includes its copy of `PATHS.sha256` for verification after a fresh temporary extraction. Historical manifests and archives are preserved. Existing recovery exclusions also apply to disposable databases and browser captures.

## Batch 05 archive

Use `archives.sha256` to verify `batch-05-source.tar.gz`. Verify the current reviewed source with `BATCH-05-PATHS.sha256`, or extract to a fresh directory and verify the bundled `PATHS.sha256`. The adjacent `BATCH-05-COMMIT-PATHS.txt` lists only the proposed source files for a future authorized commit. Node, PostgreSQL and browser temporary files and all credentials are excluded.
