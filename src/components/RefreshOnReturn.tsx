"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Reloads data when you come back, so laptop and phone stay in step. */
export function RefreshOnReturn() {
  const router = useRouter();
  useEffect(() => {
    const onShow = () => document.visibilityState === "visible" && router.refresh();
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, [router]);
  return null;
}
