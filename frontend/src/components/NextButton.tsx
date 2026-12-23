import { BigButton } from "./BigButton";

/** Every stage has one. A wrong guess by the coach never traps the cook. */
export function NextButton({ label, onClick }: { label: string; onClick(): void }) {
  return (
    <BigButton tone="yolk" className="min-h-[76px] flex-1" onClick={onClick} data-testid="next">
      {label}
    </BigButton>
  );
}
