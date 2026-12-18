/**
 * Check a backup folder without touching any database: every file's checksum,
 * decryption (BACKUP_PASSPHRASE for encrypted backups) and row/document counts.
 * Works for PostgreSQL backups (db:backup) and MongoDB backups (db:mongo-backup).
 *
 *   BACKUP_PASSPHRASE='…' npm run db:verify-backup -- backups/campuscart-2027-01-01T…
 */
import path from "node:path";
import * as pgBackup from "../server/lib/backup";
import * as mongoBackup from "../server/lib/mongoBackup";
import { errorMessage } from "../server/lib/log";

const dir = process.argv[2];
if (!dir) {
  console.error("Usage: npm run db:verify-backup -- <backup folder>");
  process.exit(1);
}

try {
  const folder = path.resolve(dir);
  const passphrase = process.env["BACKUP_PASSPHRASE"];
  const format = await pgBackup.backupFormatOf(folder);
  let ok: boolean;
  let problems: string[];
  if (format === mongoBackup.BACKUP_FORMAT) {
    const manifest = await mongoBackup.readManifest(folder);
    console.log(
      `MongoDB backup of "${manifest.database}" from ${manifest.created_at} (${manifest.encrypted ? "encrypted" : "not encrypted"}, ${manifest.consistency} read)`,
    );
    const r = await mongoBackup.verifyBackup(folder, { passphrase });
    ({ ok, problems } = r);
    if (ok) console.log(`✓ ${r.collections} collections, ${r.documents} documents: all intact.`);
  } else {
    const manifest = await pgBackup.readManifest(folder);
    console.log(
      `PostgreSQL backup of "${manifest.database}" from ${manifest.created_at} (${manifest.encrypted ? "encrypted" : "not encrypted"}, ${manifest.migrations.length} schema migrations)`,
    );
    const r = await pgBackup.verifyBackup(folder, { passphrase });
    ({ ok, problems } = r);
    if (ok) console.log(`✓ ${r.tables} tables, ${r.rows} rows: all intact.`);
  }
  if (!ok) {
    console.error(`✖ ${problems.length} problem(s):`);
    for (const p of problems) console.error(`  - ${p}`);
    process.exit(1);
  }
} catch (err) {
  console.error(`✖ ${errorMessage(err, 1000)}`);
  process.exit(1);
}
