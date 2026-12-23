import type { ButtonHTMLAttributes } from "react";

type Tone = "yolk" | "pan" | "outline" | "outline-light";

const tones: Record<Tone, string> = {
  yolk: "bg-yolk text-pan shadow-[0_5px_0_0_#c98a00] active:shadow-[0_1px_0_0_#c98a00]",
  pan: "bg-pan text-shell shadow-[0_5px_0_0_#0b0f24] active:shadow-[0_1px_0_0_#0b0f24]",
  outline: "border-[3px] border-pan text-pan",
  "outline-light": "border-[3px] border-shell text-shell",
};

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  tone?: Tone;
}

/** The one button shape in the app: tall, heavy, pressable with a knuckle. */
export function BigButton({ tone = "yolk", className = "", type = "button", ...rest }: Props) {
  return (
    <button
      type={type}
      className={`display min-h-[68px] w-full touch-manipulation rounded-[22px] px-6 text-[23px] leading-tight transition-[transform,box-shadow,opacity] duration-100 select-none active:translate-y-1 disabled:translate-y-0 disabled:opacity-40 disabled:shadow-none ${tones[tone]} ${className}`}
      {...rest}
    />
  );
}
