import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { CheckCircle2, Circle, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { SellerShell, StoreAvatar } from "@/components/seller/SellerShell";
import { WordCount } from "@/components/seller/WordCount";
import { storeDescriptionProblem } from "@shared/accountForms";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { apiPatch } from "@/lib/api";
import {
  PaymentMethodsFields,
  WhatsAppField,
  paymentDraft,
  paymentPayload,
} from "@/components/seller/ContactPaymentFields";
import { DeliveryTimeEditor } from "@/components/seller/DeliveryTimeEditor";
import { deliveryTimeDraft, deliveryTimePayload } from "@/lib/deliveryTimeDraft";
import { pickupOffered, storeZones } from "@shared/delivery";
import { WHATSAPP_DIGITS } from "@shared/sellerPayments";
import {
  MAX_OTHER_LINKS,
  normalizePhone,
  normalizeUrl,
  SOCIAL_KINDS,
  SOCIAL_LABEL,
  type OtherLink,
} from "@shared/storeContact";
import { OTHER_STORE_CATEGORY, storeCategoryLabel } from "@shared/universities";
import type { Store } from "@shared/types";
import { useAuth } from "@/lib/auth";
import { ImagePicker } from "@/components/common/ImagePicker";
import {
  storeCategories,
  storeStatusMeta,
  useSellerAccount,
  useSellerProducts,
  useUniversities,
} from "@/lib/seller";
import { setupSteps } from "@/lib/storeSetup";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/sell/dashboard/store")({
  component: StoreSetup,
});

