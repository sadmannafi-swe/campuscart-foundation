import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { withHomeFirstPaint } from "./src/lib/homeFirstPaint";
import { brandAssets } from "./src/lib/brand";
import {
  categorySeo,
  categorySlugs,
  homeSeo,
  STATIC_SEO,
  universitySeo,
  UNIVERSITIES_FOR_SEO,
  withPageSeo,
  type PageSeo,
} from "./shared/seo";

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
      await writeFile(
        path.join(out, "diu.html"),
        withPageSeo(withHomeFirstPaint(index), homeSeo(brandAssets.mainLogo)),
      );
    },
  };
}

/** A fixed public page the build writes with its own head tags. */
interface SeoPageFile {
  path: string;
  query?: [string, string];
  file: string;
}

/**
 * Writes dist/seo/*.html: index.html with each fixed public page's own title,
 * description, canonical address, social tags and structured data (shared/seo.ts), so
 * search engines and link previews read them without running the app. Also
 * dist/seo/pages.json, from which scripts/build-vercel.mjs routes each address to its file.
 */
function seoPages(): Plugin {
  return {
    name: "campuscart:seo-pages",
    apply: "build",
    async writeBundle({ dir }) {
      const out = dir ?? path.resolve(__dirname, "dist");
      const index = await readFile(path.join(out, "index.html"), "utf8");
      const pages: { path: string; query?: [string, string]; name: string; seo: PageSeo }[] = [
        ...Object.entries(STATIC_SEO).map(([p, seo]) => ({ path: p, name: p.slice(1), seo })),
        ...UNIVERSITIES_FOR_SEO.map((slug) => ({
          path: `/universities/${slug}`,
          name: `universities-${slug}`,
          seo: universitySeo(slug)!,
        })),
        ...categorySlugs().map((slug) => ({
          path: "/products",
          query: ["category", slug] as [string, string],
          name: `category-${slug}`,
          seo: categorySeo(slug)!,
        })),
      ];
      await mkdir(path.join(out, "seo"), { recursive: true });
      const manifest: SeoPageFile[] = [];
      for (const page of pages) {
        const file = `/seo/${page.name}.html`;
        await writeFile(path.join(out, file), withPageSeo(index, page.seo));
        manifest.push({ path: page.path, ...(page.query ? { query: page.query } : {}), file });
      }
      await writeFile(path.join(out, "seo/pages.json"), JSON.stringify(manifest, null, 2));
    },
  };
}

export default defineConfig({
  plugins: [
    tanstackRouter({ target: "react", autoCodeSplitting: true }),
    react(),
    tailwindcss(),
    homeFirstPaint(),
    seoPages(),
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
