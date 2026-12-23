import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import {
  LiveSession,
  type ConnectionEvents,
  type ConnectionOpener,
  type LiveStatus,
  type SessionEvents,
} from "@/lib/liveSession";
import session from "@/mocks/session.json";
import type { SessionRequest, SessionResponse, StageOrDone } from "@/lib/types";

const baseSession = session as SessionResponse;

interface FakeConn {
  events: ConnectionEvents;
  texts: string[];
  toolResponses: Array<{ id: string; name: string; response: Record<string, unknown> }>;
  closed: boolean;
}

function harness(opts: { stage?: StageOrDone } = {}) {
  const conns: FakeConn[] = [];
  const requests: SessionRequest[] = [];
  const statuses: LiveStatus["kind"][] = [];
  let stage: StageOrDone = opts.stage ?? "gather";
  let openFailures = 0;
  let failWhenHandle = false;
  let sessionError: Error | null = null;

  const opener: ConnectionOpener = async (_session, _stage, events) => {
    const usedHandle = requests[requests.length - 1]?.resume_handle;
    if (failWhenHandle && usedHandle) throw new Error("bad handle");
    if (openFailures > 0) {
      openFailures--;
      throw new Error("socket failed");
    }
    const conn: FakeConn = { events, texts: [], toolResponses: [], closed: false };
    conns.push(conn);
    return {
      sendAudio: () => {},
      sendFrame: () => {},
      sendText: (t) => void conn.texts.push(t),
      sendToolResponse: (id, name, response) => void conn.toolResponses.push({ id, name, response }),
      close: () => void (conn.closed = true),
    };
  };

  const events: SessionEvents = {
    onStatus: (s) => void statuses.push(s.kind),
    onAudio: vi.fn(),
    onInterrupted: vi.fn(),
    onCaption: vi.fn(),
    onTurnComplete: vi.fn(),
    onNextStage: vi.fn((from: string) => ({ ok: from === stage, current_stage: stage, instruction: "x" })),
  };

  const live = new LiveSession({
    getStage: () => stage,
    events,
    opener,
    createSession: async (req) => {
      requests.push(req);
      if (sessionError) throw sessionError;
      return { ...baseSession, expires_at: new Date(Date.now() + 30 * 60_000).toISOString() };
    },
  });

  return {
    live,
    conns,
    requests,
    statuses,
    events,
    setStage: (s: StageOrDone) => void (stage = s),
    failOpens: (n: number) => void (openFailures = n),
    failWhenHandle: (on: boolean) => void (failWhenHandle = on),
    failSession: (e: Error | null) => void (sessionError = e),
    last: () => conns[conns.length - 1],
  };
}

