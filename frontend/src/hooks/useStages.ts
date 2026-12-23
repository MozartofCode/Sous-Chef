"use client";

import { useCallback, useEffect, useState } from "react";
import { ApiError, UNREACHABLE_MESSAGE, getStages } from "@/lib/api";
import type { StagesResponse } from "@/lib/types";

// Static for the life of the page (API_CONTRACT.md section 3), so fetch once.
let cached: Promise<StagesResponse> | null = null;

export interface StagesState {
  data: StagesResponse | null;
  error: string | null;
  retry(): void;
}

export function useStages(): StagesState {
  const [data, setData] = useState<StagesResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    cached ??= getStages();
    cached.then(
      (res) => {
        if (!live) return;
        setData(res);
        setError(null);
      },
      (err: unknown) => {
        cached = null;
        if (live) setError(err instanceof ApiError ? err.message : UNREACHABLE_MESSAGE);
      },
    );
    return () => {
      live = false;
    };
  }, [attempt]);

  const retry = useCallback(() => {
    setError(null);
    setAttempt((n) => n + 1);
  }, []);

  return { data, error, retry };
}
