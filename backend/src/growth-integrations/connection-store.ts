import { openSync, closeSync, fstatSync, constants } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

export type Revisioned = { revision: number };
export interface ConnectionStore {
  read<T extends Revisioned>(tenant: string, key: string): T | null;
  compareAndSet<T extends Revisioned>(tenant: string, key: string, expectedRevision: number, record: T): boolean;
}

/** Local fixture persistence. Each write is an atomic revision compare-and-set, including its audit metadata. */
export class LocalConnectionStore implements ConnectionStore {
  private readonly db: DatabaseSync;

  constructor(filename: string) {
    // The caller must supply an isolated, owner-controlled directory.
    if (filename !== ':memory:') {
      const file = openSync(filename, constants.O_CREAT | constants.O_RDWR | constants.O_NOFOLLOW | constants.O_NONBLOCK, 0o600);
      try {
        const info = fstatSync(file);
        if (!info.isFile() || info.nlink !== 1 || info.uid !== process.getuid?.() || (info.mode & 0o077) !== 0) {
          throw new Error('Fixture database must be a private, owner-controlled regular file');
        }
      } finally { closeSync(file); }
    }
    this.db = new DatabaseSync(filename);
    this.db.exec(`
      PRAGMA busy_timeout = 1000;
      CREATE TABLE IF NOT EXISTS track_b_records (
        tenant TEXT NOT NULL, record_key TEXT NOT NULL, revision INTEGER NOT NULL, body TEXT NOT NULL,
        PRIMARY KEY (tenant, record_key)
      ) STRICT;
    `);
  }

  read<T extends Revisioned>(tenant: string, key: string): T | null {
    const row = this.db.prepare('SELECT body FROM track_b_records WHERE tenant = ? AND record_key = ?').get(tenant, key);
    return row ? JSON.parse(String(row.body)) as T : null;
  }

  compareAndSet<T extends Revisioned>(tenant: string, key: string, expectedRevision: number, record: T): boolean {
    if (!Number.isSafeInteger(record.revision) || expectedRevision < 0 || record.revision !== expectedRevision + 1) return false;
    const body = JSON.stringify(record);
    if (Buffer.byteLength(body) > 131072) return false;
    const result = expectedRevision === 0
      ? this.db.prepare('INSERT OR IGNORE INTO track_b_records VALUES (?, ?, ?, ?)').run(tenant, key, record.revision, body)
      : this.db.prepare('UPDATE track_b_records SET revision = ?, body = ? WHERE tenant = ? AND record_key = ? AND revision = ?')
        .run(record.revision, body, tenant, key, expectedRevision);
    return result.changes === 1;
  }

  close() { this.db.close(); }
}
