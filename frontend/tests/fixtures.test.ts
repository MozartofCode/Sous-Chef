import { describe, expect, it } from "vitest";
import health from "@/mocks/health.json";
import session from "@/mocks/session.json";
import stages from "@/mocks/stages.json";
import { STAGE_IDS } from "@/lib/types";

// Field lists from docs/API_CONTRACT.md sections 2 to 4.

describe("fixtures match the API contract", () => {
  it("health.json", () => {
    expect(Object.keys(health).sort()).toEqual(["model", "status", "version"]);
    expect(health.status).toBe("ok");
  });

  it("stages.json has the recipe and six complete stages in order", () => {
    expect(Object.keys(stages).sort()).toEqual(["recipe", "stages"]);
    expect(Object.keys(stages.recipe).sort()).toEqual(["heat", "ingredients", "title", "tools"]);
    expect(stages.stages.map((s) => s.id)).toEqual([...STAGE_IDS]);
    const titles = ["Gather", "Crack and whisk", "Move phone", "Melt butter", "Cook", "Plate and review"];
    const heat = [false, false, false, true, true, false];
    stages.stages.forEach((s, i) => {
      expect(Object.keys(s).sort()).toEqual(
        ["checklist", "heat_on", "id", "next_label", "order", "phone_position", "title", "user_hint"].sort(),
      );
      expect(s.order).toBe(i + 1);
      expect(s.title).toBe(titles[i]);
      expect(s.heat_on).toBe(heat[i]);
      expect(Array.isArray(s.checklist)).toBe(true);
      expect(s.next_label.length).toBeGreaterThan(0);
    });
  });

  it("session.json has every field and all six stage messages", () => {
    expect(Object.keys(session).sort()).toEqual(
      ["api_version", "expires_at", "kickoff_text", "live_config", "model", "new_session_expires_at", "stage_messages", "token"].sort(),
    );
    expect(Object.keys(session.stage_messages)).toEqual([...STAGE_IDS]);
    expect(Object.keys(session.live_config).sort()).toEqual(
      [
        "contextWindowCompression",
        "outputAudioTranscription",
        "proactivity",
        "realtimeInputConfig",
        "responseModalities",
        "sessionResumption",
        "speechConfig",
        "systemInstruction",
        "tools",
      ].sort(),
    );
    const decl = session.live_config.tools[0].functionDeclarations[0];
    expect(decl.name).toBe("next_stage");
    expect(decl.parameters.properties.from_stage.enum).toEqual([...STAGE_IDS]);
    expect(Number.isNaN(Date.parse(session.expires_at))).toBe(false);
  });
});
