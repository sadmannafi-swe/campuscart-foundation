// Prisma CLI settings. Migrations use the direct (unpooled) Neon connection: DIRECT_URL,
// falling back to DATABASE_URL for a local database. The running app connects through
// server/lib/prisma.ts with the pooled DATABASE_URL.
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: { url: process.env["DIRECT_URL"] || process.env["DATABASE_URL"] || "" },
});
