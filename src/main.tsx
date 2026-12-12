import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient } from "@tanstack/react-query";
import { createRouter, RouterProvider } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { retryQuery } from "./lib/api";
import { startAnalytics } from "./lib/analytics";
import { takeResetTokenFromAddress } from "./lib/resetToken";
import { FIRST_PAINT_ATTR } from "./lib/firstPaintFlag";
import { dropAllDefaults, dropDefaultJsonLd, watchHeadDefaults } from "./lib/headDefaults";
import "./styles.css";

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: retryQuery, refetchOnWindowFocus: true } },
});

// Before the router (and analytics) read the address: see src/lib/resetToken.ts.
takeResetTokenFromAddress();

const router = createRouter({
  routeTree,
  context: { queryClient },
  scrollRestoration: true,
  defaultPreload: "intent",
  defaultPreloadStaleTime: 0,
  // Pages cross-fade where the browser supports the View Transitions API.
  defaultViewTransition: true,
});

// A navigation that starts while the previous page's cross-fade is still running (a
// redirect, a quick double tap) makes the browser skip that animation and reject its
// promise. Nothing is wrong — the new page still shows — so don't report it as an error.
window.addEventListener("unhandledrejection", (e) => {
  const r = e.reason as { name?: string; message?: string } | null;
  if (r?.name === "AbortError" && /Transition was skipped/.test(r.message ?? ""))
    e.preventDefault();
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

// Each page's own title and description replace index.html's defaults as it renders.
watchHeadDefaults();
// The HTML's head tags describe the page it was served for: once the visitor moves to
// another page, whatever of them is left goes.
const firstPath = window.location.pathname;
const stopWatchingPath = router.subscribe("onRendered", ({ toLocation }) => {
  if (toLocation.pathname === firstPath) return dropDefaultJsonLd(document);
  dropAllDefaults(document.head);
  stopWatchingPath();
});

startAnalytics();

const root = createRoot(document.getElementById("root")!);
const render = () =>
  root.render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  );
// The home page arrives with a prerendered header and banner in #root (diu.html,
// src/lib/homeFirstPaint.ts), which React's first render replaces. So there, render once
// the page's code has loaded: rendering earlier would blank them while it downloads.
// Every other page starts empty and renders at once, which splits the startup work into
// shorter tasks.
if (document.documentElement.hasAttribute(FIRST_PAINT_ATTR)) void router.load().finally(render);
else render();
