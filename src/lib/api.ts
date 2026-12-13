import { reportConnection } from "./connection";

/** Thin JSON client for the Express API (same origin, cookie session). */
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    /** Machine-readable reason from the API (`code`), e.g. "ADMIN_REAUTH_REQUIRED". */
    public code?: string,
  ) {
    super(message);
  }
}

/** `ApiError.code` (with status 0) when a request got no answer: offline, dropped, timed out. */
export const NETWORK_ERROR = "NETWORK";

/**
 * A read that has had no answer by now is abandoned, so a stalled connection (common on
 * mobile data) ends in an error that can be retried instead of a page that loads forever.
 * API answers are small: even a slow 2G link returns one in a few seconds.
 */
export const READ_TIMEOUT_MS = 15_000;

export const OFFLINE_MESSAGE =
  "Can't reach CampusCart. Check your internet connection and try again.";
export const TIMEOUT_MESSAGE =
  "CampusCart is taking too long to answer. Check your connection and try again.";

export const isNetworkError = (err: unknown) =>
  err instanceof ApiError && err.code === NETWORK_ERROR;

/** What browsers report when a page's code chunk didn't download (Chrome, Firefox, Safari). */
const CHUNK_FAILED =
  /^(Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed)/;

/** The page's data or code never arrived: no connection, a dropped one, or a blocked one. */
export const isConnectionError = (err: unknown) =>
  isNetworkError(err) || (err instanceof Error && CHUNK_FAILED.test(err.message));

/**
 * Default React Query retry policy. A request that got no answer is retried twice more
 * (after 1 s and 2 s) because mobile connections drop and come back; anything else is
 * retried once.
 */
export const retryQuery = (failures: number, err: unknown) =>
  failures < (isNetworkError(err) ? 3 : 1);

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export async function api<T>(
  path: string,
  options: { method?: Method; body?: unknown } = {},
): Promise<T> {
  const method = options.method ?? "GET";
  const init: RequestInit = { method, credentials: "same-origin" };
  if (options.body !== undefined) {
    init.headers = { "content-type": "application/json" };
    init.body = JSON.stringify(options.body);
  }
  // Only reads get a deadline: a write that timed out here may still have been applied
  // on the server, so giving up on it early could lead to it being sent twice.
  const deadline = method === "GET" ? new AbortController() : null;
  const timer = deadline ? setTimeout(() => deadline.abort(), READ_TIMEOUT_MS) : undefined;
  if (deadline) init.signal = deadline.signal;
  let res: Response;
  let text: string;
  try {
    res = await fetch(`/api${path}`, init);
    text = await res.text();
  } catch {
    reportConnection(false);
    throw new ApiError(
      0,
      deadline?.signal.aborted ? TIMEOUT_MESSAGE : OFFLINE_MESSAGE,
      NETWORK_ERROR,
    );
  } finally {
    clearTimeout(timer);
  }
  reportConnection(true);
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const err =
      data && typeof data === "object" && "error" in data
        ? (data as { error: unknown }).error
        : null;
    const message =
      typeof err === "string" && err
        ? err
        : res.status === 401
          ? "Please log in to continue"
          : "Something went wrong. Please try again.";
    const code =
      data && typeof data === "object" && "code" in data && typeof data.code === "string"
        ? data.code
        : undefined;
    throw new ApiError(res.status, message, code);
  }
  return data as T;
}

export const apiPost = <T>(path: string, body?: unknown) =>
  api<T>(path, { method: "POST", body: body ?? {} });
export const apiPatch = <T>(path: string, body: unknown) => api<T>(path, { method: "PATCH", body });
export const apiPut = <T>(path: string, body: unknown) => api<T>(path, { method: "PUT", body });
export const apiDelete = <T>(path: string) => api<T>(path, { method: "DELETE" });
