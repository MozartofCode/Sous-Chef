"use client";

import { useEffect, useState } from "react";
import type { LiveStatus } from "@/lib/liveSession";

/** Whether the coach is there, in a dot and a few plain words. */
export function StatusBanner({ status, onRetry }: { status: LiveStatus; onRetry(): void }) {
  const secondsLeft = useCountdown(status.kind === "error" ? status.retryAt : null);

  if (status.kind === "lost" || status.kind === "error") {
    const waiting = secondsLeft > 0;
    return (
      <div role="alert" data-testid="status" data-status={status.kind} className="rounded-[20px] bg-shell p-3.5 text-pan">
        <p className="flex items-start gap-2.5 text-[19px] leading-snug font-bold">
          <Dot className="mt-[0.4em] bg-heat" />
          {status.kind === "lost" ? "Connection lost" : status.message}
        </p>
        <p className="mt-1 pl-[26px] text-[18px] leading-snug">The buttons below still work.</p>
        <button
          type="button"
          onClick={onRetry}
          disabled={waiting}
          data-testid="retry"
          className="display mt-3 min-h-[56px] w-full touch-manipulation rounded-2xl bg-pan px-4 text-[21px] text-shell disabled:opacity-50"
        >
          {waiting ? `Try again in ${formatWait(secondsLeft)}` : "Try again"}
        </button>
      </div>
    );
  }

  const view = {
    idle: { dot: "bg-shell/50", text: "" },
    connecting: { dot: "animate-breathe bg-yolk", text: "Getting your coach\u2026" },
    reconnecting: { dot: "animate-breathe bg-yolk", text: "Reconnecting\u2026 keep going." },
    live: { dot: "bg-chive", text: "Coach is watching" },
    ended: { dot: "bg-shell/50", text: "Coach has left" },
  }[status.kind];

  return (
    <p
      role="status"
      data-testid="status"
      data-status={status.kind}
      className="flex min-h-7 items-center gap-2.5 text-[18px] text-shell"
    >
      <Dot className={view.dot} />
      {view.text}
    </p>
  );
}

function Dot({ className }: { className: string }) {
  return <span aria-hidden className={`size-4 shrink-0 rounded-full ${className}`} />;
}

function formatWait(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return m > 0 ? `${m}:${String(s).padStart(2, "0")}` : `${s} s`;
}

function useCountdown(until: number | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (until === null) return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [until]);
  return until === null ? 0 : Math.max(0, Math.ceil((until - now) / 1000));
}
