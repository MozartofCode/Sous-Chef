import type { Stage } from "@/lib/types";
import { FlameIcon } from "./icons";

/** What sits over the camera for each stage: the things the coach is looking for. */
export function StageOverlay({ stage, screenStaysOn }: { stage: Stage; screenStaysOn: boolean | null }) {
  return (
    <div className="relative flex min-h-0 flex-1 flex-col items-center px-4 py-3">
      {screenStaysOn === false && stage.id === "gather" && (
        <p className="mb-2 rounded-2xl bg-pan/88 px-4 py-2 text-center text-[18px] leading-snug text-shell">
          Your screen may dim. Turn off Auto-Lock in your phone&rsquo;s settings.
        </p>
      )}

      {stage.checklist.length > 0 && (
        <ul aria-label="What the coach is looking for" className="flex flex-wrap justify-center gap-2">
          {stage.checklist.map((item) => (
            <li key={item} className="rounded-full bg-pan/88 px-4 py-1.5 text-[19px] font-medium text-shell">
              {item}
            </li>
          ))}
        </ul>
      )}

      {stage.id === "move_phone" && <PanGuide />}
      {stage.id === "review" && <ReviewScreen />}
    </div>
  );
}

function PanGuide() {
  return (
    <>
      <div className="grid min-h-0 w-full flex-1 place-items-center">
        <div
          aria-hidden
          className="aspect-square h-full max-h-[300px] max-w-full rounded-full border-[5px] border-dashed border-shell shadow-[0_0_0_3px_rgba(26,32,64,0.55),inset_0_0_0_3px_rgba(26,32,64,0.55)]"
        />
      </div>
      <p className="mt-2 flex items-center gap-2 rounded-2xl bg-heat px-4 py-2 text-[18px] leading-snug font-bold text-white">
        <FlameIcon className="size-6 shrink-0" />
        Keep your phone away from heat and splatter.
      </p>
    </>
  );
}

/** Review stage: hold the phone over the plate. */
export function ReviewScreen() {
  return (
    <div className="grid min-h-0 w-full flex-1 place-items-center">
      <div
        aria-hidden
        className="aspect-square h-full max-h-[280px] max-w-full rounded-full border-[5px] border-shell/90 shadow-[0_0_0_3px_rgba(26,32,64,0.55)]"
      />
    </div>
  );
}

/** Fixed text, never left to the coach: it does not declare food safe. */
export function LiquidEggReminder() {
  return (
    <p className="rounded-2xl bg-butter px-3 py-2 text-center text-[18px] leading-snug font-bold text-pan">
      Check that no liquid egg remains.
    </p>
  );
}
