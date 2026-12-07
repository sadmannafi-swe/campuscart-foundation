/**
 * Check a backup folder without touching any database: every file's checksum,
 * decryption (BACKUP_PASSPHRASE for encrypted backups) and document counts.
 *
 *   BACKUP_PASSPHRASE='…' npm run db:verify-backup -- backups/campuscart-2027-01-01T…
 */
import path from "node:path";
import { readManifest, verifyBackup } from "../server/lib/backup";
import { errorMessage } from "../server/lib/log";

const dir = process.argv[2];
if (!dir) {
  console.error("Usage: npm run db:verify-backup -- <backup folder>");
  process.exit(1);
}

try {
  const folder = path.resolve(dir);
  const manifest = await readManifest(folder);
  console.log(
    `Backup of "${manifest.database}" from ${manifest.created_at} (${manifest.encrypted ? "encrypted" : "not encrypted"}, ${manifest.consistency} read)`,
  );
  const result = await verifyBackup(folder, { passphrase: process.env["BACKUP_PASSPHRASE"] });
  if (!result.ok) {
    console.error(`✖ ${result.problems.length} problem(s):`);
    for (const p of result.problems) console.error(`  - ${p}`);
    process.exit(1);
  }
  console.log(`✓ ${result.collections} collections, ${result.documents} documents: all intact.`);
} catch (err) {
  console.error(`✖ ${errorMessage(err, 1000)}`);
  process.exit(1);
}