/** Saves one section of the store; every section saves on its own, so progress is kept. */
function useSave() {
  const { refreshProfile } = useAuth();
  const [busy, setBusy] = useState(false);
  async function save(body: Record<string, unknown>, done: string) {
    setBusy(true);
    try {
      await apiPatch("/seller/store", body);
      // The store name and logo appear on listings, so refresh everything.
      await refreshProfile();
      toast.success(done);
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't save. Try again.");
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { busy, save };
}

function Section({
  id,
  title,
  hint,
  children,
  onSubmit,
  busy,
  done,
}: {
  id: string;
  title: string;
  hint: string;
  children: ReactNode;
  onSubmit: (e: FormEvent) => void;
  busy: boolean;
  done: boolean;
}) {
  return (
    <form
      id={id}
      onSubmit={onSubmit}
      className="card-surface mt-4 scroll-mt-20 space-y-4 p-4 sm:p-6"
      aria-labelledby={`${id}-h`}
    >
      <div>
        <h2 id={`${id}-h`} className="flex items-center gap-2 font-display text-lg font-semibold">
          {done ? (
            <CheckCircle2 className="size-5 text-success" aria-label="Done" />
          ) : (
            <Circle className="size-5 text-muted-foreground" aria-label="Not done yet" />
          )}
          {title}
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
      </div>
      {children}
      <Button type="submit" disabled={busy}>
        {busy && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
        Save
      </Button>
    </form>
  );
}

function StoreSetup() {
  const { store } = useSellerAccount();
  const { data: universities = [] } = useUniversities();
  const uni = universities.find((u) => u.slug === store?.university_slug);
  const meta = store ? storeStatusMeta[store.status] : null;
  const steps = store ? setupSteps(store) : [];
  const doneCount = steps.filter((s) => s.done).length;

  return (
    <SellerShell title="Store setup">
      <div className="card-surface flex items-center gap-3 p-4">
        <StoreAvatar
          logoPath={store?.logo_path ?? null}
          name={store?.name ?? "CC"}
          className="size-12"
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{store?.name}</p>
          <p className="text-xs text-muted-foreground">
            {uni?.name} · {store ? storeCategoryLabel(store) : ""}
          </p>
        </div>
        {meta && (
          <span className={cn("rounded-full px-2.5 py-1 text-xs font-semibold", meta.className)}>
            {meta.label}
          </span>
        )}
      </div>

      {store && (
        <section className="card-surface mt-4 p-4" aria-labelledby="setup-progress-h">
          <div className="flex items-center justify-between gap-3">
            <h2 id="setup-progress-h" className="text-sm font-semibold">
              Setup progress
            </h2>
            <span className="text-xs font-semibold tabular-nums" data-testid="setup-progress">
              {doneCount}/{steps.length} done
            </span>
          </div>
          <div
            className="mt-2 h-2 overflow-hidden rounded-full bg-muted"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={steps.length}
            aria-valuenow={doneCount}
            aria-label="Store setup progress"
          >
            <div
              className="h-full rounded-full bg-primary transition-[width] duration-500"
              style={{ width: `${(doneCount / Math.max(1, steps.length)) * 100}%` }}
            />
          </div>
          <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
            {steps.map((s) => (
              <li key={s.id}>
                <a
                  href={`#${s.section}`}
                  className="flex items-center gap-2 text-xs hover:underline"
                >
                  {s.done ? (
                    <CheckCircle2 className="size-4 shrink-0 text-success" aria-hidden="true" />
                  ) : (
                    <Circle className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  )}
                  <span className={s.done ? "text-muted-foreground" : ""}>{s.label}</span>
                </a>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[11px] text-muted-foreground">
            {store.status === "approved"
              ? "Your store is approved and visible to buyers."
              : store.status === "pending"
                ? "CampusCart admin is reviewing your store. Until it's approved, your store and products stay hidden from buyers — you can keep setting up meanwhile. You don't have to finish everything at once."
                : store.status === "rejected"
                  ? `Your store was not approved${store.rejection_reason ? `: ${store.rejection_reason}` : "."}`
                  : "Your store is currently hidden from the marketplace."}
          </p>
        </section>
      )}

      {store && <BasicsSection store={store} universityName={uni?.name ?? store.university_slug} />}
      {store && <ContactSection store={store} />}
      {store && <DeliverySection store={store} />}
      {store && <DeliveryTimeSection store={store} />}
      {store && <PaymentSection store={store} />}
    </SellerShell>
  );
}

function BasicsSection({ store, universityName }: { store: Store; universityName: string }) {
  const { busy, save } = useSave();
  const [name, setName] = useState(store.name);
  const [description, setDescription] = useState(store.description);
  const [category, setCategory] = useState(store.category);
  const [categoryOther, setCategoryOther] = useState(store.category_other ?? "");
  // undefined = unchanged, null = remove, string = newly uploaded logo URL
  const [logo, setLogo] = useState<string | null | undefined>(undefined);
  const categoryLocked = store.status === "approved" || store.status === "suspended";

  useEffect(() => {
    setName(store.name);
    setDescription(store.description);
    setCategory(store.category);
    setCategoryOther(store.category_other ?? "");
  }, [store]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (name.trim().length < 2) return void toast.error("Enter a store name");
    if (description.trim().length < 10)
      return void toast.error("Describe your store in at least 10 characters");
    const descProblem = storeDescriptionProblem(description);
    if (descProblem) return void toast.error(descProblem);
    if (category === OTHER_STORE_CATEGORY && categoryOther.trim().length < 2)
      return void toast.error("Name your store's category");
    const ok = await save(
      {
        name: name.trim(),
        description: description.trim(),
        ...(categoryLocked
          ? {}
          : {
              category,
              category_other: category === OTHER_STORE_CATEGORY ? categoryOther.trim() : null,
            }),
        ...(logo !== undefined ? { logo_url: logo } : {}),
      },
      "Store details saved",
    );
    if (ok) setLogo(undefined);
  }

  return (
    <Section
      id="basics"
      title="Store details"
      hint="Your store's name, logo, category and description. There's no cover picture: buyers see your logo."
      onSubmit={onSubmit}
      busy={busy}
      done={!!store.logo_path && store.description.trim().length >= 10}
    >
      <ImagePicker
        kind="store-logo"
        shape="square"
        label="Store logo"
        previewUrl={logo === null ? null : (logo ?? store.logo_path ?? null)}
        fallback={(name || store.name || "CC").slice(0, 2).toUpperCase()}
        onUploaded={setLogo}
        onRemove={() => setLogo(null)}
        disabled={busy}
      />
      <div className="space-y-1.5">
        <Label htmlFor="st-name">Store name</Label>
        <Input
          id="st-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={60}
          required
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="st-cat">Category</Label>
        {categoryLocked ? (
          <>
            <Input id="st-cat" value={storeCategoryLabel(store)} readOnly disabled />
            <p className="text-[11px] text-muted-foreground">
              Your store is approved: contact CampusCart support to change its category.
            </p>
          </>
        ) : (
          <Select value={category} onValueChange={setCategory}>
            <SelectTrigger id="st-cat">
              <SelectValue placeholder="Choose a category" />
            </SelectTrigger>
            <SelectContent>
              {storeCategories.map((c) => (
                <SelectItem key={c} value={c}>
                  {c}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>
      {!categoryLocked && category === OTHER_STORE_CATEGORY && (
        <div className="space-y-1.5">
          <Label htmlFor="st-cat-other">Name your category</Label>
          <Input
            id="st-cat-other"
            value={categoryOther}
            onChange={(e) => setCategoryOther(e.target.value.slice(0, 40))}
            placeholder="e.g. Handmade crafts"
          />
        </div>
      )}
      <div className="space-y-1.5">
        <Label htmlFor="st-uni">University</Label>
        <Input id="st-uni" value={universityName} readOnly disabled />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="st-desc">Description</Label>
        <Textarea
          id="st-desc"
          rows={4}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
        <p className="text-right text-[11px]">
          <WordCount text={description} />
        </p>
      </div>
    </Section>
  );
}

function ContactSection({ store }: { store: Store }) {
  const { busy, save } = useSave();
  const links = store.contact_links ?? {};
  const [contact, setContact] = useState(store.contact_number);
  const [whatsapp, setWhatsapp] = useState(store.whatsapp ?? "");
  const [phone, setPhone] = useState(links.phone ?? "");
  const [social, setSocial] = useState<Record<string, string>>(() =>
    Object.fromEntries(SOCIAL_KINDS.map((k) => [k, links[k] ?? ""])),
  );
  const [others, setOthers] = useState<OtherLink[]>(links.others ?? []);

  useEffect(() => {
    const l = store.contact_links ?? {};
    setContact(store.contact_number);
    setWhatsapp(store.whatsapp ?? "");
    setPhone(l.phone ?? "");
    setSocial(Object.fromEntries(SOCIAL_KINDS.map((k) => [k, l[k] ?? ""])));
    setOthers(l.others ?? []);
  }, [store]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (contact.trim().length < 6) return void toast.error("Enter a valid contact number");
    if (whatsapp && !WHATSAPP_DIGITS.test(whatsapp))
      return void toast.error("Enter exactly 10 digits for WhatsApp after +880, or leave it empty");
    if (phone.trim() && !normalizePhone(phone))
      return void toast.error("Enter a valid public phone number");
    for (const k of SOCIAL_KINDS) {
      const v = social[k]?.trim();
      if (v && !normalizeUrl(v, k))
        return void toast.error(`Enter a valid ${SOCIAL_LABEL[k]} link`);
    }
    for (const o of others) {
      if (!o.label.trim()) return void toast.error("Name each of your other links");
      if (!normalizeUrl(o.url)) return void toast.error(`Enter a valid link for ${o.label}`);
    }
    await save(
      {
        contact_number: contact.trim(),
        whatsapp: whatsapp || null,
        contact_links: {
          phone: phone.trim() || null,
          ...Object.fromEntries(SOCIAL_KINDS.map((k) => [k, social[k]?.trim() || null])),
          others: others.map((o) => ({ label: o.label.trim(), url: o.url.trim() })),
        },
      },
      "Contact details saved",
    );
  }

  const hasPublic =
    !!store.whatsapp ||
    !!links.phone ||
    SOCIAL_KINDS.some((k) => !!links[k]) ||
    !!links.others?.length;

  return (
    <Section
      id="contact"
      title="Contact & social links"
      hint="All optional except your private contact number. Buyers see only what you fill in on your store page."
      onSubmit={onSubmit}
      busy={busy}
      done={hasPublic}
    >
      <div className="space-y-1.5">
        <Label htmlFor="st-contact">Private contact number</Label>
        <Input
          id="st-contact"
          type="tel"
          value={contact}
          onChange={(e) => setContact(e.target.value)}
          maxLength={20}
          required
        />
        <p className="text-[11px] text-muted-foreground">
          For CampusCart admin only — never shown to buyers.
        </p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="st-phone">
          Store contact number{" "}
          <span className="font-normal text-muted-foreground">(public, optional)</span>
        </Label>
        <div className="flex gap-2">
          <Input
            id="st-phone"
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value.slice(0, 20))}
            placeholder="01XXXXXXXXX"
          />
          {!phone && contact && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-10 shrink-0"
              onClick={() => setPhone(contact)}
            >
              Use my number
            </Button>
          )}
        </div>
        <p className="text-[11px] text-muted-foreground">
          Shown on your store page so buyers can call you.
        </p>
      </div>
      <WhatsAppField id="st-whatsapp" value={whatsapp} onChange={setWhatsapp} />
      {SOCIAL_KINDS.map((k) => (
        <div key={k} className="space-y-1.5">
          <Label htmlFor={`st-${k}`}>
            {SOCIAL_LABEL[k]} <span className="font-normal text-muted-foreground">(optional)</span>
          </Label>
          <Input
            id={`st-${k}`}
            type="url"
            inputMode="url"
            value={social[k] ?? ""}
            onChange={(e) => setSocial((s) => ({ ...s, [k]: e.target.value.slice(0, 200) }))}
            placeholder={
              k === "website"
                ? "https://yourshop.com"
                : `https://${k === "youtube" ? "youtube.com/@yourshop" : `${k}.com/yourshop`}`
            }
          />
        </div>
      ))}
      <div className="space-y-2">
        <p className="text-sm font-medium">Other links</p>
        {others.map((o, i) => (
          <div key={i} className="flex gap-2">
            <Input
              value={o.label}
              onChange={(e) =>
                setOthers((list) =>
                  list.map((x, j) => (j === i ? { ...x, label: e.target.value.slice(0, 30) } : x)),
                )
              }
              placeholder="Name, e.g. TikTok"
              aria-label="Link name"
              className="w-32 shrink-0"
            />
            <Input
              value={o.url}
              type="url"
              onChange={(e) =>
                setOthers((list) =>
                  list.map((x, j) => (j === i ? { ...x, url: e.target.value.slice(0, 200) } : x)),
                )
              }
              placeholder="https://"
              aria-label="Link address"
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Remove ${o.label || "link"}`}
              onClick={() => setOthers((list) => list.filter((_, j) => j !== i))}
            >
              <Trash2 className="size-4" />
            </Button>
          </div>
        ))}
        {others.length < MAX_OTHER_LINKS && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setOthers((list) => [...list, { label: "", url: "" }])}
          >
            <Plus className="size-4" /> Add a link
          </Button>
        )}
      </div>
    </Section>
  );
}

/** Delivery zones and charges live on their own page; this card links there. */
function DeliverySection({ store }: { store: Store }) {
  const zones = storeZones(store.delivery);
  return (
    <section
      id="delivery"
      className="card-surface mt-4 scroll-mt-20 space-y-3 p-4 sm:p-6"
      aria-labelledby="delivery-h"
    >
      <h2 id="delivery-h" className="flex items-center gap-2 font-display text-lg font-semibold">
        {store.delivery ? (
          <CheckCircle2 className="size-5 text-success" aria-label="Done" />
        ) : (
          <Circle className="size-5 text-muted-foreground" aria-label="Not done yet" />
        )}
        Delivery zones & charges
      </h2>
      <p className="text-sm text-muted-foreground">
        {store.delivery
          ? `You deliver to ${zones.length} ${zones.length === 1 ? "area" : "areas"}${pickupOffered(store.delivery) ? " and offer free pickup" : ""}.`
          : "Not set yet — buyers can only choose free pickup until you set your delivery areas and charges."}
      </p>
      <Button asChild variant="outline" size="sm">
        <Link to="/sell/dashboard/delivery">Open delivery settings</Link>
      </Button>
    </section>
  );
}

function DeliveryTimeSection({ store }: { store: Store }) {
  const { busy, save } = useSave();
  const { data: products = [] } = useSellerProducts(store.id);
  const [draft, setDraft] = useState(() => deliveryTimeDraft(store.delivery_time));
  useEffect(() => setDraft(deliveryTimeDraft(store.delivery_time)), [store.delivery_time]);
  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const payload = deliveryTimePayload(draft);
    if (typeof payload === "string") return void toast.error(payload);
    await save({ delivery_time: payload }, "Delivery time saved");
  }
  return (
    <Section
      id="delivery-time"
      title="Delivery time & same-day delivery"
      hint="Optional. Set how many days delivery takes at most, post a notice when there's an exceptional delay, and offer same-day delivery with a cutoff time."
      onSubmit={onSubmit}
      busy={busy}
      done={!!store.delivery_time?.max_days}
    >
      <DeliveryTimeEditor
        value={draft}
        onChange={setDraft}
        zones={storeZones(store.delivery)}
        products={products.map((p) => ({ id: p.id, name: p.name }))}
      />
    </Section>
  );
}

function PaymentSection({ store }: { store: Store }) {
  const { busy, save } = useSave();
  const [draft, setDraft] = useState(() => paymentDraft(store.payment_methods));
  useEffect(() => setDraft(paymentDraft(store.payment_methods)), [store.payment_methods]);
  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const payload = paymentPayload(draft);
    if (typeof payload === "string") return void toast.error(payload);
    await save({ payment_methods: payload }, "Payment numbers saved");
  }
  return (
    <Section
      id="payments"
      title="Payment methods (bKash / Nagad)"
      hint="Optional. Buyers see only the wallets you add here, at checkout, for products where you turned on online payment. For a Personal account buyers use Send Money and add the cash-out charge."
      onSubmit={onSubmit}
      busy={busy}
      done={!!store.payment_methods?.bkash || !!store.payment_methods?.nagad}
    >
      <PaymentMethodsFields value={draft} onChange={setDraft} />
    </Section>
  );
}
