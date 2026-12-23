"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AudioPlayer } from "@/lib/audioPlayer";
import {
  MediaError,
  type FrameSender,
  type MediaFailure,
  isMediaSupported,
  openCameraAndMic,
  startFrameSender,
  stopStream,
} from "@/lib/camera";
import { LiveSession, type LiveStatus } from "@/lib/liveSession";
import { type MicCapture, startMicCapture } from "@/lib/micCapture";
import { type StageState, initialStageState, transition } from "@/lib/stageMachine";
import type { NextStageToolResponse } from "@/lib/types";
import { ScreenWakeLock } from "@/lib/wakeLock";

export type Phase = "consent" | "requesting" | "blocked" | "cooking" | "done";

// Fixed app-to-coach lines from TECH_SPEC.md 5.5 and API_CONTRACT.md section 5.
const USER_ENDED_TEXT = "[APP] The user ended the session. Say a short goodbye.";
const FINISHED_INSTRUCTION = "The session is finished. Say a short goodbye.";
const GOODBYE_WAIT_MS = 5000;
const REVIEW_LINES_KEPT = 3;

export interface CookSession {
  phase: Phase;
  blockedBy: MediaFailure | null;
  stage: StageState;
  status: LiveStatus;
  /** The coach's current or latest sentence. */
  caption: string;
  muted: boolean;
  /** False when the browser cannot keep the screen awake. Null until known. */
  screenStaysOn: boolean | null;
  /** What the coach said during the review stage, latest last. */
  reviewLines: string[];
  /** Give this to the preview <video>. */
  videoRef: (el: HTMLVideoElement | null) => void;
  /** The consent tap. Opens camera and mic, unlocks audio, starts the coach. */
  accept(): void;
  next(): void;
  toggleMute(): void;
  retryConnection(): void;
  cookAgain(): void;
  /** Close everything: connection, camera, mic, wake lock. */
  end(): void;
}

