import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: { "@": path.resolve(__dirname, "src"), "@shared": path.resolve(__dirname, "shared") },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "shared/**/*.test.ts", "server/**/*.test.ts"],
    // Fails in CI (or with REQUIRE_TEST_DB=1) when the API tests would be skipped;
    // warns loudly when run locally without a test database.
    globalSetup: ["./server/testDbGuard.ts"],
    testTimeout: 20000,
    hookTimeout: 30000,
  },
});
