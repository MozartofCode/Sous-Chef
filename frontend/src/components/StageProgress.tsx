import { STAGE_IDS } from "@/lib/types";

/** Six eggs: cooked ones are solid yolk, the current one is sunny side up, the rest are empty shells. */
export function StageProgress({ index }: { index: number }) {
  const total = STAGE_IDS.length;
  return (
    <div
      className="flex items-center gap-2"
      role="img"
      aria-label={`Step ${Math.min(index + 1, total)} of ${total}`}
    >
      {STAGE_IDS.map((id, i) => {
        if (i < index) return <span key={id} className="size-4 rounded-full bg-yolk" />;
        if (i === index) {
          return (
            <span
              key={id}
              className="grid h-7 w-9 place-items-center bg-shell transition-all duration-300"
              style={{ borderRadius: "58% 42% 47% 53% / 55% 48% 52% 45%" }}
            >
              <span className="size-4 rounded-full bg-yolk-deep" />
            </span>
          );
        }
        return <span key={id} className="size-4 rounded-full border-[2.5px] border-shell/70" />;
      })}
    </div>
  );
}
