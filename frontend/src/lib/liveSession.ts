import { ApiError, UNREACHABLE_MESSAGE, createSession } from "./api";
import { IS_MOCK } from "./env";
import type { NextStageToolResponse, SessionResponse, StageId, StageOrDone } from "./types";

// ---------------------------------------------------------------------------
// One connection. The real one wraps @google/genai; mocks/fakeLive.ts has the
// same shape, so nothing above this layer knows which it is talking to.
// ---------------------------------------------------------------------------

export interface ToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export interface ConnectionEvents {
  onAudio(base64Pcm: string): void;
  onInterrupted(): void;
  onCaption(text: string): void;
  onTurnComplete(): void;
  onToolCall(call: ToolCall): void;
  onResumeHandle(handle: string): void;
  onGoAway(): void;
  /** The socket closed or failed. Fired at most once per connection. */
  onClosed(): void;
}

export interface LiveConnection {
  sendAudio(base64Pcm: string): void;
  sendFrame(base64Jpeg: string): void;
  sendText(text: string): void;
  sendToolResponse(id: string, name: string, response: Record<string, unknown>): void;
  close(): void;
}

export type ConnectionOpener = (
  session: SessionResponse,
  stage: StageId,
  events: ConnectionEvents,
) => Promise<LiveConnection>;

const MIC_MIME = "audio/pcm;rate=16000";

/** The real connection: browser straight to Google with the temporary token. */
export const openRealConnection: ConnectionOpener = async (session, _stage, events) => {
  const { GoogleGenAI } = await import("@google/genai");
  const ai = new GoogleGenAI({ apiKey: session.token, httpOptions: { apiVersion: session.api_version } });

  let closed = false;
  const closedOnce = () => {
    if (closed) return;
    closed = true;
    events.onClosed();
  };

  const live = await ai.live.connect({
    model: session.model,
    config: session.live_config,
    callbacks: {
      onmessage: (msg) => {
        if (closed) return;
        const content = msg.serverContent;
        if (content) {
          if (content.interrupted) events.onInterrupted();
          for (const part of content.modelTurn?.parts ?? []) {
            const data = part.inlineData?.data;
            if (data) events.onAudio(data);
          }
          const text = content.outputTranscription?.text;
          if (text) events.onCaption(text);
          if (content.turnComplete) events.onTurnComplete();
        }
        for (const call of msg.toolCall?.functionCalls ?? []) {
          events.onToolCall({ id: call.id ?? "", name: call.name ?? "", args: call.args ?? {} });
        }
        const update = msg.sessionResumptionUpdate;
        if (update?.resumable && update.newHandle) events.onResumeHandle(update.newHandle);
        if (msg.goAway) events.onGoAway();
      },
      onerror: closedOnce,
      onclose: closedOnce,
    },
  });

  const safely = (send: () => void) => {
    if (closed) return;
    try {
      send();
    } catch {
      closedOnce();
    }
  };

  return {
    sendAudio: (data) => safely(() => live.sendRealtimeInput({ audio: { data, mimeType: MIC_MIME } })),
    sendFrame: (data) => safely(() => live.sendRealtimeInput({ video: { data, mimeType: "image/jpeg" } })),
    // See README "Sending text": the docs name sendRealtimeInput as the text method.
    sendText: (text) => safely(() => live.sendRealtimeInput({ text })),
    sendToolResponse: (id, name, response) =>
      safely(() => live.sendToolResponse({ functionResponses: [{ id, name, response }] })),
    close: () => {
      if (closed) return;
      closed = true; // a close we asked for is not a drop
      try {
        live.close();
      } catch {
        /* already gone */
      }
    },
  };
};

async function defaultOpener(): Promise<ConnectionOpener> {
  if (IS_MOCK) return (await import("@/mocks/fakeLive")).openFakeConnection;
  return openRealConnection;
}

// ---------------------------------------------------------------------------
// The session: owns connect, kickoff, reconnect and the resume handle. The mic
// and camera never stop for a reconnect; only the socket is replaced.
// ---------------------------------------------------------------------------

export type LiveStatus =
  | { kind: "idle" }
  | { kind: "connecting" }
  | { kind: "live" }
  | { kind: "reconnecting" }
  | { kind: "lost" }
  /** The backend refused or could not be reached. `retryAt` is a ms timestamp or null. */
  | { kind: "error"; message: string; retryAt: number | null }
  | { kind: "ended" };

