import type { ReactNode } from "react";
import { SiteLayout } from "@/components/layout/SiteLayout";
import { PageBreadcrumb } from "@/components/common/PageBreadcrumb";

/** When the help and policy pages last changed: shown at the top of each. */
export const POLICIES_UPDATED = "12 December 2026";

/** A help or policy page: breadcrumb, h1, "last updated", then readable sections. */
export function LegalPage({
  title,
  intro,
  updated = POLICIES_UPDATED,
  children,
}: {
  title: string;
  intro?: ReactNode;
  updated?: string | null;
  children: ReactNode;
}) {
  return (
    <SiteLayout>
      <div className="container-page max-w-3xl py-6 sm:py-10">
        <PageBreadcrumb items={[{ label: "Home", to: "/" }, { label: title }]} />
        <h1 className="font-display text-2xl font-semibold sm:text-3xl">{title}</h1>
        {updated && <p className="mt-2 text-sm text-muted-foreground">Last updated {updated}</p>}
        {intro && <div className="mt-5 text-base leading-relaxed text-foreground/85">{intro}</div>}
        <div className="legal-prose mt-8 space-y-9">{children}</div>
      </div>
    </SiteLayout>
  );
}

/** One titled part of a policy page. */
export function LegalSection({
  id,
  title,
  children,
}: {
  id?: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={id ? `${id}-h` : undefined} className="scroll-mt-24">
      <h2 id={id ? `${id}-h` : undefined} className="text-lg font-semibold sm:text-xl">
        {title}
      </h2>
      <div className="mt-3 space-y-3 text-[15px] leading-relaxed text-foreground/85">
        {children}
      </div>
    </section>
  );
}

/** A bulleted list with the site's spacing. */
export function LegalList({ children }: { children: ReactNode }) {
  return <ul className="list-disc space-y-1.5 pl-5 marker:text-muted-foreground">{children}</ul>;
}
