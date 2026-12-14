import { useRef, useState, type FormEvent } from "react";
import { PlatformFeeDialog } from "@/components/seller/PlatformFeeDialog";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  Building2,
  Check,
  Eye,
  EyeOff,
  Loader2,
  Mail,
  Phone,
  Store,
  Upload,
  User,
} from "lucide-react";
import { toast } from "sonner";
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
import { authClient, authErrorMessage, signUpWithConfirm } from "@/lib/authClient";
import {
  DEPARTMENT_MAX,
  DEPARTMENT_OTHER,
  STORE_DESC_MIN_CHARS,
  signUpPasswordProblem,
  storeDescriptionProblem,
} from "@shared/accountForms";
import { WordCount } from "@/components/seller/WordCount";
import { ApiError, apiPost } from "@/lib/api";
import {
  PaymentMethodsFields,
  WhatsAppField,
  paymentDraft,
  paymentPayload,
  type PaymentDraft,
} from "@/components/seller/ContactPaymentFields";
import { WHATSAPP_DIGITS } from "@shared/sellerPayments";
import { uploadImage } from "@/lib/uploads";
import { departments } from "@/data/departments";
import { useAuth } from "@/lib/auth";
import { storeCategories, useSellerAccount, useUniversities } from "@/lib/seller";
import { OtherCategoryField } from "@/components/common/OtherCategoryField";
import { checkCustomCategory } from "@shared/categories";
import { OTHER_STORE_CATEGORY } from "@shared/universities";

