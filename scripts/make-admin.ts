// Usage: npm run make-admin -- someone@example.com   (needs MONGODB_URI in .env.local)
import { randomUUID } from "node:crypto";
import { MongoClient } from "mongodb";

const email = process.argv[2]?.trim().toLowerCase();
if (!email) {
  console.error("Usage: npm run make-admin -- <email>");
  process.exit(1);
}
const client = new MongoClient(process.env["MONGODB_URI"] ?? "");
await client.connect();
const db = client.db(process.env["MONGODB_DB"] || "campuscart");
const users = db.collection("user");
const user = await users.findOne({ email }, { projection: { role: 1 } });
const r = await users.updateOne({ email }, { $set: { role: "admin" } });
// Role changes are audited wherever they happen (see the admin console's user history).
if (user && user["role"] !== "admin")
  await db.collection<{ _id: string; [key: string]: unknown }>("admin_audit_log").insertOne({
    _id: randomUUID(),
    actor_id: "cli:make-admin",
    action: "user_role_admin",
    target_type: "user",
    target_id: String(user._id),
    note: "Promoted with npm run make-admin",
    created_at: new Date(),
  });
console.log(
  r.matchedCount
    ? `✓ ${email} is now an admin`
    : `No account with e-mail ${email} — sign up first.`,
);
await client.close();
