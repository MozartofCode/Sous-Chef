"use client";

import { useRouter } from "next/navigation";
import { WelcomeScreen } from "@/components/WelcomeScreen";
import { useStages } from "@/hooks/useStages";
import { markStartedFromWelcome } from "@/lib/entry";

export default function WelcomePage() {
  const router = useRouter();
  const stages = useStages();

  return (
    <WelcomeScreen
      stages={stages}
      onStart={() => {
        markStartedFromWelcome();
        router.push(`/cook${window.location.search}`);
      }}
    />
  );
}
