import { createFileRoute, redirect } from "@tanstack/react-router";

/** The home page's old address: the home page is the site's root. */
export const Route = createFileRoute("/diu")({
  beforeLoad: () => {
    throw redirect({ to: "/", replace: true });
  },
});
