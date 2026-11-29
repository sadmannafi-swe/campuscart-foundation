import { createFileRoute, redirect } from "@tanstack/react-router";

/** CampusCart is the DIU marketplace: the DIU home is the first page. */
export const Route = createFileRoute("/")({
  beforeLoad: () => {
    throw redirect({ to: "/diu", replace: true });
  },
});
