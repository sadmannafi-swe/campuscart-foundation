import type { ReactNode } from "react";
import { useRouterState } from "@tanstack/react-router";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { MobileBottomNav } from "@/components/layout/MobileBottomNav";
import { SITE_LAYOUT_CLASS, SITE_MAIN_CLASS } from "@/lib/layoutClasses";

/** The homepage path: the only page with the full CampusCart footer. */
const HOME_PATH = "/";

export function SiteLayout({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  return (
    <div className={SITE_LAYOUT_CLASS}>
      <Header />
      {/* At least a screen tall: the footer always starts below the fold, so it can't
          show while a page loads and then jump away (a layout shift) when content arrives. */}
      <main className={SITE_MAIN_CLASS}>{children}</main>
      {/* The full footer belongs to the homepage only (legal and help links live there). */}
      {pathname === HOME_PATH && <Footer />}
      <MobileBottomNav />
    </div>
  );
}