/** Store categories a custom ("Others") name must not repeat. */
const LISTED_STORE_CATEGORIES = storeCategories.filter((c) => c !== OTHER_STORE_CATEGORY);
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/sell/register")({
  head: () => ({
    meta: [
      { title: "Create Seller Account — CampusCart" },
      {
        name: "description",
        content: "Create your DIU CampusCart seller account and open your student store.",
      },
      { property: "og:title", content: "Create Seller Account — CampusCart" },
      {
        property: "og:description",
        content: "Open a store in the DIU CampusCart marketplace.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SellerRegister,
});

/** Must match the API's store schema (server/routes/seller.ts). */
const STORE_DESC_MIN = STORE_DESC_MIN_CHARS;

type Step = "account" | "store";

/** CampusCart runs for Daffodil International University only. */
const UNIVERSITY = "diu";

export default function SellerRegister() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { seller, store, refetch } = useSellerAccount();
  const [step, setStep] = useState<Step>("account");

  // Resume where the seller left off.
  const activeStep: Step = store ? "store" : seller ? "store" : step;

  if (store) {
    void navigate({ to: "/sell/dashboard", replace: true });
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto w-full max-w-md px-4 py-8">
        <Stepper current={activeStep} />

        {activeStep === "account" && !seller && (
          <AccountStep
            universitySlug={UNIVERSITY}
            existingUserId={user?.id ?? null}
            onDone={async () => {
              await refetch();
              setStep("store");
            }}
          />
        )}

        {activeStep === "store" && seller && (
          <StoreStep
            sellerId={seller.id}
            userId={seller.user_id}
            universitySlug={seller.university_slug}
            onDone={() => navigate({ to: "/sell/dashboard" })}
          />
        )}

        <p className="mt-6 text-center text-sm text-muted-foreground">
          Already have a seller account?{" "}
          <Link to="/sell/login" className="font-semibold text-primary">
            Seller Login
          </Link>
        </p>
      </div>
    </div>
  );
}

function Stepper({ current }: { current: Step }) {
  const steps: Array<{ id: Step; label: string }> = [
    { id: "account", label: "Account" },
    { id: "store", label: "Store" },
  ];
  const index = steps.findIndex((s) => s.id === current);
  return (
    <ol className="mb-6 flex items-center gap-2">
      {steps.map((s, i) => (
        <li key={s.id} className="flex flex-1 items-center gap-2">
          <span
            className={cn(
              "grid size-6 shrink-0 place-items-center rounded-full text-[11px] font-semibold",
              i <= index ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
            )}
          >
            {i < index ? <Check className="size-3.5" /> : i + 1}
          </span>
          <span
            className={cn(
              "text-xs font-medium",
              i <= index ? "text-foreground" : "text-muted-foreground",
            )}
          >
            {s.label}
          </span>
        </li>
      ))}
    </ol>
  );
}

function AccountStep({
  universitySlug,
  existingUserId,
  onDone,
}: {
  universitySlug: string;
  existingUserId: string | null;
  onDone: () => Promise<void>;
}) {
  const { user: accountUser, refreshSession } = useAuth();
  // Signed-in users register with their verified account e-mail (locked).
  const accountEmail = existingUserId ? (accountUser?.email ?? "") : null;
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [studentId, setStudentId] = useState("");
  const [department, setDepartment] = useState("");
  const [batch, setBatch] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  // Checked here and by the API; never stored.
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showConfirm, setShowConfirm] = useState(false);
  const mismatch = confirmPassword !== "" && confirmPassword !== password;
  // "Other" asks for the department in a text box; that text is what gets saved.
  const [departmentOther, setDepartmentOther] = useState("");
  const departmentValue =
    department === DEPARTMENT_OTHER ? departmentOther.trim() : department.trim();
  const [photo, setPhoto] = useState<File | null>(null);
  const [idPhoto, setIdPhoto] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (!existingUserId) {
        if (password.length < 8) throw new Error("Password must be at least 8 characters.");
        const passwordProblem = signUpPasswordProblem(password, confirmPassword);
        if (passwordProblem) throw new Error(passwordProblem);
        const { data, error } = await signUpWithConfirm({
          email: email.trim(),
          password,
          confirmPassword,
          // Seller registration does not create a Buyer profile.
          signupAs: "seller",
          name: fullName.trim(),
          phone: phone.trim(),
          studentId: studentId.trim(),
          department: departmentValue,
          batch: batch.trim(),
          callbackURL: "/sell/register",
        });
        if (error) throw new Error(authErrorMessage(error));
        if (!data?.token) {
          toast.success(
            "Account created. Confirm your e-mail, then log in as a seller to continue.",
          );
          setBusy(false);
          return;
        }
        await refreshSession();
      }

      let avatarUrl: string | null = null;
      if (photo) {
        try {
          avatarUrl = await uploadImage(photo, "avatar");
        } catch (err) {
          toast.error(err instanceof Error ? err.message : "Profile photo upload failed.");
        }
      }

      let idImage: string | null = null;
      if (idPhoto) {
        try {
          idImage = await uploadImage(idPhoto, "student-id");
        } catch (err) {
          toast.error(err instanceof Error ? err.message : "Student ID photo upload failed.");
        }
      }

      await apiPost("/seller/account", {
        university_slug: universitySlug,
        full_name: fullName.trim(),
        phone: phone.trim(),
        department: departmentValue,
        batch: batch.trim(),
        student_id: studentId.trim(),
        avatar_id: avatarUrl,
        student_id_image: idImage,
      });

      toast.success("Seller account created. Now set up your store.");
      await onDone();
    } catch (error) {
      if (
        error instanceof ApiError &&
        error.status === 403 &&
        /Confirm your e-mail/.test(error.message)
      ) {
        const address = accountUser?.email ?? email.trim();
        toast.error(error.message, {
          duration: 15000,
          action: {
            label: "Resend link",
            onClick: () => {
              void authClient
                .sendVerificationEmail({ email: address, callbackURL: "/sell/register" })
                .then(({ error: e }) =>
                  e
                    ? toast.error("Could not send the link. Please try again in a minute.")
                    : toast.success(`Confirmation link sent to ${address}.`),
                );
            },
          },
        });
      } else {
        toast.error(error instanceof Error ? error.message : "Could not create seller account.");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="text-center">
        <h1 className="text-xl font-semibold">Create Seller Account</h1>
        <p className="mt-1 text-sm text-muted-foreground">Fill in your personal information</p>
      </div>

      <form onSubmit={onSubmit} className="card-surface mt-5 space-y-4 p-4">
        <Field id="s-name" label="Full Name" icon={User}>
          <Input
            id="s-name"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Enter your full name"
            maxLength={80}
            required
          />
        </Field>

        <Field id="s-email" label="Email" icon={Mail}>
          <Input
            id="s-email"
            type="email"
            value={accountEmail ?? email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Enter your email"
            autoComplete="email"
            readOnly={accountEmail !== null}
            aria-readonly={accountEmail !== null}
            className={cn(
              accountEmail !== null && "cursor-not-allowed bg-muted text-muted-foreground",
            )}
            required
          />
          <p className="mt-1 text-[11px] text-muted-foreground">
            {accountEmail !== null
              ? "Your account e-mail can't be changed here. "
              : "This becomes your login e-mail. "}
            To get order e-mails at another address, use Settings → New order e-mails after setup.
          </p>
        </Field>

        <Field id="s-phone" label="Phone Number" icon={Phone}>
          <Input
            id="s-phone"
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="Enter your phone number"
            maxLength={20}
            required
          />
        </Field>

        <Field id="s-student" label="Student ID" icon={Building2}>
          <Input
            id="s-student"
            value={studentId}
            onChange={(e) => setStudentId(e.target.value)}
            placeholder="Enter your student ID"
            maxLength={40}
            required
          />
          <p className="mt-1 text-[11px] text-muted-foreground">
            Private — visible only to you and CampusCart admin.
          </p>
        </Field>

        <div className="space-y-1.5">
          <Label htmlFor="s-idphoto">Student ID Photo (optional)</Label>
          <Input
            id="s-idphoto"
            type="file"
            accept="image/*"
            onChange={(e) => setIdPhoto(e.target.files?.[0] ?? null)}
          />
          <p className="text-[11px] text-muted-foreground">
            Helps CampusCart admin verify you faster. Only the admin can see it.
          </p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="s-department">Department</Label>
          <Select value={department} onValueChange={setDepartment} required>
            <SelectTrigger id="s-department">
              <SelectValue placeholder="Select your department" />
            </SelectTrigger>
            <SelectContent>
              {departments.map((d) => (
                <SelectItem key={d} value={d}>
                  {d}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {department === DEPARTMENT_OTHER && (
            <div className="space-y-1.5 pt-1">
              <Label htmlFor="s-department-other">Your department</Label>
              <Input
                id="s-department-other"
                value={departmentOther}
                onChange={(e) => setDepartmentOther(e.target.value)}
                placeholder="Type your department"
                maxLength={DEPARTMENT_MAX}
                autoComplete="off"
                required
              />
            </div>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="s-batch">Batch</Label>
          <Input
            id="s-batch"
            value={batch}
            onChange={(e) => setBatch(e.target.value)}
            placeholder="e.g. 61st"
            maxLength={20}
            autoComplete="off"
            required
          />
        </div>

        {!existingUserId && (
          <div className="space-y-1.5">
            <Label htmlFor="s-password">Password</Label>
            <div className="relative">
              <Input
                id="s-password"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Create a password"
                autoComplete="new-password"
                minLength={8}
                required
                className="pr-10"
              />
              <button
                type="button"
                onClick={() => setShowPassword((s) => !s)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-2 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-md text-muted-foreground"
              >
                {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
          </div>
        )}

        {!existingUserId && (
          <div className="space-y-1.5">
            <Label htmlFor="s-confirm-password">Confirm Password</Label>
            <div className="relative">
              <Input
                id="s-confirm-password"
                type={showConfirm ? "text" : "password"}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter your password"
                autoComplete="new-password"
                minLength={8}
                required
                aria-invalid={mismatch || undefined}
                aria-describedby="s-confirm-error"
                className="pr-10"
              />
              <button
                type="button"
                onClick={() => setShowConfirm((s) => !s)}
                aria-label={showConfirm ? "Hide confirm password" : "Show confirm password"}
                className="absolute right-2 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-md text-muted-foreground"
              >
                {showConfirm ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
            <p
              id="s-confirm-error"
              role="alert"
              className={cn("text-xs text-destructive", !mismatch && "sr-only")}
            >
              {mismatch ? "Passwords do not match." : ""}
            </p>
          </div>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="s-photo">Profile Photo (Optional)</Label>
          <label
            htmlFor="s-photo"
            className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-border px-3 py-3 text-sm text-muted-foreground"
          >
            <Upload className="size-4" aria-hidden="true" />
            {photo ? photo.name : "Upload Photo"}
          </label>
          <input
            id="s-photo"
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={(e) => setPhoto(e.target.files?.[0] ?? null)}
          />
        </div>

        <div className="flex gap-2">
          <Button
            type="submit"
            className="flex-1"
            disabled={busy || !departmentValue || !batch.trim()}
          >
            {busy && <Loader2 className="mr-2 size-4 animate-spin" />}
            Create Account
          </Button>
        </div>
      </form>
    </div>
  );
}

function Field({
  id,
  label,
  icon: Icon,
  children,
}: {
  id: string;
  label: string;
  icon: typeof User;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="flex items-center gap-1.5">
        <Icon className="size-3.5 text-muted-foreground" aria-hidden="true" />
        {label}
      </Label>
      {children}
    </div>
  );
}

function StoreStep({
  sellerId,
  userId,
  universitySlug,
  onDone,
}: {
  sellerId: string;
  userId: string;
  universitySlug: string;
  onDone: () => void;
}) {
  const [logo, setLogo] = useState<File | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("");
  const [categoryOther, setCategoryOther] = useState("");
  const [contact, setContact] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [payments, setPayments] = useState<PaymentDraft>(() => paymentDraft(null));
  const [busy, setBusy] = useState(false);
  // Keep the uploaded logo so a retry after a validation error doesn't upload it again.
  const [uploadedLogo, setUploadedLogo] = useState<{ file: File; url: string } | null>(null);
  // Platform Fee popup: shown after the form checks pass, before the store is created.
  const [feeOpen, setFeeOpen] = useState(false);
  const [feeAcknowledged, setFeeAcknowledged] = useState(false);
  const creating = useRef(false);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy || creating.current) return;
    // Check the form before uploading anything (the API enforces the same rules).
    if (name.trim().length < 2)
      return void toast.error("Store name must be at least 2 characters.");
    if (description.trim().length < STORE_DESC_MIN)
      return void toast.error(`Store description must be at least ${STORE_DESC_MIN} characters.`);
    const descProblem = storeDescriptionProblem(description);
    if (descProblem) return void toast.error(descProblem);
    if (!category) return void toast.error("Select a store category.");
    if (category === OTHER_STORE_CATEGORY) {
      const named = checkCustomCategory(categoryOther, LISTED_STORE_CATEGORIES);
      if ("error" in named) return void toast.error(named.error);
    }
    if (contact.trim().length < 6) return void toast.error("Enter a valid contact number.");
    if (whatsapp && !WHATSAPP_DIGITS.test(whatsapp))
      return void toast.error(
        "Enter exactly 10 digits for WhatsApp after +880, or leave it empty.",
      );
    const paymentMethods = paymentPayload(payments);
    if (typeof paymentMethods === "string") return void toast.error(paymentMethods);
    // Seen and confirmed once in this flow (e.g. a retry after an error): don't ask again.
    if (feeAcknowledged) return void createStore();
    setFeeOpen(true);
  }

  async function createStore() {
    // One request at a time, whatever is clicked (the API also allows one store per seller).
    if (creating.current) return;
    const paymentMethods = paymentPayload(payments);
    if (typeof paymentMethods === "string") return void toast.error(paymentMethods);
    creating.current = true;
    setBusy(true);
    try {
      let logoUrl: string | null = null;
      if (logo) {
        if (uploadedLogo?.file === logo) {
          logoUrl = uploadedLogo.url;
        } else {
          try {
            logoUrl = await uploadImage(logo, "store-logo");
            setUploadedLogo({ file: logo, url: logoUrl });
          } catch (err) {
            toast.error(err instanceof Error ? err.message : "Logo upload failed.");
          }
        }
      }
      await apiPost("/seller/store", {
        name: name.trim(),
        description: description.trim(),
        category,
        category_other: category === OTHER_STORE_CATEGORY ? categoryOther.trim() : null,
        contact_number: contact.trim(),
        logo_url: logoUrl,
        whatsapp: whatsapp || null,
        payment_methods: paymentMethods,
        platform_fee_ack: true,
      });
      setFeeOpen(false);
      toast.success("Store submitted for review.");
      onDone();
    } catch (error) {
      setFeeOpen(false);
      toast.error(error instanceof Error ? error.message : "Could not submit your store.");
    } finally {
      creating.current = false;
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="text-center">
        <h1 className="text-xl font-semibold">Store Information</h1>
        <p className="mt-1 text-sm text-muted-foreground">Tell us about your store</p>
      </div>

      <form onSubmit={onSubmit} className="card-surface mt-5 space-y-4 p-4">
        <div className="space-y-1.5">
          <Label htmlFor="store-logo">Store Logo</Label>
          <label
            htmlFor="store-logo"
            className="flex h-32 cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-primary/40 bg-primary-soft/30 text-sm font-medium text-primary"
          >
            <Store className="size-6" aria-hidden="true" />
            {logo ? logo.name : "Upload Store Logo"}
          </label>
          <input
            id="store-logo"
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={(e) => setLogo(e.target.files?.[0] ?? null)}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="store-name">Store Name</Label>
          <Input
            id="store-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Enter your store name"
            maxLength={60}
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="store-desc">Store Description</Label>
          <Textarea
            id="store-desc"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What do you sell? e.g. Home-cooked lunch boxes delivered on campus"
            rows={4}
            required
            aria-describedby="store-desc-hint"
          />
          <div className="flex justify-between text-[11px] text-muted-foreground">
            <span
              id="store-desc-hint"
              className={
                description.length > 0 && description.trim().length < STORE_DESC_MIN
                  ? "text-destructive"
                  : undefined
              }
            >
              At least {STORE_DESC_MIN} characters
            </span>
            <WordCount text={description} />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label>Store Category</Label>
          <Select value={category} onValueChange={setCategory} required>
            <SelectTrigger>
              <SelectValue placeholder="Select category" />
            </SelectTrigger>
            <SelectContent>
              {storeCategories.map((c) => (
                <SelectItem key={c} value={c}>
                  {c}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {category === OTHER_STORE_CATEGORY && (
          <OtherCategoryField
            label="Name your store's category"
            placeholder="e.g. Handmade crafts"
            value={categoryOther}
            onChange={setCategoryOther}
            listed={LISTED_STORE_CATEGORIES}
            hint="Shown on your store page."
            onChoose={(listed) => {
              setCategory(listed);
              setCategoryOther("");
            }}
          />
        )}

        <div className="space-y-1.5">
          <Label htmlFor="store-contact">Contact Number</Label>
          <Input
            id="store-contact"
            type="tel"
            value={contact}
            onChange={(e) => setContact(e.target.value)}
            placeholder="Enter contact number"
            maxLength={20}
            required
          />
        </div>

        <WhatsAppField id="store-whatsapp" value={whatsapp} onChange={setWhatsapp} />

        <details className="rounded-xl border border-border p-3">
          <summary className="cursor-pointer text-sm font-semibold">
            bKash / Nagad payments{" "}
            <span className="font-normal text-muted-foreground">(optional)</span>
          </summary>
          <p className="mt-2 text-[11px] text-muted-foreground">
            Let buyers pay you directly. You can set this up later in Settings.
          </p>
          <div className="mt-3">
            <PaymentMethodsFields value={payments} onChange={setPayments} />
          </div>
        </details>

        <Button type="submit" className="w-full" disabled={busy || !category}>
          {busy && <Loader2 className="mr-2 size-4 animate-spin" />}
          Submit Store
        </Button>
      </form>
      <PlatformFeeDialog
        open={feeOpen}
        busy={busy}
        onConfirm={() => {
          setFeeAcknowledged(true);
          void createStore();
        }}
        onClose={() => setFeeOpen(false)}
      />
    </div>
  );
}
