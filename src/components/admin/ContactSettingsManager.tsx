import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  SOCIAL_LINKS_MAX,
  SOCIAL_PLATFORM_LABELS,
  SOCIAL_PLATFORMS,
  validateContact,
  type ContactInput,
  type MarketplaceContact,
  type SocialPlatform,
} from "@shared/siteContact";
import { SocialIcon } from "@/components/common/SocialIcon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useContactSettings, useSaveContactSettings } from "@/lib/siteContact";
import { cn } from "@/lib/utils";

type Draft = ContactInput;

const toDraft = (c: MarketplaceContact): Draft => ({
  support_phone: c.support_phone ?? "",
  emergency_phone: c.emergency_phone ?? "",
  whatsapp: c.whatsapp ?? "",
  support_email: c.support_email ?? "",
  social: c.social.map((s) => ({ ...s, label: s.label ?? "" })),
});

const PHONE_FIELDS = [
  ["support_phone", "Customer support phone", "Shown on the Help page and in the footer."],
  ["emergency_phone", "Emergency contact number", "Shown on the Help page."],
  ["whatsapp", "WhatsApp number", "The Message on WhatsApp buttons open this number."],
] as const;

/**
 * Admins and Moderators: the marketplace's contact details and social accounts. The
 * whole form is saved at once and checked by the server (shared/siteContact.ts); the
 * footer and Help page show the saved values on their next view.
 */
export function ContactSettingsManager() {
  const { data, isLoading, error } = useContactSettings();
  const save = useSaveContactSettings();
  const [draft, setDraft] = useState<Draft | null>(null);
  useEffect(() => {
    if (data && draft === null) setDraft(toDraft(data));
  }, [data, draft]);

  if (error)
    return (
      <p className="mt-4 text-sm text-destructive">
        {error instanceof Error ? error.message : "Could not load the settings."}
      </p>
    );
  if (isLoading || !draft || !data)
    return <Loader2 className="mt-4 size-5 animate-spin text-primary" />;

  const dirty = JSON.stringify(toDraft(data)) !== JSON.stringify(draft);
  const set = (patch: Partial<Draft>) => setDraft({ ...draft, ...patch });
  const setSocial = (i: number, patch: Partial<Draft["social"][number]>) =>
    set({ social: draft.social.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  const move = (i: number, d: -1 | 1) => {
    const next = [...draft.social];
    const [s] = next.splice(i, 1);
    next.splice(i + d, 0, s!);
    set({ social: next });
  };

  async function onSave() {
    const check = validateContact(draft!, () => "new");
    if (!check.ok) return void toast.error(check.error);
    try {
      const saved = await save.mutateAsync(draft!);
      setDraft(toDraft(saved));
      toast.success("Contact & social settings saved — live on the site now");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save");
    }
  }

  return (
    <div className="mt-2 space-y-6" data-testid="contact-settings-admin">
      <p className="text-sm text-muted-foreground">
        These details appear in the site footer, on the Help &amp; contact page and in the seller
        help page. Leave a field empty to hide it. Changes show as soon as you save — no deploy
        needed.
        {data.updated_at && (
          <span className="block pt-1 text-xs">
            Last saved {new Date(data.updated_at).toLocaleString()}.
          </span>
        )}
      </p>

      <section className="card-surface space-y-4 p-4">
        <h2 className="text-base font-semibold">Contact information</h2>
        {PHONE_FIELDS.map(([key, label, help]) => (
          <div key={key} className="grid gap-1.5">
            <Label htmlFor={`cs-${key}`}>{label}</Label>
            <Input
              id={`cs-${key}`}
              type="tel"
              inputMode="tel"
              autoComplete="off"
              placeholder="01XXXXXXXXX"
              value={draft[key]}
              onChange={(e) => set({ [key]: e.target.value })}
            />
            <p className="text-xs text-muted-foreground">{help}</p>
          </div>
        ))}
        <div className="grid gap-1.5">
          <Label htmlFor="cs-email">Support email (optional)</Label>
          <Input
            id="cs-email"
            type="email"
            autoComplete="off"
            placeholder="help@example.com"
            value={draft.support_email}
            onChange={(e) => set({ support_email: e.target.value })}
          />
        </div>
      </section>

      <section className="card-surface space-y-3 p-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold">Social media accounts</h2>
          <span className="text-xs text-muted-foreground">
            {draft.social.length} / {SOCIAL_LINKS_MAX}
          </span>
        </div>
        <p className="text-xs text-muted-foreground">
          Active accounts show as icons in the footer, in this order. Turn one off to hide it
          without deleting it.
        </p>
        {draft.social.length === 0 && (
          <p className="text-sm text-muted-foreground">No social accounts yet.</p>
        )}
        <ul className="space-y-3">
          {draft.social.map((s, i) => (
            <li
              key={s.id ?? `new-${i}`}
              className={cn(
                "grid gap-2 rounded-xl border border-border p-3",
                !s.active && "bg-muted/40",
              )}
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="grid size-8 place-items-center rounded-full bg-primary-soft text-primary">
                  <SocialIcon platform={s.platform} className="size-4" />
                </span>
                <select
                  aria-label={`Platform of account ${i + 1}`}
                  value={s.platform}
                  onChange={(e) => setSocial(i, { platform: e.target.value as SocialPlatform })}
                  className="h-9 rounded-md border border-input bg-background px-2 text-sm"
                >
                  {SOCIAL_PLATFORMS.map((p) => (
                    <option key={p} value={p}>
                      {SOCIAL_PLATFORM_LABELS[p]}
                    </option>
                  ))}
                </select>
                <label className="ml-auto flex items-center gap-2 text-sm">
                  <Switch
                    checked={s.active}
                    onCheckedChange={(active) => setSocial(i, { active })}
                    aria-label={`Show account ${i + 1} on the site`}
                  />
                  {s.active ? "Active" : "Hidden"}
                </label>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label="Move up"
                  disabled={i === 0}
                  onClick={() => move(i, -1)}
                >
                  <ArrowUp className="size-4" />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label="Move down"
                  disabled={i === draft.social.length - 1}
                  onClick={() => move(i, 1)}
                >
                  <ArrowDown className="size-4" />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label={`Remove account ${i + 1}`}
                  onClick={() => set({ social: draft.social.filter((_, j) => j !== i) })}
                >
                  <Trash2 className="size-4 text-destructive" />
                </Button>
              </div>
              <Input
                aria-label={`Page address of account ${i + 1}`}
                placeholder="https://facebook.com/yourpage"
                inputMode="url"
                value={s.url}
                onChange={(e) => setSocial(i, { url: e.target.value })}
              />
              <Input
                aria-label={`Display label of account ${i + 1}`}
                placeholder={
                  s.platform === "other"
                    ? "Platform name (required)"
                    : "Username or label (optional)"
                }
                value={s.label}
                maxLength={60}
                onChange={(e) => setSocial(i, { label: e.target.value })}
              />
            </li>
          ))}
        </ul>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={draft.social.length >= SOCIAL_LINKS_MAX}
          onClick={() =>
            set({
              social: [...draft.social, { platform: "facebook", label: "", url: "", active: true }],
            })
          }
        >
          <Plus className="mr-1.5 size-4" /> Add account
        </Button>
      </section>

      <div className="sticky bottom-3 flex justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={!dirty || save.isPending}
          onClick={() => setDraft(toDraft(data))}
        >
          Discard changes
        </Button>
        <Button type="button" disabled={!dirty || save.isPending} onClick={onSave}>
          {save.isPending && <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" />}
          Save settings
        </Button>
      </div>
    </div>
  );
}
