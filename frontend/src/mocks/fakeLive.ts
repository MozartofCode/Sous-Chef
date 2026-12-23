import type { ConnectionEvents, ConnectionOpener, LiveConnection } from "@/lib/liveSession";
import { STAGE_IDS, type SessionResponse, type StageId, type StageOrDone } from "@/lib/types";

// A scripted stand-in for the Gemini Live connection (TECH_SPEC.md 5.8).
// It speaks in captions only: no audio is played in mock mode.

const LINES: Record<StageId, string[]> = {
  gather: [
    "Hi, I'm your coach. Let's make scrambled eggs together.",
    "Show me your eggs, butter and salt.",
    "I can see the eggs. Now the bowl, pan, spatula and fork.",
  ],
  whisk: [
    "Tap an egg on the counter, then open it over the bowl.",
    "Add a pinch of salt. A pinch is what fits between two fingers.",
    "Whisk means stir fast with the fork until it is all one yellow.",
  ],
  move_phone: [
    "Now prop your phone beside the stove, looking down into the pan.",
    "Keep it away from heat and splatter.",
    "I need to see the whole pan. Tell me when it's in place.",
  ],
  melt_butter: ["Turn the heat to medium.", "Add the butter to the pan.", "Let it melt. Foaming means small bubbles."],
  cook: ["Pour the eggs in.", "Push gently from the edges.", "Keep them moving. Check for liquid egg."],
  review: [
    "Turn the heat off and slide the eggs onto a plate.",
    "Those look soft and yellow. Nicely done.",
    "Next time, take the pan off the heat a little sooner.",
  ],
};

const CAPTION_GAP_MS = 2600;
const AUTO_ADVANCE_MS = 8000;

export interface FakeLiveControls {
  /** Kill the current socket, as if the network dropped. */
  drop(): void;
  /** Emit an "interrupted" event, as if the user spoke over the coach. */
  interrupt(): void;
  /** Make the next `n` connection attempts fail. */
  failNextConnects(n: number): void;
  /** Turn the fake model's own `next_stage` calls on or off. */
  setAutoAdvance(on: boolean): void;
  /** Call `next_stage` with any `from_stage`, to exercise stale calls. */
  callNextStage(fromStage: string): void;
  readonly stats: { frames: number; audioChunks: number; texts: string[]; toolResponses: unknown[]; connects: number };
}

declare global {
  interface Window {
    __fakeLive?: FakeLiveControls;
  }
}

const stats: FakeLiveControls["stats"] = { frames: 0, audioChunks: 0, texts: [], toolResponses: [], connects: 0 };
let failConnects = 0;
let autoAdvance = true;
let current: FakeConnection | null = null;

class FakeConnection implements LiveConnection {
  private stage: StageOrDone;
  private timers: ReturnType<typeof setTimeout>[] = [];
  private closed = false;
  private callId = 0;

  constructor(
    private readonly session: SessionResponse,
    stage: StageId,
    private readonly events: ConnectionEvents,
  ) {
    this.stage = stage;
    this.later(300, () => this.events.onResumeHandle(`fake-handle-${Date.now()}`));
  }

  sendAudio(): void {
    if (!this.closed) stats.audioChunks++;
  }

  sendFrame(): void {
    if (!this.closed) stats.frames++;
  }

  sendText(text: string): void {
    if (this.closed) return;
    stats.texts.push(text);
    if (text === this.session.kickoff_text) {
      this.runScript();
      return;
    }
    const stage = STAGE_IDS.find((id) => this.session.stage_messages[id] === text);
    if (stage) {
      this.stage = stage;
      this.runScript();
    } else {
      // The goodbye request: one short line, then the turn ends.
      this.clearTimers();
      this.say("Enjoy your eggs. Goodbye!", 200);
    }
  }

  sendToolResponse(_id: string, _name: string, response: Record<string, unknown>): void {
    if (this.closed) return;
    stats.toolResponses.push(response);
    if (response.ok !== true) return;
    const next = response.current_stage as StageOrDone;
    this.stage = next;
    if (next === "done") {
      this.clearTimers();
      this.say("Enjoy your eggs. Goodbye!", 200);
    } else {
      this.runScript();
    }
  }

  close(): void {
    this.closed = true;
    this.clearTimers();
    if (current === this) current = null;
  }

  drop(): void {
    if (this.closed) return;
    this.close();
    this.events.onClosed();
  }

  interrupt(): void {
    if (!this.closed) this.events.onInterrupted();
  }

  callNextStage(fromStage: string): void {
    if (this.closed) return;
    this.events.onToolCall({
      id: `fake-call-${++this.callId}`,
      name: "next_stage",
      args: { from_stage: fromStage, reason: "Scripted by the fake coach." },
    });
  }

  private runScript(): void {
    this.clearTimers();
    const stage = this.stage;
    if (stage === "done") return;
    LINES[stage].forEach((line, i) => this.say(line, 500 + i * CAPTION_GAP_MS));
    this.later(AUTO_ADVANCE_MS, () => {
      if (autoAdvance && this.stage === stage) this.callNextStage(stage);
    });
  }

  /** Emit one line word by word, the way live transcription arrives. */
  private say(line: string, delayMs: number): void {
    const words = line.split(" ");
    words.forEach((word, i) => {
      this.later(delayMs + i * 70, () => this.events.onCaption(i === 0 ? word : ` ${word}`));
    });
    this.later(delayMs + words.length * 70 + 50, () => this.events.onTurnComplete());
  }

  private later(ms: number, fn: () => void): void {
    this.timers.push(
      setTimeout(() => {
        if (!this.closed) fn();
      }, ms),
    );
  }

  private clearTimers(): void {
    this.timers.forEach(clearTimeout);
    this.timers = [];
  }
}

function installControls(): void {
  if (typeof window === "undefined" || window.__fakeLive) return;
  window.__fakeLive = {
    drop: () => current?.drop(),
    interrupt: () => current?.interrupt(),
    failNextConnects: (n) => {
      failConnects = n;
    },
    setAutoAdvance: (on) => {
      autoAdvance = on;
    },
    callNextStage: (fromStage) => current?.callNextStage(fromStage),
    stats,
  };
}

installControls();

export const openFakeConnection: ConnectionOpener = async (session, stage, events) => {
  installControls();
  await new Promise((resolve) => setTimeout(resolve, 400));
  stats.connects++;
  if (failConnects > 0) {
    failConnects--;
    throw new Error("Fake connection failure");
  }
  current = new FakeConnection(session, stage, events);
  return current;
};
