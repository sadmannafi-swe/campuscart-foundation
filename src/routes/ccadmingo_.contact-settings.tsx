import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { AdminGate } from "@/components/admin/AdminGate";
import { ContactSettingsManager } from "@/components/admin/ContactSettingsManager";

/** Admins and Moderators: Marketplace Contact & Social Settings. */
export const Route = createFileRoute("/ccadmingo_/contact-settings")({
  head: () => ({
    meta: [
      { title: "Contact & Social Settings — CampusCart Admin" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: () => (
    <AdminGate>
      <ContactSettingsPage />
    </AdminGate>
  ),
});

function ContactSettingsPage() {
  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:py-8">
        <Link
          to="/ccadmingo"
          className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden="true" /> Admin console
        </Link>
        <h1 className="font-display text-2xl font-semibold">
          Marketplace Contact &amp; Social Settings
        </h1>
        <ContactSettingsManager />
      </div>
    </div>
  );
}