export function useCookSession(): CookSession {
  const [phase, setPhase] = useState<Phase>("consent");
  const [blockedBy, setBlockedBy] = useState<MediaFailure | null>(null);
  const [stage, setStage] = useState<StageState>(initialStageState);
  const [status, setStatus] = useState<LiveStatus>({ kind: "idle" });
  const [caption, setCaption] = useState("");
  const [muted, setMuted] = useState(false);
  const [screenStaysOn, setScreenStaysOn] = useState<boolean | null>(null);
  const [reviewLines, setReviewLines] = useState<string[]>([]);

  const stageRef = useRef<StageState>(initialStageState);
  const sessionRef = useRef<LiveSession | null>(null);
  const playerRef = useRef<AudioPlayer | null>(null);
  const micRef = useRef<MicCapture | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const framesRef = useRef<FrameSender | null>(null);
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const wakeLockRef = useRef<ScreenWakeLock | null>(null);
  const busyRef = useRef(false);
  /** Bumped by Cook again and End, so a goodbye still in flight cannot close the next cook. */
  const runRef = useRef(0);
  /** Caption bookkeeping: the turn being spoken, and whether the next words start a new one. */
  const turnRef = useRef({ text: "", fresh: true, inReview: false });

  const attachVideo = useCallback(() => {
    const el = videoElRef.current;
    const stream = streamRef.current;
    framesRef.current?.stop();
    framesRef.current = null;
    if (!el || !stream) return;
    if (el.srcObject !== stream) el.srcObject = stream;
    void el.play().catch(() => {});
    framesRef.current = startFrameSender(el, (jpeg) => sessionRef.current?.sendFrame(jpeg));
  }, []);

  const videoRef = useCallback(
    (el: HTMLVideoElement | null) => {
      videoElRef.current = el;
      attachVideo();
    },
    [attachVideo],
  );

  const endTurn = useCallback(() => {
    const turn = turnRef.current;
    const text = turn.text.trim();
    if (text && turn.inReview) setReviewLines((lines) => [...lines, text].slice(-REVIEW_LINES_KEPT));
    turnRef.current = { text: "", fresh: true, inReview: false };
  }, []);

  /** Say goodbye, let the coach finish the sentence, then close the socket. */
  const finish = useCallback(async (by: "user" | "model") => {
    const session = sessionRef.current;
    const run = runRef.current;
    setPhase("done");
    if (!session) return;
    if (by === "user") session.sendText(USER_ENDED_TEXT);
    await session.waitForTurnComplete(GOODBYE_WAIT_MS, 800);
    if (run === runRef.current) session.end();
  }, []);

  const advance = useCallback((event: Parameters<typeof transition>[1]) => {
    const result = transition(stageRef.current, event);
    if (result.outcome === "advanced") {
      stageRef.current = result.state;
      setStage(result.state);
      if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate(40);
    }
    return result;
  }, []);

  const handleModelNext = useCallback(
    (fromStage: string): NextStageToolResponse => {
      const { outcome, state } = advance({ type: "MODEL_NEXT", from_stage: fromStage, at: Date.now() });
      const current = state.stage;
      if (outcome === "advanced") {
        if (current === "done") {
          void finish("model");
          return { ok: true, current_stage: "done", instruction: FINISHED_INSTRUCTION };
        }
        return { ok: true, current_stage: current, instruction: sessionRef.current?.stageMessage(current) ?? "" };
      }
      return {
        ok: false,
        current_stage: current,
        instruction:
          current === "done"
            ? FINISHED_INSTRUCTION
            : `The app is already on stage ${current}. Continue coaching that stage.`,
      };
    },
    [advance, finish],
  );

  const createLiveSession = useCallback(
    () =>
      new LiveSession({
        getStage: () => stageRef.current.stage,
        events: {
          onStatus: setStatus,
          onAudio: (data) => playerRef.current?.enqueue(data),
          onInterrupted: () => {
            playerRef.current?.flush();
            endTurn();
          },
          onCaption: (text) => {
            const turn = turnRef.current;
            if (turn.fresh) {
              turn.fresh = false;
              turn.text = "";
              turn.inReview = stageRef.current.stage === "review";
            }
            turn.text += text;
            setCaption(turn.text.trimStart());
          },
          onTurnComplete: endTurn,
          onNextStage: handleModelNext,
        },
      }),
    [endTurn, handleModelNext],
  );

  const teardown = useCallback(() => {
    runRef.current++;
    sessionRef.current?.end();
    sessionRef.current = null;
    framesRef.current?.stop();
    framesRef.current = null;
    micRef.current?.stop();
    micRef.current = null;
    stopStream(streamRef.current);
    streamRef.current = null;
    if (videoElRef.current) videoElRef.current.srcObject = null;
    wakeLockRef.current?.release();
    wakeLockRef.current = null;
    playerRef.current?.close();
    playerRef.current = null;
  }, []);

  const accept = useCallback(() => {
    if (busyRef.current || streamRef.current) return;
    if (!isMediaSupported() && !new URLSearchParams(window.location.search).has("fakecam")) {
      setBlockedBy("unsupported");
      setPhase("blocked");
      return;
    }
    busyRef.current = true;
    setPhase("requesting");

    // Everything below starts inside the tap itself; iPhone Safari insists on it.
    const AudioCtx: typeof AudioContext =
      window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    void ctx.resume().catch(() => {});
    const wakeLock = new ScreenWakeLock();
    wakeLockRef.current = wakeLock;
    void wakeLock.request().then(setScreenStaysOn);

    openCameraAndMic()
      .then(async (stream) => {
        streamRef.current = stream;
        playerRef.current = new AudioPlayer(ctx);
        attachVideo();
        if (stream.getAudioTracks().length > 0) {
          try {
            micRef.current = await startMicCapture(ctx, stream, (pcm) => sessionRef.current?.sendAudio(pcm));
          } catch {
            // The coach can still see and speak; the user can still tap Next.
          }
        }
        const session = createLiveSession();
        sessionRef.current = session;
        setPhase("cooking");
        session.start();
      })
      .catch((err: unknown) => {
        void ctx.close().catch(() => {});
        wakeLock.release();
        wakeLockRef.current = null;
        setBlockedBy(err instanceof MediaError ? err.reason : "unavailable");
        setPhase("blocked");
      })
      .finally(() => {
        busyRef.current = false;
      });
  }, [attachVideo, createLiveSession]);

  const next = useCallback(() => {
    const { outcome, state } = advance({ type: "USER_NEXT", at: Date.now() });
    if (outcome !== "advanced") return;
    if (state.stage === "done") {
      void finish("user");
      return;
    }
    const session = sessionRef.current;
    const message = session?.stageMessage(state.stage);
    // If the socket is down this is skipped; the reconnect kickoff carries the new stage.
    if (session && message) session.sendText(message);
  }, [advance, finish]);

  const toggleMute = useCallback(() => {
    setMuted((was) => {
      playerRef.current?.setMuted(!was);
      return !was;
    });
  }, []);

  const retryConnection = useCallback(() => sessionRef.current?.start(), []);

  const cookAgain = useCallback(() => {
    runRef.current++;
    stageRef.current = transition(stageRef.current, { type: "RESET" }).state;
    setStage(stageRef.current);
    turnRef.current = { text: "", fresh: true, inReview: false };
    setCaption("");
    setReviewLines([]);
    playerRef.current?.flush();
    setPhase("cooking");
    sessionRef.current?.restart();
  }, []);

  const end = useCallback(() => teardown(), [teardown]);

  // Coming back from a locked phone or another tab: wake audio, screen and socket.
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden || !streamRef.current) return;
      playerRef.current?.resume();
      void wakeLockRef.current?.request();
      sessionRef.current?.onVisible();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  // Leaving the page by any route turns the camera and mic off.
  useEffect(() => teardown, [teardown]);

  return {
    phase,
    blockedBy,
    stage,
    status,
    caption,
    muted,
    screenStaysOn,
    reviewLines,
    videoRef,
    accept,
    next,
    toggleMute,
    retryConnection,
    cookAgain,
    end,
  };
}
