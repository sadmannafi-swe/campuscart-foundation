import type { ReactNode } from "react";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { MobileBottomNav } from "@/components/layout/MobileBottomNav";
import { SITE_LAYOUT_CLASS, SITE_MAIN_CLASS } from "@/lib/layoutClasses";

export function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <div className={SITE_LAYOUT_CLASS}>
      <Header />
      {/* At least a screen tall: the footer always starts below the fold, so it can't
          show while a page loads and then jump away (a layout shift) when content arrives. */}
      <main className={SITE_MAIN_CLASS}>{children}</main>
      <Footer />
      <MobileBottomNav />
    </div>
  );
}
