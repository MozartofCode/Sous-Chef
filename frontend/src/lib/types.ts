// TypeScript mirror of docs/API_CONTRACT.md. Keep the two in step.

export const STAGE_IDS = ["gather", "whisk", "move_phone", "melt_butter", "cook", "review"] as const;
export type StageId = (typeof STAGE_IDS)[number];

/** `done` exists only in the frontend. It is never sent to the backend. */
export type StageOrDone = StageId | "done";

export interface HealthResponse {
  status: string;
  model: string;
  version: string;
}

export interface Recipe {
  title: string;
  ingredients: string[];
  tools: string[];
  heat: string;
}

export interface Stage {
  id: StageId;
  order: number;
  title: string;
  phone_position: string;
  user_hint: string;
  checklist: string[];
  heat_on: boolean;
  next_label: string;
}

export interface StagesResponse {
  recipe: Recipe;
  stages: Stage[];
}

export interface SessionRequest {
  stage: StageId;
  resume_handle?: string | null;
}

/** Opaque to the frontend: passed unchanged to `ai.live.connect`. */
export type LiveConfig = Record<string, unknown>;

export interface SessionResponse {
  token: string;
  expires_at: string;
  new_session_expires_at: string;
  model: string;
  api_version: string;
  live_config: LiveConfig;
  kickoff_text: string;
  stage_messages: Record<StageId, string>;
}

export type ApiErrorCode =
  | "invalid_request"
  | "rate_limited"
  | "upstream_quota"
  | "upstream_error"
  | "internal_error";

export interface ApiErrorBody {
  error: { code: ApiErrorCode; message: string; retry_after_seconds?: number };
}

export interface NextStageArgs {
  from_stage: string;
  reason?: string;
}

export interface NextStageToolResponse {
  ok: boolean;
  current_stage: StageOrDone;
  instruction: string;
}
