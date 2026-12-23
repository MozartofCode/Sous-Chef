import { STAGE_IDS, type Stage } from "@/lib/types";
import { FlameIcon, PhoneIcon } from "./icons";
import { StageProgress } from "./StageProgress";

export function StageHeader({ stage }: { stage: Stage }) {
  const index = STAGE_IDS.indexOf(stage.id);
  return (
    <header className="relative z-10 rounded-b-[28px] bg-pan/92 px-5 pt-[max(0.875rem,env(safe-area-inset-top))] pb-4 text-shell">
      <div className="flex min-h-8 items-center justify-between gap-3">
        <StageProgress index={index} />
        {stage.heat_on ? (
          <span className="flex items-center gap-1 rounded-full bg-heat py-1 pr-3.5 pl-2.5 text-[18px] font-bold text-white">
            <FlameIcon className="size-5" />
            Heat on
          </span>
        ) : (
          <span className="text-[18px] text-shell/85" aria-hidden>
            Step {index + 1} of {STAGE_IDS.length}
          </span>
        )}
      </div>
      <h1 className="display mt-2.5 text-[34px]">{stage.title}</h1>
      <p className="mt-1.5 text-[19px] leading-snug">{stage.user_hint}</p>
      <p className="mt-2 flex items-start gap-1.5 text-[18px] leading-snug text-butter">
        <PhoneIcon className="mt-0.5 size-5 shrink-0" />
        <span>
          <span className="sr-only">Phone position: </span>
          {stage.phone_position}
        </span>
      </p>
    </header>
  );
}
