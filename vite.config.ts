import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { withHomeFirstPaint } from "./src/lib/homeFirstPaint";

/**
 * Writes dist/diu.html next to index.html: the same page with the home page's header
 * and banner already in #root (src/lib/homeFirstPaint.ts). scripts/build-vercel.mjs
 * serves it for / and /diu.
 */
function homeFirstPaint(): Plugin {
  return {
    name: "campuscart:home-first-paint",
    apply: "build",
    async writeBundle({ dir }) {
      const out = dir ?? path.resolve(__dirname, "dist");
      const index = await readFile(path.join(out, "index.html"), "utf8");
      await writeFile(path.join(out, "diu.html"), withHomeFirstPaint(index));
    },
  };
}

export default defineConfig({
  plugins: [
    tanstackRouter({ target: "react", autoCodeSplitting: true }),
    react(),
    tailwindcss(),
    homeFirstPaint(),
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
      "@shared": path.resolve(__dirname, "shared"),
    },
  },
  server: {
    port: 5173,
    // The Express API runs on :3001 in development (npm run dev).
    proxy: { "/api": { target: "http://localhost:3001", changeOrigin: false } },
  },
  build: { outDir: "dist", sourcemap: false },
});
