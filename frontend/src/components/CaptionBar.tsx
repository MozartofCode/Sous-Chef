/** The coach's latest sentence, big enough to read from across the counter. */
export function CaptionBar({ caption, muted }: { caption: string; muted: boolean }) {
  return (
    <div className="flex h-[124px] flex-col justify-end overflow-hidden">
      {muted && <p className="mb-1 text-[18px] text-butter">Voice is off. Captions stay on.</p>}
      <p
        aria-live="polite"
        aria-atomic="true"
        data-testid="caption"
        className={`text-[25px] leading-[1.24] font-medium text-balance ${caption ? "text-white" : "text-shell/60"}`}
      >
        {caption || "Your coach will speak in a moment."}
      </p>
    </div>
  );
}
