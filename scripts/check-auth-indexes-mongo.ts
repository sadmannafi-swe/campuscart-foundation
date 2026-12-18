/**
 * READ-ONLY check of the Better Auth collections: are the lookup indexes there, and are
 * any must-be-unique values duplicated? Prints counts only (never e-mails, tokens or ids)
 * and never writes: it runs listIndexes and aggregations only.
 *
 *   npm run check:auth-indexes:mongo      # the MongoDB source / rollback database (MONGODB_URI, MONGODB_DB)
 *
 * Exit code 0 = everything as expected, 1 = something needs attention, 2 = not configured.
 */
import { MongoClient } from "mongodb";
import { auditAuthIndexes } from "../server/lib/mongoAuthIndexAudit";

const uri = process.env["MONGODB_URI"];
if (!uri) {
  console.error("MONGODB_URI is not set (put it in .env.local; never paste it into a chat).");
  process.exit(2);
}
const dbName = process.env["MONGODB_DB"] || "campuscart";

const client = new MongoClient(uri, {
  appName: "campuscart-auth-index-check",
  readPreference: "secondaryPreferred",
  serverSelectionTimeoutMS: 10_000,
});
try {
  await client.connect();
  const audit = await auditAuthIndexes(client.db(dbName));
  console.log(`Database: ${dbName}\n\nIndexes:`);
  for (const i of audit.indexes) {
    const state = !i.present ? "MISSING" : i.ok ? "ok" : "present but NOT unique";
    console.log(
      `  ${i.ok ? "✓" : "✗"} ${i.collection} ${JSON.stringify(i.key)} — ${state} (${i.owner})`,
    );
  }
  console.log("\nDuplicates (must be 0):");
  for (const d of audit.duplicates)
    console.log(
      `  ${d.duplicateValues === 0 ? "✓" : "✗"} ${d.name}: ${d.duplicateValues} duplicated value(s), ${d.affectedDocuments} document(s)`,
    );
  const problems =
    audit.indexes.some((i) => !i.ok) || audit.duplicates.some((d) => d.duplicateValues > 0);
  console.log(
    problems
      ? "\nSomething needs attention. Better Auth creates its indexes on first use; a missing unique index usually means duplicates exist."
      : "\nAll good.",
  );
  process.exitCode = problems ? 1 : 0;
} finally {
  await client.close();
}
