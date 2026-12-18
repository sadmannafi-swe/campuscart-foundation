// Usage: npm run make-admin -- someone@example.com   (needs DATABASE_URL in .env.local)
// Promotes an existing account to admin and records it in the admin audit log, in one
// transaction. Prints only the e-mail you passed in.
import { randomUUID } from "node:crypto";
import pg from "pg";
import { pgConfig } from "../server/lib/pgSession";

const email = process.argv[2]?.trim().toLowerCase();
if (!email) {
  console.error("Usage: npm run make-admin -- <email>");
  process.exit(1);
}
const url = process.env["DATABASE_URL"]?.trim();
if (!url) {
  console.error("DATABASE_URL is not set (put it in .env.local; never paste it into a chat).");
  process.exit(2);
}
const client = new pg.Client(
  pgConfig<pg.ClientConfig>(url, { application_name: "campuscart-make-admin" }),
);
await client.connect();
try {
  await client.query("BEGIN");
  const { rows } = await client.query<{ id: string; role: string | null }>(
    `SELECT id, role FROM "user" WHERE lower(email) = $1 FOR UPDATE`,
    [email],
  );
  const user = rows[0];
  if (!user) {
    await client.query("ROLLBACK");
    console.log(`No account with e-mail ${email} — sign up first.`);
  } else {
    await client.query(`UPDATE "user" SET role = 'admin', "updatedAt" = now() WHERE id = $1`, [
      user.id,
    ]);
    // Role changes are audited wherever they happen (see the admin console's user history).
    if (user.role !== "admin")
      await client.query(
        `INSERT INTO admin_audit_log (id, actor_id, action, target_type, target_id, note, created_at)
         VALUES ($1, 'cli:make-admin', 'user_role_admin', 'user', $2, 'Promoted with npm run make-admin', now())`,
        [randomUUID(), user.id],
      );
    await client.query("COMMIT");
    console.log(`✓ ${email} is now an admin`);
  }
} catch (err) {
  await client.query("ROLLBACK").catch(() => {});
  throw err;
} finally {
  await client.end();
}
