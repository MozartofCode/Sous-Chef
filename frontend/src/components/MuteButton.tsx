import { SpeakerIcon, SpeakerOffIcon } from "./icons";

/** Silences the coach's voice only. The mic stays on and captions keep coming. */
export function MuteButton({ muted, onToggle }: { muted: boolean; onToggle(): void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={muted}
      aria-label="Mute the coach's voice"
      data-testid="mute"
      className={`grid size-[76px] shrink-0 touch-manipulation place-items-center rounded-[22px] border-[3px] transition-colors active:translate-y-1 ${
        muted ? "border-butter bg-butter text-pan" : "border-shell/70 text-shell"
      }`}
    >
      {muted ? <SpeakerOffIcon className="size-9" /> : <SpeakerIcon className="size-9" />}
    </button>
  );
}
