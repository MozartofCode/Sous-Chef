import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, UNREACHABLE_MESSAGE, createSession, getStages, toApiError } from "@/lib/api";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

afterEach(() => vi.unstubAllGlobals());

describe("toApiError", () => {
  it("keeps the contract's code and message", () => {
    const e = toApiError(400, { error: { code: "invalid_request", message: "Unknown stage." } });
    expect(e).toBeInstanceOf(ApiError);
    expect(e.code).toBe("invalid_request");
    expect(e.message).toBe("Unknown stage.");
    expect(e.retryAfterSeconds).toBeNull();
  });

  it("reads retry_after_seconds for rate_limited and upstream_quota only", () => {
    expect(toApiError(429, { error: { code: "rate_limited", message: "m", retry_after_seconds: 120 } }).retryAfterSeconds).toBe(120);
    expect(toApiError(429, { error: { code: "upstream_quota", message: "m", retry_after_seconds: 30 } }).retryAfterSeconds).toBe(30);
    expect(toApiError(502, { error: { code: "upstream_error", message: "m", retry_after_seconds: 5 } }).retryAfterSeconds).toBeNull();
    expect(toApiError(429, { error: { code: "rate_limited", message: "m" } }).retryAfterSeconds).toBeNull();
  });

  it("treats an unexpected body as unreachable", () => {
    for (const body of [null, "Internal Server Error", {}, { error: "nope" }]) {
      const e = toApiError(500, body);
      expect(e.code).toBe("unreachable");
      expect(e.message).toBe(UNREACHABLE_MESSAGE);
    }
  });
});

describe("api calls (real mode)", () => {
  it("posts stage and resume handle to /api/session", async () => {
    const fetchMock = vi.fn().mockResolvedValue(json(200, { token: "auth_tokens/x" }));
    vi.stubGlobal("fetch", fetchMock);
    const res = await createSession({ stage: "cook", resume_handle: "h1" });
    expect(res.token).toBe("auth_tokens/x");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/session");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({ stage: "cook", resume_handle: "h1" });
  });

  it("sends resume_handle null when there is none", async () => {
    const fetchMock = vi.fn().mockResolvedValue(json(200, {}));
    vi.stubGlobal("fetch", fetchMock);
    await createSession({ stage: "gather" });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ stage: "gather", resume_handle: null });
  });

  it("maps a 429 to an ApiError with the wait", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(json(429, { error: { code: "rate_limited", message: "Too many sessions.", retry_after_seconds: 90 } })),
    );
    await expect(createSession({ stage: "gather" })).rejects.toMatchObject({
      code: "rate_limited",
      message: "Too many sessions.",
      retryAfterSeconds: 90,
      status: 429,
    });
  });

  it("maps a network failure to unreachable", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await expect(getStages()).rejects.toMatchObject({ code: "unreachable", message: UNREACHABLE_MESSAGE });
  });

  it("maps a non-JSON 500 (backend down behind the proxy) to unreachable", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("Internal Server Error", { status: 500 })));
    await expect(getStages()).rejects.toMatchObject({ code: "unreachable" });
  });
});
