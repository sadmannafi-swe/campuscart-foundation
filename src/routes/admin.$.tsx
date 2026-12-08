import { createFileRoute, redirect } from "@tanstack/react-router";

/** Old /admin/... pages: the home page, like /admin itself. */
export const Route = createFileRoute("/admin/$")({
  beforeLoad: () => {
    throw redirect({ to: "/diu", replace: true });
  },
});
