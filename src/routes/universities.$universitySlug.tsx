import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { pageHead } from "@/lib/seo";
import { SiteLayout } from "@/components/layout/SiteLayout";
import { PageBreadcrumb } from "@/components/common/PageBreadcrumb";
import { EmptyState } from "@/components/common/StateBlocks";
import { CatalogResults } from "@/components/commerce/CatalogResults";
import { useCatalog } from "@/lib/liveCatalog";
import { CATEGORY_INTROS, LIVE_UNIVERSITIES, universitySeo } from "@shared/seo";
import { PRODUCT_CATEGORY_NAMES } from "@shared/catalog";
import { universityBySlug } from "@shared/universities";

/**
 * A university's page on CampusCart: what its marketplace offers, with its newest
 * listings. Universities whose marketplace isn't open say so plainly and stay out of
 * search results (shared/seo.ts universitySeo).
 */
export const Route = createFileRoute("/universities/$universitySlug")({
  loader: ({ params }) => {
    const university = universityBySlug(params.universitySlug);
    if (!university) throw notFound();
    return { university, live: LIVE_UNIVERSITIES.includes(university.slug) };
  },
  head: ({ params }) => {
    const seo = universitySeo(params.universitySlug);
    return seo ? pageHead(seo) : { meta: [{ title: "Page not found — CampusCart" }] };
  },
  component: UniversityPage,
});

const SERVICES = [
  {
    to: "/products",
    title: "Marketplace",
    text: "Products from verified student stores, with prices in taka.",
  },
  { to: "/stores", title: "Student stores", text: "Every approved store and what it sells." },
  {
    to: "/preowned",
    title: "Pre-Owned",
    text: "Used books, gadgets and more, sold by students directly.",
  },
  {
    to: "/basha",
    title: "BashaLagbe",
    text: "Rooms, flats and roommates near campus, listed by students.",
  },
  {
    to: "/blood",
    title: "Blood donation",
    text: "Student donors and blood requests in the campus community.",
  },
] as const;

function UniversityPage() {
  const { university: u, live } = Route.useLoaderData();
  const crumbs = [
    { label: "Home", to: "/" as const },
    { label: "Universities", to: "/universities" as const },
    { label: u.short_name },
  ];
  if (!live)
    return (
      <SiteLayout>
        <div className="container-page max-w-3xl py-8">
          <PageBreadcrumb items={crumbs} />
          <h1 className="text-2xl font-semibold sm:text-3xl">
            {u.short_name} CampusCart is coming soon
          </h1>
          <p className="mt-3 text-muted-foreground">
            The {u.name} ({u.short_name}) marketplace isn't open yet, so there are no {u.short_name}{" "}
            stores or listings on CampusCart today. CampusCart is open at Daffodil International
            University.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              to="/universities/$universitySlug"
              params={{ universitySlug: "diu" }}
              className="inline-flex items-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
            >
              Visit DIU CampusCart
            </Link>
            <Link
              to="/universities"
              className="inline-flex items-center rounded-md border border-input px-4 py-2 text-sm font-medium hover:bg-accent"
            >
              All universities
            </Link>
          </div>
        </div>
      </SiteLayout>
    );
  return <LiveUniversity name={u.name} shortName={u.short_name} crumbs={crumbs} />;
}

function LiveUniversity({
  name,
  shortName,
  crumbs,
}: {
  name: string;
  shortName: string;
  crumbs: { label: string; to?: "/" | "/universities" }[];
}) {
  const latest = useCatalog({ sort: "newest" }, { limit: 8 });
  return (
    <SiteLayout>
      <div className="container-page py-8">
        <PageBreadcrumb items={crumbs} />
        <h1 className="text-2xl font-semibold sm:text-3xl">
          {shortName} Marketplace — {name}
        </h1>
        <div className="mt-3 max-w-3xl space-y-3 text-muted-foreground">
          <p>
            CampusCart is the student marketplace of {name} ({shortName}). Students buy from
            verified student-run stores, sell their own used items, find rooms near campus and reach
            blood donors in the {shortName} community, all in one place.
          </p>
          <p>
            Every store is reviewed before it opens, prices are in taka, and buyers can leave a
            review only after an order is delivered.
          </p>
        </div>

        <h2 className="mt-10 text-xl font-semibold">What you can do at {shortName}</h2>
        <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {SERVICES.map((s) => (
            <li key={s.to}>
              <Link
                to={s.to}
                className="flex h-full flex-col rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary"
              >
                <span className="font-semibold">{s.title}</span>
                <span className="mt-1 text-sm text-muted-foreground">{s.text}</span>
              </Link>
            </li>
          ))}
        </ul>

        <h2 className="mt-10 text-xl font-semibold">Shop by category</h2>
        <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Object.entries(PRODUCT_CATEGORY_NAMES).map(([slug, label]) => (
            <li key={slug}>
              <Link
                to="/products"
                search={{ category: slug }}
                className="flex h-full flex-col rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary"
              >
                <span className="font-medium">{label}</span>
                <span className="mt-1 text-xs text-muted-foreground">{CATEGORY_INTROS[slug]}</span>
              </Link>
            </li>
          ))}
        </ul>

        <h2 className="mt-10 text-xl font-semibold">Newest listings at {shortName}</h2>
        <div className="mt-4">
          <CatalogResults
            catalog={latest}
            empty={
              <EmptyState
                title="No listings yet"
                description="Listings from student stores will appear here."
              />
            }
          />
        </div>
      </div>
    </SiteLayout>
  );
}
