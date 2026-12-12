import { createFileRoute, Link } from "@tanstack/react-router";
import { staticHead } from "@/lib/seo";
import { SiteLayout } from "@/components/layout/SiteLayout";
import { PageBreadcrumb } from "@/components/common/PageBreadcrumb";
import { LIVE_UNIVERSITIES } from "@shared/seo";
import { UNIVERSITIES } from "@shared/universities";

export const Route = createFileRoute("/universities/")({
  head: () => staticHead("/universities"),
  component: UniversitiesPage,
});

function UniversitiesPage() {
  const list = [...UNIVERSITIES].sort((a, b) => a.sort_order - b.sort_order);
  return (
    <SiteLayout>
      <div className="container-page max-w-4xl py-8">
        <PageBreadcrumb items={[{ label: "Home", to: "/" }, { label: "Universities" }]} />
        <h1 className="text-2xl font-semibold sm:text-3xl">Universities on CampusCart</h1>
        <p className="mt-3 text-muted-foreground">
          CampusCart gives each university its own marketplace, run by its verified students. It is
          open today at Daffodil International University. The others below are planned and not open
          yet.
        </p>
        <ul className="mt-8 grid gap-3 sm:grid-cols-2">
          {list.map((u) => {
            const live = LIVE_UNIVERSITIES.includes(u.slug);
            return (
              <li key={u.slug}>
                <Link
                  to="/universities/$universitySlug"
                  params={{ universitySlug: u.slug }}
                  className="flex h-full flex-col rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary"
                >
                  <span className="font-semibold">
                    {u.name} ({u.short_name})
                  </span>
                  <span
                    className={
                      live ? "mt-1 text-sm text-primary" : "mt-1 text-sm text-muted-foreground"
                    }
                  >
                    {live ? "Open now" : "Coming soon"}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </SiteLayout>
  );
}
