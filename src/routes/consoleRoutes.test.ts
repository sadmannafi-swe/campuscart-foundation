import { describe, expect, it } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { createMemoryHistory, createRouter } from "@tanstack/react-router";
import { routeTree } from "@/routeTree.gen";

// Which page each address opens, resolved by the app's real route tree. The catch-all
// for unknown console addresses once also caught /ccadmingo itself and sent admins home.
const router = createRouter({
  routeTree,
  history: createMemoryHistory(),
  context: { queryClient: new QueryClient() },
});
const page = (path: string) => router.matchRoutes(path, {}).at(-1)?.routeId;

describe("admin console addresses", () => {
  it("/ccadmingo opens the console, not the catch-all", () => {
    expect(page("/ccadmingo")).toBe("/ccadmingo/");
    expect(page("/ccadmingo/")).toBe("/ccadmingo/");
  });

  it("each console section opens its own page", () => {
    for (const section of [
      "products",
      "users",
      "payments",
      "complaints",
      "analytics",
      "contact-settings",
    ])
      expect(page(`/ccadmingo/${section}`)).toBe(`/ccadmingo_/${section}`);
  });

  it("any other console address goes to the catch-all (which sends it home)", () => {
    expect(page("/ccadmingo/settings")).toBe("/ccadmingo_/$");
    expect(page("/ccadmingo/products/extra")).toBe("/ccadmingo_/$");
  });
});
