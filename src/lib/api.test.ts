import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  api,
  ApiError,
  apiPost,
  isConnectionError,
  isNetworkError,
  NETWORK_ERROR,
  OFFLINE_MESSAGE,
  READ_TIMEOUT_MS,
  retryQuery,
  TIMEOUT_MESSAGE,
} from "@/lib/api";
import { onConnectionChange } from "@/lib/connection";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** A fetch that never answers, like a connection whose packets are dropped, until aborted. */
const stalledFetch = (_url: string, init?: RequestInit) =>
  new Promise<Response>((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () =>
      reject(new DOMException("The operation was aborted.", "AbortError")),
    );
  });

describe("api() on a bad connection", () => {
  let reports: boolean[];
  let stop: () => void;

  beforeEach(() => {
    reports = [];
    stop = onConnectionChange((ok) => reports.push(ok));
  });
  afterEach(() => {
    stop();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("turns a failed request into a clear, retryable error and reports it", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    const err = await api("/catalog").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 0, code: NETWORK_ERROR, message: OFFLINE_MESSAGE });
    expect(isNetworkError(err)).toBe(true);
    expect(reports).toEqual([false]);
  });

  it("gives up on a read that gets no answer within the deadline", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn(stalledFetch));
    const pending = api("/catalog").catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(READ_TIMEOUT_MS - 1);
    expect(reports).toEqual([]); // still waiting
    await vi.advanceTimersByTimeAsync(1);
    const err = await pending;
    expect(err).toMatchObject({ status: 0, code: NETWORK_ERROR, message: TIMEOUT_MESSAGE });
    expect(reports).toEqual([false]);
  });

  it("never abandons a write, which the server may already have applied", async () => {
    const fetchMock = vi.fn().mockResolvedValue(json(201, { id: "o1" }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(apiPost("/orders", { items: [] })).resolves.toEqual({ id: "o1" });
    const init = fetchMock.mock.calls[0]![1] as RequestInit;
    expect(init.method).toBe("POST");
    expect(init.signal).toBeUndefined();
  });

  it("a read that answers in time is unaffected, and the deadline is cleared", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json(200, { ok: 1 })));
    await expect(api("/catalog")).resolves.toEqual({ ok: 1 });
    expect(vi.getTimerCount()).toBe(0);
    expect(reports).toEqual([true]);
  });

  it("an HTTP error is an answer: the connection works, the error is the server's", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json(503, { error: "Busy" })));
    const err = await api("/catalog").catch((e: unknown) => e);
    expect(err).toMatchObject({ status: 503, message: "Busy" });
    expect(isNetworkError(err)).toBe(false);
    expect(reports).toEqual([true]);
  });
});

describe("retry policy", () => {
  const network = new ApiError(0, OFFLINE_MESSAGE, NETWORK_ERROR);
  const server = new ApiError(500, "Something went wrong. Please try again.");

  it("retries a request that got no answer up to three attempts in all", () => {
    expect([0, 1, 2, 3].map((n) => retryQuery(n, network))).toEqual([true, true, true, false]);
  });

  it("retries any other failure once, as before", () => {
    expect([0, 1].map((n) => retryQuery(n, server))).toEqual([true, false]);
    expect([0, 1].map((n) => retryQuery(n, new ApiError(404, "Not found")))).toEqual([true, false]);
  });
});

describe("isConnectionError", () => {
  it("covers missing data and code chunks that failed to download", () => {
    expect(isConnectionError(new ApiError(0, OFFLINE_MESSAGE, NETWORK_ERROR))).toBe(true);
    for (const message of [
      "Failed to fetch dynamically imported module: https://x/assets/a.js",
      "error loading dynamically imported module: https://x/assets/a.js",
      "Importing a module script failed.",
    ])
      expect(isConnectionError(new TypeError(message))).toBe(true);
  });

  it("leaves real errors alone", () => {
    expect(isConnectionError(new ApiError(500, "Boom"))).toBe(false);
    expect(isConnectionError(new Error("Cannot read properties of undefined"))).toBe(false);
    expect(isConnectionError("Failed to fetch dynamically imported module")).toBe(false);
  });
});
