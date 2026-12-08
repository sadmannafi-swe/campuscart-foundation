import { createFileRoute, redirect } from "@tanstack/react-router";

/** /ccadmingo/<anything that is not a console page>: the home page. */
export const Route = createFileRoute("/ccadmingo_/$")({
  beforeLoad: () => {
    throw redirect({ to: "/diu", replace: true });
  },
});
