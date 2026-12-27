"use client";

import { unstable_rethrow } from "next/navigation";
import { useCallback, useEffect, useState, useTransition } from "react";

/** The current time by the server's clock, ticking each second. */
export function useServerNow(serverNow: number): number {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    const skew = serverNow - Date.now();
    const tick = () => setNow(Date.now() + skew);
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [serverNow]);
  return Math.max(now, serverNow);
}

/** Runs a server action, tracking its progress and any failure. */
export function useRun() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = useCallback((action: () => Promise<void>) => {
    setError(null);
    start(async () => {
      try {
        await action();
      } catch (e) {
        unstable_rethrow(e);
        setError("That did not save. Check your connection, reload the page and try again.");
      }
    });
  }, []);
  return { pending, error, setError, run };
}