const flush = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("LiveSession", () => {
  it("connects, sends the kickoff text and goes live", async () => {
    const h = harness();
    h.live.start();
    await flush();
    expect(h.statuses).toEqual(["connecting", "live"]);
    expect(h.requests).toEqual([{ stage: "gather", resume_handle: null }]);
    expect(h.last().texts).toEqual([baseSession.kickoff_text]);
    expect(h.live.stageMessage("cook")).toBe(baseSession.stage_messages.cook);
  });

  it("reconnects on a drop with the current stage and the stored handle", async () => {
    const h = harness();
    h.live.start();
    await flush();
    h.last().events.onResumeHandle("handle-1");
    h.setStage("cook");
    h.last().events.onClosed();
    await flush();
    expect(h.statuses).toEqual(["connecting", "live", "reconnecting", "live"]);
    expect(h.requests[1]).toEqual({ stage: "cook", resume_handle: "handle-1" });
    expect(h.conns).toHaveLength(2);
  });

  it("reconnects on goAway and closes the old socket", async () => {
    const h = harness();
    h.live.start();
    await flush();
    const first = h.last();
    first.events.onGoAway();
    await flush();
    expect(first.closed).toBe(true);
    expect(h.conns).toHaveLength(2);
    expect(h.live.getStatus().kind).toBe("live");
  });

  it("reconnects two minutes before the token expires", async () => {
    const h = harness();
    h.live.start();
    await flush();
    await vi.advanceTimersByTimeAsync(27 * 60_000);
    expect(h.conns).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(61_000);
    expect(h.conns).toHaveLength(2);
  });

  it("retries once without the handle when connecting with it fails", async () => {
    const h = harness();
    h.live.start();
    await flush();
    h.last().events.onResumeHandle("stale");
    h.failWhenHandle(true);
    h.last().events.onClosed();
    await flush();
    expect(h.requests.slice(1)).toEqual([
      { stage: "gather", resume_handle: "stale" },
      { stage: "gather", resume_handle: null },
    ]);
    expect(h.live.getStatus().kind).toBe("live");
  });

  it("backs off 1 s, 2 s, then shows lost after three failures; Retry recovers", async () => {
    const h = harness();
    h.live.start();
    await flush();
    h.failOpens(3);
    h.last().events.onClosed();
    await flush();
    expect(h.requests).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(999);
    expect(h.requests).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(h.requests).toHaveLength(3);
    await vi.advanceTimersByTimeAsync(2000);
    expect(h.requests).toHaveLength(4);
    expect(h.live.getStatus().kind).toBe("lost");

    h.live.start();
    await flush();
    expect(h.live.getStatus().kind).toBe("live");
    expect(h.statuses.slice(-2)).toEqual(["reconnecting", "live"]);
  });

  it("comes back when the page is visible again after the connection was lost", async () => {
    const h = harness();
    h.live.start();
    await flush();
    h.failOpens(3);
    h.last().events.onClosed();
    await vi.advanceTimersByTimeAsync(3000);
    expect(h.live.getStatus().kind).toBe("lost");
    h.live.onVisible();
    await flush();
    expect(h.live.getStatus().kind).toBe("live");
  });

  it("shows the backend's message and wait for rate limits, without retrying", async () => {
    const h = harness();
    h.failSession(new ApiError("rate_limited", "Too many sessions.", 429, 120));
    const before = Date.now();
    h.live.start();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(h.requests).toHaveLength(1);
    const status = h.live.getStatus();
    expect(status).toMatchObject({ kind: "error", message: "Too many sessions." });
    if (status.kind === "error") expect(status.retryAt).toBe(before + 120_000);
  });

  it("reports an unreachable backend on the first connect", async () => {
    const h = harness();
    h.failSession(new ApiError("unreachable", "Can't reach the coach. Check your connection.", 0));
    h.live.start();
    await vi.advanceTimersByTimeAsync(3000);
    expect(h.requests).toHaveLength(3);
    expect(h.live.getStatus()).toMatchObject({ kind: "error", message: "Can't reach the coach. Check your connection." });
  });

  it("answers next_stage with the app's response and unknown tools with ok false", async () => {
    const h = harness();
    h.live.start();
    await flush();
    const conn = h.last();
    conn.events.onToolCall({ id: "1", name: "next_stage", args: { from_stage: "gather", reason: "r" } });
    conn.events.onToolCall({ id: "2", name: "order_pizza", args: {} });
    expect(h.events.onNextStage).toHaveBeenCalledWith("gather");
    expect(conn.toolResponses).toEqual([
      { id: "1", name: "next_stage", response: { ok: true, current_stage: "gather", instruction: "x" } },
      { id: "2", name: "order_pizza", response: { ok: false } },
    ]);
  });

  it("ignores events from a socket it has already replaced", async () => {
    const h = harness();
    h.live.start();
    await flush();
    const old = h.last();
    old.events.onGoAway();
    await flush();
    old.events.onCaption("ghost");
    old.events.onClosed();
    await flush();
    expect(h.events.onCaption).not.toHaveBeenCalled();
    expect(h.conns).toHaveLength(2);
  });

  it("end() closes the socket and a later close does not reconnect", async () => {
    const h = harness();
    h.live.start();
    await flush();
    const conn = h.last();
    h.live.end();
    conn.events.onClosed();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(conn.closed).toBe(true);
    expect(h.conns).toHaveLength(1);
    expect(h.live.getStatus().kind).toBe("ended");
  });

  it("waitForTurnComplete skips a turn that ends inside the settle window, and times out", async () => {
    const h = harness();
    h.live.start();
    await flush();
    let done = false;
    void h.live.waitForTurnComplete(5000, 800).then(() => (done = true));
    h.last().events.onTurnComplete();
    await flush();
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(900);
    h.last().events.onTurnComplete();
    await flush();
    expect(done).toBe(true);

    let timedOut = false;
    void h.live.waitForTurnComplete(5000).then(() => (timedOut = true));
    await vi.advanceTimersByTimeAsync(5000);
    expect(timedOut).toBe(true);
  });

  it("restart() forgets the handle", async () => {
    const h = harness();
    h.live.start();
    await flush();
    h.last().events.onResumeHandle("old");
    h.live.restart();
    await flush();
    expect(h.requests[1]).toEqual({ stage: "gather", resume_handle: null });
    expect(h.statuses.slice(-2)).toEqual(["connecting", "live"]);
  });
});
