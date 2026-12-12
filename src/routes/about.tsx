import { createFileRoute } from "@tanstack/react-router";
import { staticHead } from "@/lib/seo";
import { SiteLayout } from "@/components/layout/SiteLayout";
import { TeamSection } from "@/components/about/Team";
import { TEAM } from "@/data/team";

export const Route = createFileRoute("/about")({
  head: () => staticHead("/about"),
  component: AboutPage,
});

function AboutPage() {
  return (
    <SiteLayout>
      <div className="container-page max-w-[90rem] py-8 sm:py-12">
        <TeamSection team={TEAM} />
      </div>
    </SiteLayout>
  );
}
