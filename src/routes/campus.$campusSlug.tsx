import { createFileRoute, redirect } from "@tanstack/react-router";

/** Old campus links: CampusCart now serves DIU only. */
export const Route = createFileRoute("/campus/$campusSlug")({
  beforeLoad: () => {
    throw redirect({ to: "/diu", replace: true });
  },
});
