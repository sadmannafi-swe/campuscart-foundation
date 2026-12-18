/**
 * READ-ONLY check of the Better Auth tables on PostgreSQL: are the lookup indexes there,
 * and are any must-be-unique values duplicated? Prints counts only (never e-mails, tokens
 * or ids) and never writes: it reads the catalog and runs counting queries.
 *
 *   npm run check:auth-indexes            # uses DATABASE_URL from .env.local
 *   npm run check:auth-indexes:mongo      # the MongoDB source / rollback database
 *
 * Exit code 0 = everything as expected, 1 = something needs attention, 2 = not configured.
 */
import pg from "pg";
import { pgConfig } from "../server/lib/pgSession";
import { auditAuthIndexes } from "../server/lib/authIndexAudit";
import { databaseHostOf, databaseNameOf } from "../server/lib/prisma";

const url = process.env["DATABASE_URL"]?.trim();
if (!url) {
  console.error("DATABASE_URL is not set (put it in .env.local; never paste it into a chat).");
  process.exit(2);
}

const client = new pg.Client(
  pgConfig<pg.ClientConfig>(url, { application_name: "campuscart-auth-index-check" }),
);
try {
  await client.connect();
  // Belt and braces: this session cannot write even by mistake.
  await client.query("SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY");
  const audit = await auditAuthIndexes(client);
  console.log(`Database: ${databaseNameOf(url)} on ${databaseHostOf(url)}\n\nIndexes:`);
  for (const i of audit.indexes) {
    const state = !i.present ? "MISSING" : i.ok ? "ok" : "present but NOT unique";
    console.log(
      `  ${i.ok ? "✓" : "✗"} ${i.table} (${i.columns.join(", ")}) — ${state} (${i.owner})`,
    );
  }
  console.log("\nDuplicates (must be 0):");
  for (const d of audit.duplicates)
    console.log(
      `  ${d.duplicateValues === 0 ? "✓" : "✗"} ${d.name}: ${d.duplicateValues} duplicated value(s), ${d.affectedRows} row(s)`,
    );
  const problems =
    audit.indexes.some((i) => !i.ok) || audit.duplicates.some((d) => d.duplicateValues > 0);
  console.log(
    problems
      ? "\nSomething needs attention. Indexes come from the Prisma migrations: run `npx prisma migrate status`."
      : "\nAll good.",
  );
  process.exitCode = problems ? 1 : 0;
} finally {
  await client.end();
}
