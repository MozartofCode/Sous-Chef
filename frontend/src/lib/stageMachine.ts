import { STAGE_IDS, type StageOrDone } from "./types";

// Pure reducer: no browser APIs, no clocks. Time comes in on the event.

export const DOUBLE_ADVANCE_GUARD_MS = 1500;

export interface StageState {
  stage: StageOrDone;
  changedBy: "user" | "model" | null;
  /** Time of the last stage change, in ms. Null before the first one. */
  changedAt: number | null;
}

export type StageEvent =
  | { type: "USER_NEXT"; at: number }
  | { type: "MODEL_NEXT"; from_stage: string; at: number }
  | { type: "RESET" };

export type Outcome = "advanced" | "rejected" | "ignored" | "reset";

export interface Transition {
  state: StageState;
  outcome: Outcome;
}

export const initialStageState: StageState = { stage: "gather", changedBy: null, changedAt: null };

export function nextStage(stage: StageOrDone): StageOrDone {
  if (stage === "done") return "done";
  const i = STAGE_IDS.indexOf(stage);
  return i === STAGE_IDS.length - 1 ? "done" : STAGE_IDS[i + 1];
}

export function transition(state: StageState, event: StageEvent): Transition {
  if (event.type === "RESET") return { state: initialStageState, outcome: "reset" };

  if (state.stage === "done") {
    return { state, outcome: event.type === "MODEL_NEXT" ? "rejected" : "ignored" };
  }
  // A stale or repeated model call never moves the stage.
  if (event.type === "MODEL_NEXT" && event.from_stage !== state.stage) {
    return { state, outcome: "rejected" };
  }
  // A tap and a model call at the same moment move one stage, not two.
  if (state.changedAt !== null && event.at - state.changedAt < DOUBLE_ADVANCE_GUARD_MS) {
    return { state, outcome: "ignored" };
  }
  return {
    state: {
      stage: nextStage(state.stage),
      changedBy: event.type === "USER_NEXT" ? "user" : "model",
      changedAt: event.at,
    },
    outcome: "advanced",
  };
}

export function stageIndex(stage: StageOrDone): number {
  return stage === "done" ? STAGE_IDS.length : STAGE_IDS.indexOf(stage);
}
