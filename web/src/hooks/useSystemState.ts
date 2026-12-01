"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SystemState } from "@/lib/server/state";

export type LiveState = SystemState & { operator: boolean };

/** Polls the live chain state; pauses while the tab is hidden. */
export function useSystemState(intervalMs = 4000) {
  const [state, setState] = useState<LiveState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refresh = useCallback(async () => {
    try {
      const r = await fetch("/api/state", { cache: "no-store" });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error ?? `HTTP ${r.status}`);
      setState(d);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    let alive = true;
    const loop = async () => {
      if (!alive) return;
      if (document.visibilityState === "visible") await refresh();
      timer.current = setTimeout(loop, intervalMs);
    };
    loop();
    return () => {
      alive = false;
      if (timer.current) clearTimeout(timer.current);
    };
  }, [intervalMs, refresh]);

  return { state, error, refresh };
}