export interface SessionEvents {
  onStatus(status: LiveStatus): void;
  onAudio(base64Pcm: string): void;
  onInterrupted(): void;
  onCaption(text: string): void;
  onTurnComplete(): void;
  /** Only `next_stage` arrives here. Return the response to send back. */
  onNextStage(fromStage: string): NextStageToolResponse;
}

export interface LiveSessionOptions {
  /** The stage the app is on right now; asked again for every (re)connect. */
  getStage(): StageOrDone;
  events: SessionEvents;
  /** Test seams. */
  opener?: ConnectionOpener;
  createSession?: typeof createSession;
  backoffMs?: number[];
  now?: () => number;
}

const BACKOFF_MS = [1000, 2000, 4000];
const RECONNECT_BEFORE_EXPIRY_MS = 2 * 60_000;

export class LiveSession {
  private conn: LiveConnection | null = null;
  private stageMessages: Record<StageId, string> | null = null;
  private handle: string | null = null;
  private status: LiveStatus = { kind: "idle" };
  /** Bumped whenever a connect loop starts or the session ends; stale work checks it and stops. */
  private generation = 0;
  private connecting = false;
  private everConnected = false;
  private expiryTimer: ReturnType<typeof setTimeout> | null = null;
  private turnWaiters: Array<{ resolve: () => void; notBefore: number }> = [];

  constructor(private readonly opts: LiveSessionOptions) {}

  getStatus(): LiveStatus {
    return this.status;
  }

  /** Message to send when the user taps Next onto `stage`, once a session has been issued. */
  stageMessage(stage: StageId): string | null {
    return this.stageMessages?.[stage] ?? null;
  }

  /** Open the first connection, or try again after "lost" or an error. */
  start(): void {
    if (this.connecting) return;
    void this.connectLoop(this.everConnected);
  }

  /** Forget the conversation and connect fresh (Cook again). */
  restart(): void {
    this.handle = null;
    this.everConnected = false;
    this.dropConnection();
    this.connecting = false;
    void this.connectLoop(false);
  }

  /** The page came back to the foreground: revive a socket that died while hidden. */
  onVisible(): void {
    if (this.status.kind === "lost") this.start();
  }

  end(): void {
    this.generation++;
    this.connecting = false;
    this.dropConnection();
    this.flushTurnWaiters();
    this.setStatus({ kind: "ended" });
  }

  sendAudio(base64Pcm: string): void {
    this.conn?.sendAudio(base64Pcm);
  }

  sendFrame(base64Jpeg: string): void {
    this.conn?.sendFrame(base64Jpeg);
  }

  /** Returns false when there is no live connection to carry it. */
  sendText(text: string): boolean {
    if (!this.conn) return false;
    this.conn.sendText(text);
    return true;
  }

  /**
   * Resolves when the coach finishes a turn, or after `timeoutMs`. A turn that
   * ends within `settleMs` is taken to be the one already in progress, not the
   * reply to what was just sent, and is skipped.
   */
  waitForTurnComplete(timeoutMs: number, settleMs = 0): Promise<void> {
    if (!this.conn) return Promise.resolve();
    return new Promise((resolve) => {
      const waiter = {
        notBefore: this.clock() + settleMs,
        resolve: () => {
          clearTimeout(timer);
          this.turnWaiters = this.turnWaiters.filter((w) => w !== waiter);
          resolve();
        },
      };
      const timer = setTimeout(waiter.resolve, timeoutMs);
      this.turnWaiters.push(waiter);
    });
  }

  // -- internals ------------------------------------------------------------

  private setStatus(status: LiveStatus): void {
    this.status = status;
    this.opts.events.onStatus(status);
  }

  private clock(): number {
    return (this.opts.now ?? Date.now)();
  }

  private flushTurnWaiters(onlyDue = false): void {
    const now = this.clock();
    for (const w of [...this.turnWaiters]) {
      if (!onlyDue || now >= w.notBefore) w.resolve();
    }
  }

  private dropConnection(): void {
    if (this.expiryTimer) clearTimeout(this.expiryTimer);
    this.expiryTimer = null;
    const conn = this.conn;
    this.conn = null;
    conn?.close();
  }

  /** The socket died, or is about to. Replace it, keeping the stage. */
  private reconnect(): void {
    if (this.status.kind === "ended" || this.connecting) return;
    this.dropConnection();
    this.flushTurnWaiters();
    void this.connectLoop(true);
  }

