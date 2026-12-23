import { IS_MOCK } from "./env";
import type { ApiErrorBody, SessionRequest, SessionResponse, StagesResponse } from "./types";

export type ClientErrorCode = ApiErrorBody["error"]["code"] | "unreachable";

export const UNREACHABLE_MESSAGE = "Can't reach the coach. Check your connection.";

export class ApiError extends Error {
  readonly code: ClientErrorCode;
  readonly status: number;
  readonly retryAfterSeconds: number | null;

  constructor(code: ClientErrorCode, message: string, status: number, retryAfterSeconds: number | null = null) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/** Turn any non-2xx response into an ApiError, following API_CONTRACT.md section 6. */
export function toApiError(status: number, body: unknown): ApiError {
  const err = (body as Partial<ApiErrorBody> | null)?.error;
  if (err && typeof err.code === "string" && typeof err.message === "string") {
    const hasRetry = err.code === "rate_limited" || err.code === "upstream_quota";
    const retry = hasRetry && typeof err.retry_after_seconds === "number" ? err.retry_after_seconds : null;
    return new ApiError(err.code, err.message, status, retry);
  }
  // Not the contract's shape: most often the dev proxy answering because the backend is down.
  return new ApiError("unreachable", UNREACHABLE_MESSAGE, status);
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, init);
  } catch {
    throw new ApiError("unreachable", UNREACHABLE_MESSAGE, 0);
  }
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  if (!res.ok) throw toApiError(res.status, body);
  if (body === null) throw new ApiError("unreachable", UNREACHABLE_MESSAGE, res.status);
  return body as T;
}

export async function getStages(): Promise<StagesResponse> {
  if (IS_MOCK) {
    const mod = await import("@/mocks/stages.json");
    return mod.default as StagesResponse;
  }
  return request<StagesResponse>("/api/stages");
}

export async function createSession(req: SessionRequest): Promise<SessionResponse> {
  if (IS_MOCK) {
    const mod = await import("@/mocks/session.json");
    const now = Date.now();
    return {
      ...(mod.default as SessionResponse),
      expires_at: new Date(now + 30 * 60_000).toISOString(),
      new_session_expires_at: new Date(now + 60_000).toISOString(),
    };
  }
  return request<SessionResponse>("/api/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ stage: req.stage, resume_handle: req.resume_handle ?? null }),
  });
}
