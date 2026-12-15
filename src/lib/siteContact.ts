import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  DEFAULT_MARKETPLACE_CONTACT,
  publicContact,
  type ContactInput,
  type MarketplaceContact,
  type PublicMarketplaceContact,
} from "@shared/siteContact";
import { api } from "@/lib/api";

const PUBLIC_KEY = ["marketplace-contact"] as const;

/**
 * The marketplace's contact details and active social accounts, as Admins and Moderators
 * saved them (never hardcoded here). Until the first answer arrives, the defaults: the
 * support WhatsApp number the site has always shown.
 */
export function useMarketplaceContact(): PublicMarketplaceContact {
  const { data } = useQuery({
    queryKey: PUBLIC_KEY,
    queryFn: () => api<PublicMarketplaceContact>("/contact"),
    staleTime: 60_000,
  });
  return data ?? publicContact(DEFAULT_MARKETPLACE_CONTACT);
}

/** The console's copy, including inactive accounts. */
export function useContactSettings() {
  return useQuery({
    queryKey: ["admin-contact-settings"],
    queryFn: () => api<MarketplaceContact>("/admin/contact-settings"),
  });
}

export function useSaveContactSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: ContactInput) =>
      api<MarketplaceContact>("/admin/contact-settings", { method: "PUT", body }),
    onSuccess: (saved) => {
      qc.setQueryData(["admin-contact-settings"], saved);
      // This tab's footer and Help page update at once; other visitors on their next view.
      qc.setQueryData(PUBLIC_KEY, publicContact(saved));
    },
  });
}
