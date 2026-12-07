import type { ReactNode } from "react";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { MobileBottomNav } from "@/components/layout/MobileBottomNav";

export function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col overflow-x-hidden pb-[calc(4rem+env(safe-area-inset-bottom))] lg:pb-0">
      <Header />
      {/* At least a screen tall: the footer always starts below the fold, so it can't
          show while a page loads and then jump away (a layout shift) when content arrives. */}
      <main className="min-h-screen flex-1">{children}</main>
      <Footer />
      <MobileBottomNav />
    </div>
  );
}
