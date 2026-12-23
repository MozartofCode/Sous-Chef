"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { ConsentScreen } from "@/components/ConsentScreen";
import { CookScreen } from "@/components/CookScreen";
import { DoneScreen } from "@/components/DoneScreen";
import { PermissionScreen } from "@/components/PermissionScreen";
import { useCookSession } from "@/hooks/useCookSession";
import { useStages } from "@/hooks/useStages";
import { startedFromWelcome } from "@/lib/entry";

export default function CookPage() {
  const router = useRouter();
  const cook = useCookSession();
  const stages = useStages();
  const allowed = startedFromWelcome();

  // A reload or a pasted link restarts from Welcome (TECH_SPEC.md 5.4).
  useEffect(() => {
    if (!allowed) router.replace("/");
  }, [allowed, router]);

  if (!allowed) return null;

  switch (cook.phase) {
    case "consent":
      return <ConsentScreen onAccept={cook.accept} />;
    case "requesting":
      return <PermissionScreen blockedBy={null} onRetry={cook.accept} />;
    case "blocked":
      return <PermissionScreen blockedBy={cook.blockedBy} onRetry={cook.accept} />;
    case "cooking":
      return stages.data ? <CookScreen cook={cook} stages={stages.data.stages} /> : null;
    case "done":
      return (
        <DoneScreen
          reviewLines={cook.reviewLines}
          onCookAgain={cook.cookAgain}
          onEnd={() => {
            cook.end();
            router.push("/");
          }}
        />
      );
  }
}
