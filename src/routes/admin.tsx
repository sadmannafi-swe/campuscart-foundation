import { createFileRoute, redirect } from "@tanstack/react-router";

/**
 * /admin is not the admin console (that is /ccadmingo, for signed-in admins only).
 * Every /admin address goes to the home page; scripts/build-vercel.mjs does the same
 * before the app loads.
 */
export const Route = createFileRoute("/admin")({
  beforeLoad: () => {
    throw redirect({ to: "/diu", replace: true });
  },
});
