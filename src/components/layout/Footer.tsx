import { Link } from "@tanstack/react-router";
import { Code2, Mail, MessageCircle, Phone } from "lucide-react";
import { formatPhone, SOCIAL_PLATFORM_LABELS, whatsAppLink } from "@shared/siteContact";
import { SocialIcon } from "@/components/common/SocialIcon";
import { useMarketplaceContact } from "@/lib/siteContact";
import { Wordmark } from "@/components/brand/BloomMark";
import { BloomMark } from "@/components/brand/BloomMark";

const columns = [
  {
    title: "Marketplace",
    links: [
      { label: "All products", to: "/products" as const },
      { label: "Stores", to: "/stores" as const },
      { label: "Categories", to: "/categories" as const },
      { label: "Offers", to: "/offers" as const },
      { label: "New arrivals", to: "/new-arrivals" as const },
      { label: "About Us", to: "/about" as const },
    ],
  },
  {
    title: "Your account",
    links: [
      { label: "Profile", to: "/account" as const },
      { label: "Orders", to: "/orders" as const },
      { label: "Cart", to: "/cart" as const },
    ],
  },
  {
    title: "Help & policies",
    links: [
      { label: "Help & contact", to: "/help" as const },
      { label: "Seller rules", to: "/seller-rules" as const },
      { label: "Privacy policy", to: "/privacy" as const },
      { label: "Terms of use", to: "/terms" as const },
    ],
  },
];

export function Footer() {
  return (
    <footer className="relative mt-16 overflow-hidden bg-ink text-ink-foreground">
      <div className="container-page grid gap-8 py-10 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_1fr_1fr_1fr]">
        <div className="space-y-4">
          <Wordmark campus="DIU" className="[&_span]:!text-ink-foreground" />
          <p className="max-w-xs text-sm text-ink-foreground/65">
            The official student marketplace of Daffodil International University. Buy, sell and
            discover everything campus life needs.
          </p>
          <FooterContact />
        </div>

        {columns.map((column) => (
          <div key={column.title}>
            <h2 className="text-sm font-semibold">{column.title}</h2>
            <ul className="mt-3 space-y-2">
              {column.links.map((link) => (
                <li key={link.label}>
                  <Link
                    to={link.to}
                    className="inline-flex min-h-6 items-center align-top text-sm text-ink-foreground/65 transition-colors hover:text-bloom"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <div className="border-t border-ink-foreground/10">
        <div className="container-page flex flex-col items-center justify-between gap-2 py-5 text-xs text-ink-foreground/55 sm:flex-row">
          <p>© {new Date().getFullYear()} DIU CampusCart. Your Campus. Your Marketplace.</p>
          <p>Built for Daffodil International University students.</p>
        </div>
      </div>

      <div className="relative z-10 border-t border-ink-foreground/10">
        <p className="dev-credit container-page flex items-center justify-center gap-1.5 py-3.5 text-xs text-ink-foreground/55">
          <Code2 className="dev-credit__mark size-3.5 text-bloom" aria-hidden="true" />
          <span>Developed by</span>
          <a
            href="https://sadmannafi.com"
            target="_blank"
            rel="noopener"
            className="dev-credit__name -my-1 inline-block rounded-sm py-1 font-semibold outline-none focus-visible:ring-2 focus-visible:ring-bloom focus-visible:ring-offset-2 focus-visible:ring-offset-ink"
          >
            Sadman Nahial Nafi
          </a>
        </p>
      </div>
      <BloomMark className="pointer-events-none absolute -bottom-24 -right-16 size-72 opacity-[0.07]" />
    </footer>
  );
}

/**
 * The marketplace's social accounts (icons linking to each page) and contact lines, as
 * Admins and Moderators set them in the console. Only active, filled-in items show.
 */
function FooterContact() {
  const c = useMarketplaceContact();
  const lines = [
    c.whatsapp && {
      icon: MessageCircle,
      label: `WhatsApp ${formatPhone(c.whatsapp)}`,
      href: whatsAppLink(c.whatsapp),
      external: true,
    },
    c.support_phone && {
      icon: Phone,
      label: `Support ${formatPhone(c.support_phone)}`,
      href: `tel:${c.support_phone}`,
      external: false,
    },
    c.support_email && {
      icon: Mail,
      label: c.support_email,
      href: `mailto:${c.support_email}`,
      external: false,
    },
  ].filter((l): l is Exclude<typeof l, null | "" | undefined> => !!l);
  return (
    <>
      {c.social.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="CampusCart on social media">
          {c.social.map((s) => {
            const name =
              s.platform === "other" ? (s.label ?? "Website") : SOCIAL_PLATFORM_LABELS[s.platform];
            return (
              <li key={s.id}>
                <a
                  href={s.url}
                  target="_blank"
                  rel="noopener noreferrer me"
                  aria-label={`CampusCart on ${name}`}
                  title={s.label && s.platform !== "other" ? `${name}: ${s.label}` : name}
                  className="grid size-9 place-items-center rounded-full bg-ink-foreground/10 text-ink-foreground/80 transition-colors hover:bg-bloom hover:text-bloom-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bloom"
                >
                  <SocialIcon platform={s.platform} className="size-4" />
                </a>
              </li>
            );
          })}
        </ul>
      )}
      {lines.length > 0 && (
        <ul className="space-y-1.5 text-sm text-ink-foreground/65">
          {lines.map(({ icon: Icon, label, href, external }) => (
            <li key={label}>
              <a
                href={href}
                {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                className="inline-flex min-h-6 items-center gap-2 tabular-nums transition-colors hover:text-bloom"
              >
                <Icon className="size-3.5" aria-hidden="true" />
                {label}
              </a>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
