"use client";

import type { StagesState } from "@/hooks/useStages";
import { BigButton } from "./BigButton";

interface Props {
  stages: StagesState;
  onStart(): void;
}

export function WelcomeScreen({ stages, onStart }: Props) {
  const recipe = stages.data?.recipe;

  return (
    <main className="relative flex min-h-dvh animate-screen-in flex-col overflow-hidden bg-yolk px-6 pt-[max(1.5rem,env(safe-area-inset-top))] text-pan">
      <p className="display text-[22px]">Sous-Chef</p>

      <h1 className="display mt-7 text-[clamp(3rem,15vw,4.25rem)]">
        Let&rsquo;s make scrambled eggs.
      </h1>
      <p className="mt-5 max-w-[30ch] text-[20px] leading-snug">
        Prop up your phone. I&rsquo;ll watch, and talk you through it one step at a time. You don&rsquo;t need to
        know how to cook.
      </p>

      <section aria-labelledby="need" className="mt-8">
        <h2 id="need" className="display text-[24px]">
          Get these out first
        </h2>
        {recipe ? (
          <div className="mt-3 grid grid-cols-[1.3fr_1fr] gap-x-3 text-[19px] leading-[1.45]">
            <ul>
              {recipe.ingredients.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <ul>
              {recipe.tools.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        ) : stages.error ? (
          <div role="alert" className="mt-3 rounded-2xl bg-shell p-4 text-[19px] leading-snug">
            <p>{stages.error}</p>
            <BigButton tone="pan" className="mt-4" onClick={stages.retry}>
              Try again
            </BigButton>
          </div>
        ) : (
          <p className="mt-3 text-[19px]">Getting the list&hellip;</p>
        )}
      </section>

      {/* The egg is the door in: the white spreads off the bottom of the screen, the yolk is the button. */}
      <div className="relative mt-auto flex justify-center pt-16">
        <div
          aria-hidden
          className="absolute -bottom-20 left-1/2 h-[330px] w-[122%] -translate-x-1/2 animate-wobble bg-shell shadow-[inset_0_-18px_0_0_rgba(26,32,64,0.06)]"
          style={{ borderRadius: "58% 42% 47% 53% / 55% 48% 52% 45%" }}
        />
        <button
          type="button"
          onClick={onStart}
          disabled={!recipe}
          className="display relative mb-[max(2.25rem,env(safe-area-inset-bottom))] grid size-[168px] touch-manipulation place-items-center rounded-full bg-[radial-gradient(circle_at_34%_28%,#ffe27a_0%,#ffc629_34%,#ffab0a_100%)] text-[34px] text-pan shadow-[0_10px_0_0_#d98f00,0_22px_30px_-8px_rgba(26,32,64,0.35)] transition-[transform,box-shadow] duration-100 active:translate-y-2 active:shadow-[0_2px_0_0_#d98f00] disabled:opacity-50"
        >
          Start
        </button>
      </div>
    </main>
  );
}
