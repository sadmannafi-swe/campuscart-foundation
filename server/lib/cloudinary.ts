import { v2 as cloudinary } from "cloudinary";
import type { UploadKind, UploadSignature } from "../../shared/types";
import { badRequest } from "./http";

interface CloudConfig {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
}

/** CLOUDINARY_URL=cloudinary://KEY:SECRET@CLOUD, or the three separate variables. */
export function getCloudinaryConfig(): CloudConfig | null {
  const url = process.env["CLOUDINARY_URL"];
  if (url) {
    const m = /^cloudinary:\/\/([^:]+):([^@]+)@(.+)$/.exec(url.trim());
    if (m) return { apiKey: m[1]!, apiSecret: m[2]!, cloudName: m[3]! };
  }
  const cloudName = process.env["CLOUDINARY_CLOUD_NAME"];
  const apiKey = process.env["CLOUDINARY_API_KEY"];
  const apiSecret = process.env["CLOUDINARY_API_SECRET"];
  if (!cloudName || !apiKey || !apiSecret) return null;
  return { cloudName, apiKey, apiSecret };
}

function requireConfig(): CloudConfig {
  const c = getCloudinaryConfig();
  if (!c) throw badRequest("Image uploads are not configured yet");
  cloudinary.config({
    cloud_name: c.cloudName,
    api_key: c.apiKey,
    api_secret: c.apiSecret,
    secure: true,
  });
  return c;
}

/** Student ID photos and profile photos are private ("authenticated" delivery). */
export const isPrivateKind = (kind: UploadKind) =>
  kind === "student-id" || kind === "avatar" || kind === "payment-proof";

export const uploadFolder = (kind: UploadKind, userId: string) => `campuscart/${kind}/${userId}`;

/**
 * Raster formats a browser upload may use. Cloudinary rejects anything else
 * (SVG can carry scripts, PDF/PSD are documents), and because the list is part
 * of the signed parameters a client cannot drop or widen it.
 */
export const ALLOWED_IMAGE_FORMATS = "jpg,jpeg,png,webp,gif,heic,heif,avif";

/** Signature for a direct browser → Cloudinary upload into the user's own folder. */
export function signUpload(kind: UploadKind, userId: string): UploadSignature {
  const c = requireConfig();
  const timestamp = Math.floor(Date.now() / 1000);
  const folder = uploadFolder(kind, userId);
  const type = isPrivateKind(kind) ? "authenticated" : "upload";
  const allowedFormats = ALLOWED_IMAGE_FORMATS;
  const params: Record<string, string | number> = {
    allowed_formats: allowedFormats,
    folder,
    timestamp,
  };
  if (type === "authenticated") params["type"] = type;
  const signature = cloudinary.utils.api_sign_request(params, c.apiSecret);
  return {
    cloudName: c.cloudName,
    apiKey: c.apiKey,
    timestamp,
    signature,
    folder,
    type,
    allowedFormats,
  };
}

/** Accept only public delivery URLs from our cloud, inside the user's folder for that kind. */
export function assertOwnImageUrl(
  url: string,
  kind: "product" | "store-logo" | "preowned" | "basha" | "event",
  userId: string,
): string {
  const c = getCloudinaryConfig();
  const prefix = c ? `https://res.cloudinary.com/${c.cloudName}/image/upload/` : null;
  const folder = uploadFolder(kind, userId);
  if (
    !prefix ||
    !url.startsWith(prefix) ||
    !url.includes(`/${folder}/`) ||
    url.includes("..") ||
    /[?#\s]/.test(url) ||
    url.length > 500
  ) {
    throw badRequest("Invalid image");
  }
  return url;
}

/** Validate a private public_id lives in the user's own folder for that kind. */
export function assertOwnPrivateId(
  publicId: string,
  userId: string,
  kind: "student-id" | "avatar" | "payment-proof" = "student-id",
): string {
  const folder = uploadFolder(kind, userId);
  if (
    !publicId.startsWith(`${folder}/`) ||
    publicId.includes("..") ||
    publicId.length > 300 ||
    /[^\w\-/.]/.test(publicId)
  ) {
    throw badRequest(
      kind === "avatar"
        ? "Invalid profile photo"
        : kind === "payment-proof"
          ? "Invalid payment screenshot"
          : "Invalid student ID image",
    );
  }
  return publicId;
}

/** Largest original image we keep; the browser checks this too, but a client can skip that. */
export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

type SizeProbe = (url: string) => Promise<number | null>;

/** Size of the stored original (Content-Length of a HEAD request), or null if unknown. */
const headProbe: SizeProbe = async (url) => {
  if (process.env["VITEST"]) return null; // tests never reach Cloudinary; they install a probe
  try {
    const res = await fetch(url, {
      method: "HEAD",
      redirect: "manual",
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const n = Number(res.headers.get("content-length"));
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
};

let sizeProbe: SizeProbe = headProbe;
/** Tests only: replace the size lookup (null restores the real one). */
export function setUploadSizeProbe(p: SizeProbe | null) {
  sizeProbe = p ?? headProbe;
}

/**
 * Server-side 8 MB limit for images already validated as the user's own uploads
 * (`assertOwnImageUrl` / `assertOwnPrivateId`, so only our Cloudinary is ever
 * contacted). Uploads go straight from the browser to Cloudinary, so the size is
 * checked when the image is attached to a listing, store, profile or order.
 * Rejects only a confirmed oversized file: if Cloudinary can't be reached the
 * save goes ahead rather than blocking sellers (Cloudinary's own plan limit still applies).
 */
export async function withinUploadLimit<T extends string | string[] | null>(
  ref: T,
  isPrivate = false,
): Promise<T> {
  if (ref === null) return ref;
  const list = Array.isArray(ref) ? ref : [ref];
  const urls = isPrivate ? list.map((id) => signedPrivateUrl(id)).filter(Boolean) : list;
  const sizes = await Promise.all((urls as string[]).map((u) => sizeProbe(u)));
  if (sizes.some((s) => s !== null && s > MAX_UPLOAD_BYTES))
    throw badRequest("Images must be smaller than 8 MB.");
  return ref;
}

/** Short-lived signed URL for admins to view a private student ID photo. */
export function signedPrivateUrl(publicId: string | null, width?: number): string | null {
  if (!publicId) return null;
  const c = getCloudinaryConfig();
  if (!c) return null;
  cloudinary.config({
    cloud_name: c.cloudName,
    api_key: c.apiKey,
    api_secret: c.apiSecret,
    secure: true,
  });
  return cloudinary.url(publicId, {
    ...(width
      ? { transformation: [{ width, crop: "limit", quality: "auto", fetch_format: "auto" }] }
      : {}),
    type: "authenticated",
    sign_url: true,
    secure: true,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
  } as never);
}
