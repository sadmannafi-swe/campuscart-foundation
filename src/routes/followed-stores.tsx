import { createFileRoute, Link } from "@tanstack/react-router";
import { SiteLayout } from "@/components/layout/SiteLayout";
import { BackButton } from "@/components/common/BackButton";
import { FollowedStores } from "@/components/stores/FollowedStores";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";
import { Loader2 } from "lucide-react";

export const Route = createFileRoute("/followed-stores")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Followed Stores — DIU CampusCart" },
      { name: "description", content: "The campus stores you follow." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: FollowedStoresPage,
});

function FollowedStoresPage() {
  const { user, loading } = useAuth();
  return (
    <SiteLayout>
      <div className="container-page py-6">
        <BackButton className="mb-3" />
        <h1 className="text-xl font-semibold sm:text-2xl">Followed Stores</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Stores you follow, with how much you've bought from each.
        </p>
        <div className="mt-5">
          {loading ? (
            <div className="grid place-items-center py-16">
              <Loader2 className="size-6 animate-spin text-primary" />
            </div>
          ) : !user ? (
            <div className="flex flex-col items-center gap-3 py-16 text-center">
              <p className="text-sm text-muted-foreground">Log in to see the stores you follow.</p>
              <Button asChild>
                <Link to="/auth" search={{ mode: "login" }}>
                  Log in / Create account
                </Link>
              </Button>
            </div>
          ) : (
            <FollowedStores />
          )}
        </div>
      </div>
    </SiteLayout>
  );
}
