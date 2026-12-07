import { createApp } from "./app";
import { assertSafeDevDatabase, UnsafeDatabaseError } from "./lib/dbSafety";

try {
  assertSafeDevDatabase(process.env);
} catch (err) {
  if (!(err instanceof UnsafeDatabaseError)) throw err;
  console.error(`\n✖ ${err.message}\n`);
  process.exit(1);
}

const port = Number(process.env["API_PORT"] ?? 3001);
createApp().listen(port, () => {
  console.log(`CampusCart API on http://localhost:${port}`);
});