  private async connectLoop(isReconnect: boolean): Promise<void> {
    const generation = ++this.generation;
    const stale = () => generation !== this.generation;
    this.connecting = true;
    this.setStatus({ kind: isReconnect ? "reconnecting" : "connecting" });

    const backoff = this.opts.backoffMs ?? BACKOFF_MS;
    let lastError: unknown = null;

    for (let attempt = 0; attempt < backoff.length; attempt++) {
      const stage = this.opts.getStage();
      if (stage === "done") {
        // Nothing left to coach; do not spend a session on it.
        this.connecting = false;
        this.setStatus({ kind: "ended" });
        return;
      }
      try {
        await this.connectOnce(stage, generation);
        if (stale()) return;
        this.connecting = false;
        this.everConnected = true;
        this.setStatus({ kind: "live" });
        return;
      } catch (err) {
        if (stale()) return;
        lastError = err;
        // The backend said when to come back; hammering it will not help.
        if (err instanceof ApiError && err.retryAfterSeconds !== null) break;
        if (err instanceof ApiError && err.code === "invalid_request") break;
      }
      if (attempt < backoff.length - 1) {
        await sleep(backoff[attempt]);
        if (stale()) return;
      }
    }

    this.connecting = false;
    if (lastError instanceof ApiError && lastError.code !== "unreachable" && lastError.code !== "upstream_error") {
      const now = this.clock();
      const retryAt = lastError.retryAfterSeconds !== null ? now + lastError.retryAfterSeconds * 1000 : null;
      this.setStatus({ kind: "error", message: lastError.message, retryAt });
    } else if (isReconnect) {
      this.setStatus({ kind: "lost" });
    } else {
      const message = lastError instanceof ApiError ? lastError.message : UNREACHABLE_MESSAGE;
      this.setStatus({ kind: "error", message, retryAt: null });
    }
  }

  private async connectOnce(stage: StageId, generation: number): Promise<void> {
    try {
      await this.open(stage, this.handle, generation);
    } catch (err) {
      // A session request the backend answered is not the handle's fault.
      if (this.handle === null || err instanceof ApiError || generation !== this.generation) throw err;
      // Connecting with a handle failed: try once without it.
      this.handle = null;
      await this.open(stage, null, generation);
    }
  }

  private async open(stage: StageId, handle: string | null, generation: number): Promise<void> {
    const create = this.opts.createSession ?? createSession;
    const session = await create({ stage, resume_handle: handle });
    if (generation !== this.generation) return;

    const opener = this.opts.opener ?? (await defaultOpener());
    const { events } = this.opts;
    let conn: LiveConnection | null = null;
    let closedEarly = false;
    const isCurrent = () => conn !== null && this.conn === conn;

    conn = await opener(session, stage, {
      onAudio: (data) => isCurrent() && events.onAudio(data),
      onInterrupted: () => isCurrent() && events.onInterrupted(),
      onCaption: (text) => isCurrent() && events.onCaption(text),
      onTurnComplete: () => {
        if (!isCurrent()) return;
        events.onTurnComplete();
        this.flushTurnWaiters(true);
      },
      onToolCall: (call) => {
        if (!isCurrent() || !conn) return;
        if (call.name !== "next_stage") {
          conn.sendToolResponse(call.id, call.name, { ok: false });
          return;
        }
        const from = typeof call.args.from_stage === "string" ? call.args.from_stage : "";
        conn.sendToolResponse(call.id, call.name, { ...events.onNextStage(from) });
      },
      onResumeHandle: (h) => {
        if (isCurrent()) this.handle = h;
      },
      onGoAway: () => isCurrent() && this.reconnect(),
      onClosed: () => {
        if (conn === null) closedEarly = true;
        else if (isCurrent()) this.reconnect();
      },
    });

    if (generation !== this.generation) {
      conn.close();
      return;
    }
    if (closedEarly) throw new Error("Connection closed while opening");

    this.conn = conn;
    this.stageMessages = session.stage_messages;
    conn.sendText(session.kickoff_text);

    const msUntilRefresh = Date.parse(session.expires_at) - this.clock() - RECONNECT_BEFORE_EXPIRY_MS;
    if (Number.isFinite(msUntilRefresh)) {
      this.expiryTimer = setTimeout(() => this.reconnect(), Math.max(msUntilRefresh, 10_000));
    }
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
