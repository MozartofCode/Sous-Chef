"use client";

import { BigButton } from "./BigButton";

interface Props {
  /** What the coach said while looking at the plate, latest last. */
  reviewLines: string[];
  onCookAgain(): void;
  onEnd(): void;
}

export function DoneScreen({ reviewLines, onCookAgain, onEnd }: Props) {
  return (
    <main className="flex min-h-dvh animate-screen-in flex-col bg-yolk px-6 pt-[max(1.75rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] text-pan">
      <h1 className="display text-[clamp(2.5rem,12vw,3.25rem)]">You made scrambled eggs.</h1>

      <section
        aria-labelledby="notes"
        className="mt-5 bg-shell p-5"
        style={{ borderRadius: "34px 28px 38px 26px / 28px 36px 26px 34px" }}
      >
        <h2 id="notes" className="display text-[24px]">
          What your coach noticed
        </h2>
        {reviewLines.length > 0 ? (
          <div className="mt-3 space-y-1.5 text-[20px] leading-snug" data-testid="review-lines">
            {reviewLines.map((line, i) => (
              <p key={`${i}-${line}`}>{line}</p>
            ))}
          </div>
        ) : (
          <p className="mt-3 text-[20px] leading-snug">
            The coach didn&rsquo;t get a look at your plate this time. Next cook, hold your phone over it for a
            moment.
          </p>
        )}
      </section>

      <p className="mt-5 text-[19px] leading-snug font-bold">
        Before you eat, check for yourself that no liquid egg remains.
      </p>

      <div className="mt-auto space-y-3.5 pt-6">
        <BigButton tone="pan" onClick={onCookAgain}>
          Cook again
        </BigButton>
        <BigButton tone="outline" onClick={onEnd}>
          End
        </BigButton>
        <p className="text-center text-[17px]">End turns the camera and microphone off.</p>
      </div>
    </main>
  );
}
