import { describe, expect, it } from "vitest";
import { DOUBLE_ADVANCE_GUARD_MS, initialStageState, nextStage, transition, type StageState } from "@/lib/stageMachine";
import { STAGE_IDS } from "@/lib/types";

const at = (stage: StageState["stage"], changedAt: number | null = null): StageState => ({
  stage,
  changedBy: null,
  changedAt,
});

describe("stageMachine", () => {
  it("starts on gather", () => {
    expect(initialStageState.stage).toBe("gather");
  });

  it("USER_NEXT walks every stage in order and ends on done", () => {
    let state = initialStageState;
    const seen: string[] = [state.stage];
    for (let i = 0; i < STAGE_IDS.length; i++) {
      const t = transition(state, { type: "USER_NEXT", at: (i + 1) * 10_000 });
      expect(t.outcome).toBe("advanced");
      expect(t.state.changedBy).toBe("user");
      state = t.state;
      seen.push(state.stage);
    }
    expect(seen).toEqual([...STAGE_IDS, "done"]);
  });

  it("MODEL_NEXT advances when from_stage matches", () => {
    for (const id of STAGE_IDS) {
      const t = transition(at(id), { type: "MODEL_NEXT", from_stage: id, at: 5000 });
      expect(t.outcome).toBe("advanced");
      expect(t.state.stage).toBe(nextStage(id));
      expect(t.state.changedBy).toBe("model");
    }
  });

  it("review goes to done for both kinds of event", () => {
    expect(transition(at("review"), { type: "USER_NEXT", at: 1 }).state.stage).toBe("done");
    expect(transition(at("review"), { type: "MODEL_NEXT", from_stage: "review", at: 1 }).state.stage).toBe("done");
  });

  it("rejects a stale or unknown from_stage without changing state", () => {
    const state = at("cook");
    for (const from of ["gather", "melt_butter", "review", "nonsense"]) {
      const t = transition(state, { type: "MODEL_NEXT", from_stage: from, at: 99_999 });
      expect(t.outcome).toBe("rejected");
      expect(t.state).toBe(state);
    }
  });

  it("ignores a second advance inside the guard window", () => {
    const first = transition(initialStageState, { type: "USER_NEXT", at: 1000 });
    expect(first.state.stage).toBe("whisk");

    const tap = transition(first.state, { type: "USER_NEXT", at: 1000 + DOUBLE_ADVANCE_GUARD_MS - 1 });
    expect(tap.outcome).toBe("ignored");
    expect(tap.state.stage).toBe("whisk");

    const model = transition(first.state, { type: "MODEL_NEXT", from_stage: "whisk", at: 1200 });
    expect(model.outcome).toBe("ignored");
    expect(model.state.stage).toBe("whisk");

    const later = transition(first.state, { type: "USER_NEXT", at: 1000 + DOUBLE_ADVANCE_GUARD_MS });
    expect(later.outcome).toBe("advanced");
    expect(later.state.stage).toBe("move_phone");
  });

  it("a model call for the old stage right after a tap is rejected, not doubled", () => {
    const tapped = transition(at("gather"), { type: "USER_NEXT", at: 1000 });
    const t = transition(tapped.state, { type: "MODEL_NEXT", from_stage: "gather", at: 1001 });
    expect(t.outcome).toBe("rejected");
    expect(t.state.stage).toBe("whisk");
  });

  it("done is terminal", () => {
    const done = at("done", 0);
    expect(transition(done, { type: "USER_NEXT", at: 100_000 })).toEqual({ state: done, outcome: "ignored" });
    expect(transition(done, { type: "MODEL_NEXT", from_stage: "review", at: 100_000 }).outcome).toBe("rejected");
  });

  it("RESET returns to gather", () => {
    expect(transition(at("done", 5), { type: "RESET" }).state).toEqual(initialStageState);
  });
});
