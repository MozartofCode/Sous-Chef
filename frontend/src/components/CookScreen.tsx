"use client";

import type { CookSession } from "@/hooks/useCookSession";
import { STAGE_IDS, type Stage } from "@/lib/types";
import { CameraView } from "./CameraView";
import { CaptionBar } from "./CaptionBar";
import { MuteButton } from "./MuteButton";
import { NextButton } from "./NextButton";
import { LiquidEggReminder, StageOverlay } from "./ReviewScreen";
import { StageHeader } from "./StageHeader";
import { StatusBanner } from "./StatusBanner";

export function CookScreen({ cook, stages }: { cook: CookSession; stages: Stage[] }) {
  const stage = stages.find((s) => s.id === cook.stage.stage);
  if (!stage) return null;
  const order = STAGE_IDS.indexOf(stage.id) + 1;

  return (
    <main className="on-dark fixed inset-0 flex flex-col overflow-hidden bg-pan" data-stage={stage.id}>
      <CameraView videoRef={cook.videoRef} />

      <StageHeader stage={stage} />
      <StageOverlay stage={stage} screenStaysOn={cook.screenStaysOn} />

      {/* Announces each new stage for a moment, so a change is never missed mid-stir. */}
      <div
        key={stage.id}
        aria-hidden
        className="stage-flash pointer-events-none absolute inset-x-6 top-1/2 z-20 -translate-y-1/2 animate-stage-flash rounded-[32px] bg-yolk px-6 py-7 text-center text-pan shadow-[0_10px_0_0_rgba(26,32,64,0.45)]"
      >
        <p className="text-[20px] font-bold">Step {order}</p>
        <p className="display mt-1 text-[46px]">{stage.title}</p>
      </div>

      <section
        aria-label="Coach"
        className="relative z-10 space-y-3 rounded-t-[28px] bg-pan px-5 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
      >
        <StatusBanner status={cook.status} onRetry={cook.retryConnection} />
        <CaptionBar caption={cook.caption} muted={cook.muted} />
        {(stage.id === "cook" || stage.id === "review") && <LiquidEggReminder />}
        <div className="flex gap-3">
          <MuteButton muted={cook.muted} onToggle={cook.toggleMute} />
          <NextButton label={stage.next_label} onClick={cook.next} />
        </div>
      </section>
    </main>
  );
}
