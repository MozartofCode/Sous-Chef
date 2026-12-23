"use client";

import { useState } from "react";
import { BigButton } from "./BigButton";
import { CheckIcon } from "./icons";

// TECH_SPEC.md section 6, word for word. Do not edit this copy.
const POINTS = [
  "Your camera and microphone are sent live to Google's Gemini service so the coach can see and hear you. This app runs on Google's free tier, which means Google can use what you send to improve its products. Don't show or say anything private.",
  "This app is for adults, 18 or older.",
  "Keep your phone away from heat and splatter.",
  "The coach does not watch for fire or injury. You are in charge of your kitchen. Never leave a hot pan unattended.",
  "The coach can be wrong. Before you eat, check for yourself that no liquid egg remains.",
];

export function ConsentScreen({ onAccept }: { onAccept(): void }) {
  const [adult, setAdult] = useState(false);

  return (
    <main className="flex min-h-dvh animate-screen-in flex-col bg-shell text-pan">
      <div className="flex-1 px-6 pt-[max(1.75rem,env(safe-area-inset-top))] pb-6">
        <h1 className="display text-[42px]">Before we start</h1>
        <ul className="mt-6 space-y-4 text-[18px] leading-[1.42]">
          {POINTS.map((point) => (
            <li key={point} className="flex gap-3">
              <span aria-hidden className="mt-[0.5em] size-2.5 shrink-0 rounded-full bg-yolk-deep" />
              <span>{point}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="sticky bottom-0 border-t-[3px] border-pan bg-butter px-6 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <label className="flex min-h-[64px] cursor-pointer touch-manipulation items-center gap-4 text-[21px] font-bold select-none">
          <input
            type="checkbox"
            checked={adult}
            onChange={(e) => setAdult(e.target.checked)}
            className="peer sr-only"
          />
          <span
            aria-hidden
            className="grid size-11 shrink-0 place-items-center rounded-xl border-[3px] border-pan bg-shell text-transparent transition-colors peer-checked:bg-pan peer-checked:text-yolk peer-focus-visible:outline-4 peer-focus-visible:outline-offset-3 peer-focus-visible:outline-pan"
          >
            <CheckIcon className="size-7" />
          </span>
          I am 18 or older
        </label>
        <BigButton tone="pan" className="mt-3" disabled={!adult} onClick={onAccept}>
          I understand, start
        </BigButton>
      </div>
    </main>
  );
}
