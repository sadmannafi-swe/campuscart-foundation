import type { Store } from "@shared/types";
import { SOCIAL_KINDS } from "@shared/storeContact";

export interface SetupStep {
  id: string;
  label: string;
  /** The setup page section that completes it. */
  section: "basics" | "contact" | "delivery" | "payments";
  done: boolean;
}

/** The store-setup checklist, from what the store has saved (nothing here is required). */
export function setupSteps(store: Store): SetupStep[] {
  const l = store.contact_links ?? {};
  return [
    { id: "logo", label: "Add your logo", section: "basics", done: !!store.logo_path },
    {
      id: "description",
      label: "Describe your store",
      section: "basics",
      done: store.description.trim().length >= 10,
    },
    {
      id: "contact",
      label: "Add WhatsApp, a phone or a social link",
      section: "contact",
      done:
        !!store.whatsapp ||
        !!l.phone ||
        SOCIAL_KINDS.some((k) => !!l[k]) ||
        (l.others?.length ?? 0) > 0,
    },
    {
      id: "delivery",
      label: "Set delivery zones and charges",
      section: "delivery",
      done: !!store.delivery,
    },
    {
      id: "payments",
      label: "Add a bKash or Nagad number",
      section: "payments",
      done: !!store.payment_methods?.bkash || !!store.payment_methods?.nagad,
    },
  ];
}
